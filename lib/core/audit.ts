import { db } from "./db";
import type { Prisma } from "@prisma/client";
import { requireActiveMembership, requireSuperuser } from "./school-context";

type RecordAuditInput = {
  actorUserId: string;
  schoolId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, string>;
};

export async function recordAudit(input: RecordAuditInput, client: Prisma.TransactionClient = db): Promise<void> {
  await client.auditLog.create({ data: input });
}

export async function recentAuditForCurrentSession() {
  const membership = await requireActiveMembership();
  return db.auditLog.findMany({
    where: { actorUserId: membership.userId, schoolId: membership.schoolId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 10,
    select: { id: true, action: true, createdAt: true },
  });
}

export async function recentAuditForManagedSchools() {
  const actor = await requireSuperuser();
  return db.auditLog.findMany({
    where: {
      school: {
        memberships: {
          some: { userId: actor.userId, role: "SUPERUSER" },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 10,
    select: {
      id: true,
      action: true,
      createdAt: true,
      school: { select: { name: true } },
    },
  });
}

export async function auditActionsForCurrentSession(): Promise<string[]> {
  const membership = await requireActiveMembership();
  const records = await db.auditLog.findMany({
    where: {
      actorUserId: membership.userId,
      schoolId: membership.schoolId,
    },
    orderBy: { createdAt: "asc" },
    select: { action: true },
  });

  return records.map((record) => record.action);
}
