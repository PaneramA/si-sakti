import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { recordAudit } from "../../lib/core/audit";
import { db } from "../../lib/core/db";

describe("recordAudit", () => {
  const actorUserIds: string[] = [];
  const schoolIds: string[] = [];
  let actorUserId: string;
  let schoolId: string;

  beforeEach(async () => {
    actorUserIds.length = 0;
    schoolIds.length = 0;

    const suffix = crypto.randomUUID();
    const actor = await db.user.create({
      data: {
        email: `audit-${suffix}@example.test`,
        name: "Audit Actor",
        passwordHash: "test-hash",
      },
    });
    actorUserIds.push(actor.id);
    actorUserId = actor.id;

    const school = await db.school.create({
      data: { name: "Audit School", slug: `audit-school-${suffix}` },
    });
    schoolIds.push(school.id);
    schoolId = school.id;
  });

  afterEach(async () => {
    if (actorUserIds.length > 0) {
      await db.auditLog.deleteMany({
        where: { actorUserId: { in: actorUserIds } },
      });
    }

    if (schoolIds.length > 0) {
      await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    }

    if (actorUserIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: actorUserIds } } });
    }
  });

  it("persists every supplied audit field", async () => {
    await recordAudit({
      actorUserId,
      schoolId,
      action: "PERMISSION_CHANGED",
      entityType: "SchoolMembership",
      entityId: "membership-123",
      metadata: { module: "USERS", level: "MANAGE" },
    });

    const record = await db.auditLog.findFirstOrThrow({
      where: { actorUserId },
    });

    expect(record).toMatchObject({
      actorUserId,
      schoolId,
      action: "PERMISSION_CHANGED",
      entityType: "SchoolMembership",
      entityId: "membership-123",
      metadata: { module: "USERS", level: "MANAGE" },
    });
    expect(record.createdAt).toBeInstanceOf(Date);
  });
});
