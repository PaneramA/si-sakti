import type {
  BillStatus,
  CashDirection,
  PaymentMethod,
  Prisma,
  TransactionStatus,
} from "@prisma/client";
import { z } from "zod";

import { db } from "../core/db";
import { formatRupiah } from "../core/format";
import { resolveModuleContext } from "../core/guards";
import type { ActiveMembership } from "../core/permissions";

export { formatRupiah };

export type FinanceAccess = {
  membership: ActiveMembership;
  membershipId: string;
  level: "VIEW" | "MANAGE";
  canManageFinance: boolean;
};

export class FinanceAuthorizationError extends Error {
  constructor(
    readonly code: "FINANCE_ACCESS_DENIED" | "FINANCE_MANAGE_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "FinanceAuthorizationError";
  }
}

export class FinanceRecordNotFoundError extends Error {
  readonly code = "FINANCE_RECORD_NOT_FOUND";

  constructor(message = "Data keuangan tidak tersedia di sekolah aktif.") {
    super(message);
    this.name = "FinanceRecordNotFoundError";
  }
}

export class FinanceValidationError extends Error {
  readonly code = "FINANCE_VALIDATION_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "FinanceValidationError";
  }
}

export class FinanceConflictError extends Error {
  readonly code = "FINANCE_CONFLICT";

  constructor(message: string) {
    super(message);
    this.name = "FinanceConflictError";
  }
}

export async function requireFinanceContext(
  client: Prisma.TransactionClient = db,
): Promise<FinanceAccess> {
  const ctx = await resolveModuleContext(
    "FINANCE",
    client,
    (message) => new FinanceAuthorizationError("FINANCE_ACCESS_DENIED", message),
  );
  return {
    membership: ctx.membership,
    membershipId: ctx.membershipId,
    level: ctx.level,
    canManageFinance: ctx.canManage,
  };
}

export async function getFinanceAccess(): Promise<FinanceAccess> {
  return requireFinanceContext();
}

const filtersSchema = z
  .object({
    status: z.enum(["UNPAID", "PARTIAL", "PAID", "VOID"]).optional(),
    periodYear: z.number().int().min(2000).max(2100).optional(),
    periodMonth: z.number().int().min(1).max(12).optional(),
    query: z.string().trim().max(120).optional(),
  })
  .optional();

export type FinanceBillItem = {
  id: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  className: string | null;
  title: string;
  periodMonth: number;
  periodYear: number;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string | null;
  status: BillStatus;
  voidReason: string | null;
  payments: Array<{
    id: string;
    amount: number;
    paidAt: string;
    method: PaymentMethod;
    note: string;
    status: TransactionStatus;
    voidReason: string | null;
    recordedByName: string;
    receipt: { id: string; receiptNumber: string } | null;
  }>;
};

export type FinanceCashItem = {
  id: string;
  direction: CashDirection;
  category: string;
  amount: number;
  occurredAt: string;
  description: string;
  status: TransactionStatus;
  voidReason: string | null;
  recordedByName: string;
  attachment: { id: string; originalName: string } | null;
};

export async function listFinancePageData(input?: {
  status?: BillStatus;
  periodYear?: number;
  periodMonth?: number;
  query?: string;
}) {
  const access = await requireFinanceContext();
  const parsed = filtersSchema.parse(input) ?? {};
  const schoolId = access.membership.schoolId;

  const [bills, cashTransactions, students, classes, allBillsForTotals, allCashForTotals] =
    await Promise.all([
      db.studentBill.findMany({
        where: {
          schoolId,
          status: parsed.status,
          periodYear: parsed.periodYear,
          periodMonth: parsed.periodMonth,
          ...(parsed.query
            ? {
                OR: [
                  { title: { contains: parsed.query, mode: "insensitive" } },
                  { student: { name: { contains: parsed.query, mode: "insensitive" } } },
                  { student: { studentNumber: { contains: parsed.query, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          studentId: true,
          title: true,
          periodMonth: true,
          periodYear: true,
          amount: true,
          paidAmount: true,
          dueDate: true,
          status: true,
          voidReason: true,
          student: {
            select: {
              studentNumber: true,
              name: true,
              enrollments: {
                where: { schoolId, active: true },
                take: 1,
                select: { schoolClass: { select: { name: true } } },
              },
            },
          },
          payments: {
            orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
            select: {
              id: true,
              amount: true,
              paidAt: true,
              method: true,
              note: true,
              status: true,
              voidReason: true,
              recordedBy: { select: { user: { select: { name: true } } } },
              receipt: { select: { id: true, receiptNumber: true } },
            },
          },
        },
      }),
      db.cashTransaction.findMany({
        where: { schoolId },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: 100,
        select: {
          id: true,
          direction: true,
          category: true,
          amount: true,
          occurredAt: true,
          description: true,
          status: true,
          voidReason: true,
          recordedBy: { select: { user: { select: { name: true } } } },
          attachmentFile: {
            select: { id: true, originalName: true, archivedAt: true },
          },
        },
      }),
      db.student.findMany({
        where: { schoolId, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, studentNumber: true, name: true },
      }),
      db.schoolClass.findMany({
        where: { schoolId },
        orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          academicYear: { select: { name: true } },
          _count: { select: { enrollments: { where: { active: true } } } },
        },
      }),
      db.studentBill.findMany({
        where: { schoolId, status: { not: "VOID" } },
        select: { amount: true, paidAmount: true, status: true },
      }),
      db.cashTransaction.findMany({
        where: { schoolId, status: "POSTED" },
        select: { direction: true, amount: true },
      }),
    ]);

  let unpaidBillsCount = 0;
  let outstandingAmount = 0;
  let sppCollectedAmount = 0;
  for (const bill of allBillsForTotals) {
    sppCollectedAmount += bill.paidAmount;
    if (bill.status === "UNPAID" || bill.status === "PARTIAL") {
      unpaidBillsCount += 1;
      outstandingAmount += Math.max(0, bill.amount - bill.paidAmount);
    }
  }

  let cashInTotal = 0;
  let cashOutTotal = 0;
  for (const tx of allCashForTotals) {
    if (tx.direction === "IN") cashInTotal += tx.amount;
    else cashOutTotal += tx.amount;
  }

  return {
    access,
    summary: {
      unpaidBillsCount,
      outstandingAmount,
      sppCollectedAmount,
      cashInTotal,
      cashOutTotal,
      cashBalance: sppCollectedAmount + cashInTotal - cashOutTotal,
    },
    bills: bills.map((bill) => ({
      id: bill.id,
      studentId: bill.studentId,
      studentNumber: bill.student.studentNumber,
      studentName: bill.student.name,
      className: bill.student.enrollments[0]?.schoolClass.name ?? null,
      title: bill.title,
      periodMonth: bill.periodMonth,
      periodYear: bill.periodYear,
      amount: bill.amount,
      paidAmount: bill.paidAmount,
      remainingAmount: Math.max(0, bill.amount - bill.paidAmount),
      dueDate: bill.dueDate ? bill.dueDate.toISOString().slice(0, 10) : null,
      status: bill.status,
      voidReason: bill.voidReason,
      payments: bill.payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        paidAt: payment.paidAt.toISOString().slice(0, 10),
        method: payment.method,
        note: payment.note,
        status: payment.status,
        voidReason: payment.voidReason,
        recordedByName: payment.recordedBy.user.name,
        receipt: payment.receipt,
      })),
    })) satisfies FinanceBillItem[],
    cashTransactions: cashTransactions.map((tx) => ({
      id: tx.id,
      direction: tx.direction,
      category: tx.category,
      amount: tx.amount,
      occurredAt: tx.occurredAt.toISOString().slice(0, 10),
      description: tx.description,
      status: tx.status,
      voidReason: tx.voidReason,
      recordedByName: tx.recordedBy.user.name,
      attachment:
        tx.attachmentFile && !tx.attachmentFile.archivedAt
          ? { id: tx.attachmentFile.id, originalName: tx.attachmentFile.originalName }
          : null,
    })) satisfies FinanceCashItem[],
    students,
    classes: classes.map((item) => ({
      id: item.id,
      name: item.name,
      academicYearName: item.academicYear.name,
      activeStudentCount: item._count.enrollments,
    })),
  };
}

export async function getReceiptDetail(receiptId: string) {
  const access = await requireFinanceContext();
  const id = z.string().trim().min(1).max(128).parse(receiptId);

  const receipt = await db.receiptRecord.findFirst({
    where: { id, schoolId: access.membership.schoolId },
    select: {
      id: true,
      receiptNumber: true,
      issuedAt: true,
      school: {
        select: {
          name: true,
          logoFile: { select: { id: true, archivedAt: true } },
        },
      },
      payment: {
        select: {
          amount: true,
          paidAt: true,
          method: true,
          note: true,
          status: true,
          voidReason: true,
          recordedBy: { select: { user: { select: { name: true } } } },
          student: {
            select: {
              name: true,
              studentNumber: true,
              guardianName: true,
            },
          },
          bill: {
            select: {
              title: true,
              periodMonth: true,
              periodYear: true,
              amount: true,
            },
          },
        },
      },
    },
  });

  if (!receipt) {
    throw new FinanceRecordNotFoundError("Kuitansi tidak ditemukan di sekolah aktif.");
  }

  return {
    id: receipt.id,
    receiptNumber: receipt.receiptNumber,
    issuedAt: receipt.issuedAt.toISOString().slice(0, 10),
    schoolName: receipt.school.name,
    schoolLogoFileId:
      receipt.school.logoFile && !receipt.school.logoFile.archivedAt
        ? receipt.school.logoFile.id
        : null,
    amount: receipt.payment.amount,
    paidAt: receipt.payment.paidAt.toISOString().slice(0, 10),
    method: receipt.payment.method,
    note: receipt.payment.note,
    status: receipt.payment.status,
    voidReason: receipt.payment.voidReason,
    recordedByName: receipt.payment.recordedBy.user.name,
    studentName: receipt.payment.student.name,
    studentNumber: receipt.payment.student.studentNumber,
    guardianName: receipt.payment.student.guardianName,
    billTitle: receipt.payment.bill.title,
    billAmount: receipt.payment.bill.amount,
  };
}
