import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock, revalidatePathMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import {
  createStudentBill,
  generateClassBills,
  recordCashTransaction,
  recordPayment,
  voidCashTransaction,
  voidPayment,
  voidStudentBill,
} from "../../app/(protected)/finance/actions";
import {
  recordMaintenanceLog,
  saveInventoryItem,
} from "../../app/(protected)/inventory/actions";
import { db } from "../../lib/core/db";
import { getReceiptDetail, listFinancePageData } from "../../lib/finance/finance";
import { listInventoryPageData } from "../../lib/inventory/inventory";

describe("Finance and Inventory isolation, idempotency, and audit", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolAId: string;
  let schoolBId: string;
  let superuserA: { id: string; email: string; membershipId: string };
  let principalA: { id: string; email: string; membershipId: string };
  let treasurerA: { id: string; email: string; membershipId: string };
  let viewerTeacherA: { id: string; email: string; membershipId: string };
  let noneTeacherA: { id: string; email: string; membershipId: string };
  let principalB: { id: string; email: string; membershipId: string };
  let studentAId: string;
  let studentBId: string;
  let classAId: string;

  async function createActor(
    label: string,
    schoolId: string,
    role: "SUPERUSER" | "PRINCIPAL" | "TEACHER",
    financeLevel: "NONE" | "VIEW" | "MANAGE",
    inventoryLevel: "NONE" | "VIEW" | "MANAGE",
  ) {
    const suffix = crypto.randomUUID();
    const user = await db.user.create({
      data: {
        name: label,
        email: `${label.toLowerCase().replaceAll(" ", "-")}-${suffix}@example.test`,
        activeSchoolId: schoolId,
      },
    });
    userIds.push(user.id);
    const membership = await db.schoolMembership.create({
      data: {
        userId: user.id,
        schoolId,
        role,
        permissions: {
          create: [
            { module: "FINANCE", level: financeLevel },
            { module: "INVENTORY", level: inventoryLevel },
          ],
        },
      },
      select: { id: true },
    });
    return { id: user.id, email: user.email, membershipId: membership.id };
  }

  function actAs(actor: { id: string; email: string }) {
    requireSessionMock.mockResolvedValue({
      user: { id: actor.id, email: actor.email },
    });
  }

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const [schoolA, schoolB] = await Promise.all([
      db.school.create({ data: { name: "TK Fin A", slug: `fin-a-${suffix}` } }),
      db.school.create({ data: { name: "TK Fin B", slug: `fin-b-${suffix}` } }),
    ]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;
    schoolIds.push(schoolAId, schoolBId);

    [
      superuserA,
      principalA,
      treasurerA,
      viewerTeacherA,
      noneTeacherA,
      principalB,
    ] = await Promise.all([
      createActor("Superuser Fin A", schoolAId, "SUPERUSER", "MANAGE", "MANAGE"),
      createActor("Kepala Fin A", schoolAId, "PRINCIPAL", "MANAGE", "MANAGE"),
      createActor("Bendahara Sarpras A", schoolAId, "TEACHER", "MANAGE", "MANAGE"),
      createActor("Guru Lihat A", schoolAId, "TEACHER", "VIEW", "VIEW"),
      createActor("Guru Tanpa Akses A", schoolAId, "TEACHER", "NONE", "NONE"),
      createActor("Kepala Fin B", schoolBId, "PRINCIPAL", "MANAGE", "MANAGE"),
    ]);

    const [yearA, yearB] = await Promise.all([
      db.academicYear.create({
        data: { schoolId: schoolAId, name: "2026/2027", isActive: true },
      }),
      db.academicYear.create({
        data: { schoolId: schoolBId, name: "2026/2027", isActive: true },
      }),
    ]);

    const [classA, studentA, studentB] = await Promise.all([
      db.schoolClass.create({
        data: {
          schoolId: schoolAId,
          academicYearId: yearA.id,
          name: "Kelas A",
          ageBand: "5-6 tahun",
        },
      }),
      db.student.create({
        data: {
          schoolId: schoolAId,
          studentNumber: "S-01",
          name: "Murid A",
          birthDate: new Date("2021-01-10T00:00:00.000Z"),
          guardianName: "Wali A",
          emergencyPhone: "0811111111",
        },
      }),
      db.student.create({
        data: {
          schoolId: schoolBId,
          studentNumber: "S-01",
          name: "Murid B",
          birthDate: new Date("2021-02-10T00:00:00.000Z"),
          guardianName: "Wali B",
          emergencyPhone: "0822222222",
        },
      }),
    ]);
    classAId = classA.id;
    studentAId = studentA.id;
    studentBId = studentB.id;

    await db.studentClassEnrollment.create({
      data: { schoolId: schoolAId, studentId: studentAId, classId: classAId, active: true },
    });
    void yearB;
    actAs(principalA);
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    revalidatePathMock.mockReset();
    await db.auditLog.deleteMany({
      where: {
        OR: [{ actorUserId: { in: userIds } }, { schoolId: { in: schoolIds } }],
      },
    });
    await db.receiptRecord.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.payment.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.studentBill.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.cashTransaction.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.inventoryMaintenanceLog.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.inventoryItem.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.fileAsset.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.studentClassEnrollment.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.schoolClass.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.academicYear.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.student.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.modulePermission.deleteMany({
      where: { membership: { schoolId: { in: schoolIds } } },
    });
    await db.schoolMembership.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("handles SPP billing, idempotent payment, receipt, cash ledger, voiding, and audits", async () => {
    actAs(treasurerA);
    const bulk = await generateClassBills({
      classId: classAId,
      title: "SPP Agustus 2026",
      periodMonth: 8,
      periodYear: 2026,
      amount: 300000,
    });
    expect(bulk.createdCount).toBe(1);

    // Repeating class bill generation skips duplicates
    const bulkRepeat = await generateClassBills({
      classId: classAId,
      title: "SPP Agustus 2026",
      periodMonth: 8,
      periodYear: 2026,
      amount: 300000,
    });
    expect(bulkRepeat.createdCount).toBe(0);

    const financeData = await listFinancePageData();
    const billId = financeData.bills[0].id;
    const idemKey = crypto.randomUUID();

    const firstPay = await recordPayment({
      billId,
      amount: 150000,
      paidAt: "2026-08-05",
      method: "CASH",
      note: "Cicilan 1",
      idempotencyKey: idemKey,
    });
    // Double-click protection returns same payment & receipt
    const duplicatePay = await recordPayment({
      billId,
      amount: 150000,
      paidAt: "2026-08-05",
      method: "CASH",
      note: "Cicilan 1",
      idempotencyKey: idemKey,
    });
    expect(duplicatePay).toEqual(firstPay);

    const receipt = await getReceiptDetail(firstPay.receiptId);
    expect(receipt).toMatchObject({
      receiptNumber: firstPay.receiptNumber,
      amount: 150000,
      studentName: "Murid A",
      status: "POSTED",
    });

    const afterPartial = await listFinancePageData();
    expect(afterPartial.bills[0].status).toBe("PARTIAL");
    expect(afterPartial.bills[0].paidAmount).toBe(150000);

    // Voiding payment requires reason and restores bill unpaid amount
    await voidPayment({ id: firstPay.paymentId, reason: "Salah nominal input" });
    const afterVoid = await listFinancePageData();
    expect(afterVoid.bills[0].status).toBe("UNPAID");
    expect(afterVoid.bills[0].paidAmount).toBe(0);

    await voidStudentBill({ id: billId, reason: "Murid pindah sekolah" });
    const afterBillVoid = await listFinancePageData();
    expect(afterBillVoid.bills[0].status).toBe("VOID");

    const cash = await recordCashTransaction({
      direction: "OUT",
      category: "Operasional",
      amount: 50000,
      occurredAt: "2026-08-06",
      description: "Beli spidol",
      idempotencyKey: crypto.randomUUID(),
    });
    await voidCashTransaction({ id: cash.id, reason: "Duplikat catatan" });

    const audits = await db.auditLog.findMany({
      where: { schoolId: schoolAId },
      select: { action: true },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        "FINANCE_CLASS_BILLS_CREATED",
        "FINANCE_PAYMENT_RECORDED",
        "FINANCE_PAYMENT_VOIDED",
        "FINANCE_BILL_VOIDED",
        "FINANCE_CASH_RECORDED",
        "FINANCE_CASH_VOIDED",
      ]),
    );
  });

  it("enforces Finance and Inventory permissions and cross-school isolation", async () => {
    const billA = await createStudentBill({
      studentId: studentAId,
      title: "SPP September 2026",
      periodMonth: 9,
      periodYear: 2026,
      amount: 200000,
    });
    const itemA = await saveInventoryItem({
      code: "INV-01",
      name: "Meja Belajar",
      category: "Mebel",
      location: "Ruang A",
      quantity: 3,
      condition: "GOOD",
      notes: "",
    });
    await recordMaintenanceLog({
      itemId: itemA.id,
      newCondition: "NEEDS_MAINTENANCE",
      note: "Kaki meja goyang",
    });

    const invAfter = await listInventoryPageData();
    expect(invAfter.items[0].condition).toBe("NEEDS_MAINTENANCE");
    expect(invAfter.items[0].maintenanceLogs).toHaveLength(1);

    // VIEW teacher can read but cannot mutate
    actAs(viewerTeacherA);
    await expect(listFinancePageData()).resolves.toMatchObject({
      bills: [expect.objectContaining({ id: billA.id })],
    });
    await expect(listInventoryPageData()).resolves.toMatchObject({
      items: [expect.objectContaining({ id: itemA.id })],
    });
    await expect(
      createStudentBill({
        studentId: studentAId,
        title: "Gagal",
        periodMonth: 10,
        periodYear: 2026,
        amount: 100000,
      }),
    ).rejects.toMatchObject({ code: "FINANCE_MANAGE_REQUIRED" });
    await expect(
      saveInventoryItem({
        code: "INV-02",
        name: "Gagal",
        category: "Mebel",
        location: "Ruang A",
        quantity: 1,
        condition: "GOOD",
        notes: "",
      }),
    ).rejects.toMatchObject({ code: "INVENTORY_MANAGE_REQUIRED" });

    // NONE teacher & SUPERUSER denied
    actAs(noneTeacherA);
    await expect(listFinancePageData()).rejects.toMatchObject({ code: "FINANCE_ACCESS_DENIED" });
    await expect(listInventoryPageData()).rejects.toMatchObject({ code: "INVENTORY_ACCESS_DENIED" });

    actAs(superuserA);
    await expect(listFinancePageData()).rejects.toMatchObject({ code: "FINANCE_ACCESS_DENIED" });
    await expect(listInventoryPageData()).rejects.toMatchObject({ code: "INVENTORY_ACCESS_DENIED" });

    // Cross-school isolation
    actAs(principalB);
    await expect(
      createStudentBill({
        studentId: studentAId,
        title: "Lintas Sekolah",
        periodMonth: 9,
        periodYear: 2026,
        amount: 200000,
      }),
    ).rejects.toMatchObject({ code: "FINANCE_RECORD_NOT_FOUND" });

    // Same inventory code allowed in School B, isolated from School A
    await saveInventoryItem({
      code: "INV-01",
      name: "Meja Sekolah B",
      category: "Mebel",
      location: "Ruang B",
      quantity: 2,
      condition: "GOOD",
      notes: "",
    });
    await createStudentBill({
      studentId: studentBId,
      title: "SPP B",
      periodMonth: 9,
      periodYear: 2026,
      amount: 250000,
    });
    const listB = await listInventoryPageData();
    expect(listB.items.map((item) => item.name)).toEqual(["Meja Sekolah B"]);
  });
});
