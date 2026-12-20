"use server";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "../../../lib/core/audit";
import { db } from "../../../lib/core/db";
import {
  FinanceAuthorizationError,
  FinanceConflictError,
  FinanceRecordNotFoundError,
  FinanceValidationError,
  requireFinanceContext,
} from "../../../lib/finance/finance";

const idSchema = z.string().trim().min(1).max(128);
const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus memakai format YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal tidak valid.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalDateSchema = z
  .union([dateSchema, z.literal(""), z.null()])
  .optional()
  .transform((value) => (value instanceof Date ? value : null));

const billInputSchema = z.object({
  studentId: idSchema,
  title: z.string().trim().min(1).max(120),
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2000).max(2100),
  amount: z.number().int().min(1).max(1_000_000_000),
  dueDate: optionalDateSchema,
});

const classBillInputSchema = z.object({
  classId: idSchema,
  title: z.string().trim().min(1).max(120),
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2000).max(2100),
  amount: z.number().int().min(1).max(1_000_000_000),
  dueDate: optionalDateSchema,
});

const paymentInputSchema = z.object({
  billId: idSchema,
  amount: z.number().int().min(1).max(1_000_000_000),
  paidAt: dateSchema,
  method: z.enum(["CASH", "TRANSFER"]),
  note: z.string().trim().max(240).default(""),
  idempotencyKey: optionalIdSchema,
});

const voidSchema = z.object({
  id: idSchema,
  reason: z.string().trim().min(3, "Alasan koreksi minimal 3 karakter.").max(240),
});

const cashInputSchema = z.object({
  direction: z.enum(["IN", "OUT"]),
  category: z.string().trim().min(1).max(80),
  amount: z.number().int().min(1).max(1_000_000_000),
  occurredAt: dateSchema,
  description: z.string().trim().min(1).max(240),
  idempotencyKey: optionalIdSchema,
  attachmentFileId: optionalIdSchema,
});

async function requireFinanceManager(client: Prisma.TransactionClient = db) {
  const context = await requireFinanceContext(client);
  if (!context.canManageFinance) {
    throw new FinanceAuthorizationError(
      "FINANCE_MANAGE_REQUIRED",
      "Izin kelola Keuangan diperlukan untuk mengubah transaksi.",
    );
  }
  return context;
}

function refreshFinance(receiptId?: string) {
  revalidatePath("/finance");
  revalidatePath("/finance/spp");
  revalidatePath("/finance/cash");
  revalidatePath("/dashboard");
  if (receiptId) revalidatePath(`/finance/receipts/${receiptId}`);
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function createStudentBill(
  input: z.input<typeof billInputSchema>,
): Promise<{ id: string }> {
  await requireFinanceManager();
  const parsed = billInputSchema.parse(input);

  try {
    const result = await db.$transaction(async (tx) => {
      const actor = await requireFinanceManager(tx);
      const schoolId = actor.membership.schoolId;

      const student = await tx.student.findFirst({
        where: { id: parsed.studentId, schoolId },
        select: { id: true },
      });
      if (!student) {
        throw new FinanceRecordNotFoundError("Murid tidak tersedia di sekolah aktif.");
      }

      const bill = await tx.studentBill.create({
        data: {
          schoolId,
          studentId: student.id,
          title: parsed.title,
          periodMonth: parsed.periodMonth,
          periodYear: parsed.periodYear,
          amount: parsed.amount,
          dueDate: parsed.dueDate,
          status: "UNPAID",
        },
        select: { id: true },
      });

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "FINANCE_BILL_CREATED",
          entityType: "StudentBill",
          entityId: bill.id,
          metadata: {
            studentId: student.id,
            amount: String(parsed.amount),
          },
        },
        tx,
      );

      return bill;
    });

    refreshFinance();
    return result;
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new FinanceConflictError(
        "Tagihan dengan judul dan periode tersebut sudah ada untuk murid ini.",
      );
    }
    throw error;
  }
}

export async function generateClassBills(
  input: z.input<typeof classBillInputSchema>,
): Promise<{ createdCount: number }> {
  await requireFinanceManager();
  const parsed = classBillInputSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireFinanceManager(tx);
    const schoolId = actor.membership.schoolId;

    const schoolClass = await tx.schoolClass.findFirst({
      where: { id: parsed.classId, schoolId },
      select: {
        id: true,
        enrollments: {
          where: { schoolId, active: true, student: { status: "ACTIVE" } },
          select: { studentId: true },
        },
      },
    });
    if (!schoolClass) {
      throw new FinanceRecordNotFoundError("Kelas tidak tersedia di sekolah aktif.");
    }

    const studentIds = schoolClass.enrollments.map(({ studentId }) => studentId);
    if (studentIds.length === 0) {
      return { createdCount: 0 };
    }

    const existing = await tx.studentBill.findMany({
      where: {
        schoolId,
        studentId: { in: studentIds },
        periodYear: parsed.periodYear,
        periodMonth: parsed.periodMonth,
        title: parsed.title,
      },
      select: { studentId: true },
    });
    const existingIds = new Set(existing.map((item) => item.studentId));
    const missingStudentIds = studentIds.filter((id) => !existingIds.has(id));

    if (missingStudentIds.length > 0) {
      await tx.studentBill.createMany({
        data: missingStudentIds.map((studentId) => ({
          schoolId,
          studentId,
          title: parsed.title,
          periodMonth: parsed.periodMonth,
          periodYear: parsed.periodYear,
          amount: parsed.amount,
          dueDate: parsed.dueDate,
          status: "UNPAID",
        })),
      });
      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "FINANCE_CLASS_BILLS_CREATED",
          entityType: "SchoolClass",
          entityId: schoolClass.id,
          metadata: { createdCount: String(missingStudentIds.length) },
        },
        tx,
      );
    }

    return { createdCount: missingStudentIds.length };
  });

  refreshFinance();
  return result;
}

export async function recordPayment(
  input: z.input<typeof paymentInputSchema>,
): Promise<{ paymentId: string; receiptId: string; receiptNumber: string }> {
  await requireFinanceManager();
  const parsed = paymentInputSchema.parse(input);

  const result = await db.$transaction(
    async (tx) => {
      const actor = await requireFinanceManager(tx);
      const schoolId = actor.membership.schoolId;

      if (parsed.idempotencyKey) {
        const existingPayment = await tx.payment.findFirst({
          where: { schoolId, idempotencyKey: parsed.idempotencyKey },
          select: {
            id: true,
            receipt: { select: { id: true, receiptNumber: true } },
          },
        });
        if (existingPayment?.receipt) {
          return {
            paymentId: existingPayment.id,
            receiptId: existingPayment.receipt.id,
            receiptNumber: existingPayment.receipt.receiptNumber,
          };
        }
      }

      const bill = await tx.studentBill.findFirst({
        where: { id: parsed.billId, schoolId },
        select: {
          id: true,
          studentId: true,
          amount: true,
          paidAmount: true,
          status: true,
        },
      });
      if (!bill) {
        throw new FinanceRecordNotFoundError("Tagihan tidak ditemukan di sekolah aktif.");
      }
      if (bill.status === "VOID") {
        throw new FinanceValidationError("Tagihan yang sudah dibatalkan tidak dapat dibayar.");
      }

      const nextPaid = bill.paidAmount + parsed.amount;
      if (nextPaid > bill.amount) {
        throw new FinanceValidationError(
          "Nominal pembayaran melebihi sisa tagihan yang belum dibayar.",
        );
      }

      const payment = await tx.payment.create({
        data: {
          schoolId,
          billId: bill.id,
          studentId: bill.studentId,
          recordedByMembershipId: actor.membershipId,
          amount: parsed.amount,
          paidAt: parsed.paidAt,
          method: parsed.method,
          note: parsed.note,
          idempotencyKey: parsed.idempotencyKey,
          status: "POSTED",
        },
        select: { id: true },
      });

      const year = parsed.paidAt.getUTCFullYear();
      const receiptNumber = `KW-${year}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const receipt = await tx.receiptRecord.create({
        data: {
          schoolId,
          paymentId: payment.id,
          receiptNumber,
        },
        select: { id: true, receiptNumber: true },
      });

      const nextStatus = nextPaid >= bill.amount ? "PAID" : "PARTIAL";
      await tx.studentBill.update({
        where: { schoolId_id: { schoolId, id: bill.id } },
        data: { paidAmount: nextPaid, status: nextStatus },
      });

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "FINANCE_PAYMENT_RECORDED",
          entityType: "Payment",
          entityId: payment.id,
          metadata: {
            billId: bill.id,
            amount: String(parsed.amount),
            receiptNumber: receipt.receiptNumber,
          },
        },
        tx,
      );

      return {
        paymentId: payment.id,
        receiptId: receipt.id,
        receiptNumber: receipt.receiptNumber,
      };
    },
    { isolationLevel: "Serializable" },
  );

  refreshFinance(result.receiptId);
  return result;
}

export async function voidPayment(
  input: z.input<typeof voidSchema>,
): Promise<void> {
  await requireFinanceManager();
  const parsed = voidSchema.parse(input);

  await db.$transaction(
    async (tx) => {
      const actor = await requireFinanceManager(tx);
      const schoolId = actor.membership.schoolId;

      const payment = await tx.payment.findFirst({
        where: { id: parsed.id, schoolId },
        select: {
          id: true,
          billId: true,
          status: true,
          receipt: { select: { id: true } },
        },
      });
      if (!payment) {
        throw new FinanceRecordNotFoundError("Pembayaran tidak tersedia di sekolah aktif.");
      }
      if (payment.status === "VOID") {
        throw new FinanceValidationError("Pembayaran ini sudah dibatalkan.");
      }

      await tx.payment.update({
        where: { schoolId_id: { schoolId, id: payment.id } },
        data: {
          status: "VOID",
          voidReason: parsed.reason,
          voidedAt: new Date(),
          voidedByMembershipId: actor.membershipId,
        },
      });

      const [bill, activePayments] = await Promise.all([
        tx.studentBill.findFirstOrThrow({
          where: { id: payment.billId, schoolId },
          select: { id: true, amount: true, status: true },
        }),
        tx.payment.aggregate({
          where: { schoolId, billId: payment.billId, status: "POSTED" },
          _sum: { amount: true },
        }),
      ]);

      const recomputedPaid = activePayments._sum.amount ?? 0;
      if (bill.status !== "VOID") {
        const nextStatus =
          recomputedPaid >= bill.amount
            ? "PAID"
            : recomputedPaid > 0
              ? "PARTIAL"
              : "UNPAID";
        await tx.studentBill.update({
          where: { schoolId_id: { schoolId, id: bill.id } },
          data: { paidAmount: recomputedPaid, status: nextStatus },
        });
      }

      await recordAudit(
        {
          actorUserId: actor.membership.userId,
          schoolId,
          action: "FINANCE_PAYMENT_VOIDED",
          entityType: "Payment",
          entityId: payment.id,
          metadata: { billId: bill.id, reason: parsed.reason },
        },
        tx,
      );
    },
    { isolationLevel: "Serializable" },
  );

  refreshFinance();
}

export async function voidStudentBill(
  input: z.input<typeof voidSchema>,
): Promise<void> {
  await requireFinanceManager();
  const parsed = voidSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requireFinanceManager(tx);
    const schoolId = actor.membership.schoolId;

    const bill = await tx.studentBill.findFirst({
      where: { id: parsed.id, schoolId },
      select: {
        id: true,
        status: true,
        payments: { where: { status: "POSTED" }, select: { id: true }, take: 1 },
      },
    });
    if (!bill) {
      throw new FinanceRecordNotFoundError("Tagihan tidak ditemukan di sekolah aktif.");
    }
    if (bill.status === "VOID") {
      throw new FinanceValidationError("Tagihan sudah dibatalkan sebelumnya.");
    }
    if (bill.payments.length > 0) {
      throw new FinanceValidationError(
        "Batalkan pembayaran aktif terlebih dahulu sebelum membatalkan tagihan.",
      );
    }

    await tx.studentBill.update({
      where: { schoolId_id: { schoolId, id: bill.id } },
      data: {
        status: "VOID",
        voidReason: parsed.reason,
        voidedAt: new Date(),
      },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "FINANCE_BILL_VOIDED",
        entityType: "StudentBill",
        entityId: bill.id,
        metadata: { reason: parsed.reason },
      },
      tx,
    );
  });

  refreshFinance();
}

export async function recordCashTransaction(
  input: z.input<typeof cashInputSchema>,
): Promise<{ id: string }> {
  await requireFinanceManager();
  const parsed = cashInputSchema.parse(input);

  const result = await db.$transaction(async (tx) => {
    const actor = await requireFinanceManager(tx);
    const schoolId = actor.membership.schoolId;

    if (parsed.idempotencyKey) {
      const existing = await tx.cashTransaction.findFirst({
        where: { schoolId, idempotencyKey: parsed.idempotencyKey },
        select: { id: true },
      });
      if (existing) return existing;
    }

    if (parsed.attachmentFileId) {
      const file = await tx.fileAsset.findFirst({
        where: { id: parsed.attachmentFileId, schoolId, archivedAt: null },
        select: { id: true },
      });
      if (!file) {
        throw new FinanceRecordNotFoundError("Bukti file tidak tersedia di sekolah aktif.");
      }
    }

    const txRecord = await tx.cashTransaction.create({
      data: {
        schoolId,
        recordedByMembershipId: actor.membershipId,
        direction: parsed.direction,
        category: parsed.category,
        amount: parsed.amount,
        occurredAt: parsed.occurredAt,
        description: parsed.description,
        idempotencyKey: parsed.idempotencyKey,
        attachmentFileId: parsed.attachmentFileId,
        status: "POSTED",
      },
      select: { id: true },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "FINANCE_CASH_RECORDED",
        entityType: "CashTransaction",
        entityId: txRecord.id,
        metadata: {
          direction: parsed.direction,
          amount: String(parsed.amount),
        },
      },
      tx,
    );

    return txRecord;
  });

  refreshFinance();
  return result;
}

export async function voidCashTransaction(
  input: z.input<typeof voidSchema>,
): Promise<void> {
  await requireFinanceManager();
  const parsed = voidSchema.parse(input);

  await db.$transaction(async (tx) => {
    const actor = await requireFinanceManager(tx);
    const schoolId = actor.membership.schoolId;

    const existing = await tx.cashTransaction.findFirst({
      where: { id: parsed.id, schoolId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new FinanceRecordNotFoundError("Catatan kas tidak ditemukan di sekolah aktif.");
    }
    if (existing.status === "VOID") {
      throw new FinanceValidationError("Catatan kas sudah dibatalkan.");
    }

    await tx.cashTransaction.update({
      where: { schoolId_id: { schoolId, id: existing.id } },
      data: {
        status: "VOID",
        voidReason: parsed.reason,
        voidedAt: new Date(),
        voidedByMembershipId: actor.membershipId,
      },
    });

    await recordAudit(
      {
        actorUserId: actor.membership.userId,
        schoolId,
        action: "FINANCE_CASH_VOIDED",
        entityType: "CashTransaction",
        entityId: existing.id,
        metadata: { reason: parsed.reason },
      },
      tx,
    );
  });

  refreshFinance();
}
