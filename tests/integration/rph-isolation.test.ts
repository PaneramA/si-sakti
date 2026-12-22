// @vitest-environment node
import { access, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
}));

vi.mock("../../lib/core/auth", () => ({ requireSession: requireSessionMock }));

import { POST as uploadFileRoute } from "../../app/api/files/route";
import { DELETE as deleteFileRoute, GET as getFileRoute } from "../../app/api/files/[id]/route";
import { db } from "../../lib/core/db";
import { persistSchoolFile, resolveSafeStoragePath } from "../../lib/core/storage";
import {
  countTrashedRphPlans,
  getRphAccess,
  getRphEditorData,
  getRphSettingsData,
  listRphGroups,
  listRphGroupsWithStats,
  listRphPlans,
  listTrashedRphPlans,
  purgeExpiredTrashedRphPlans,
  RPH_TRASH_RETENTION_DAYS,
} from "../../lib/rph/rph";

describe("RPH query isolation", () => {
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolAId: string;
  let schoolBId: string;
  let principalA: { id: string; email: string };
  let teacherA: { id: string; email: string; membershipId: string };
  let otherTeacherA: { id: string; email: string; membershipId: string };
  let teacherB: { id: string; email: string; membershipId: string };
  let groupAId: string;
  let planAId: string;
  let otherPlanAId: string;
  let planBId: string;

  async function actor(
    label: string,
    schoolId: string,
    role: "PRINCIPAL" | "TEACHER",
    level: "VIEW" | "MANAGE",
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
        permissions: { create: { module: "RPH", level } },
      },
      select: { id: true },
    });
    return { id: user.id, email: user.email, membershipId: membership.id };
  }

  function actAs(user: { id: string; email: string }) {
    requireSessionMock.mockResolvedValue({ user: { id: user.id, email: user.email } });
  }

  async function plan(
    schoolId: string,
    learningGroupId: string,
    creatorMembershipId: string,
    date: string,
    session: string,
    theme: string,
  ) {
    return db.rphPlan.create({
      data: {
        schoolId,
        learningGroupId,
        creatorMembershipId,
        date: new Date(`${date}T00:00:00.000Z`),
        session,
        planLabel: "RPH",
        theme,
        subtheme: "Subtema",
        durationMinutes: 60,
        opening: "Pembuka",
        mainActivities: "Kegiatan inti",
        closing: "Penutup",
        materials: "Bahan",
        assessmentFocus: "Fokus",
        assessmentTechniques: "Observasi",
      },
    });
  }

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const [schoolA, schoolB] = await Promise.all([
      db.school.create({ data: { name: "Sekolah A", slug: `rph-query-a-${suffix}` } }),
      db.school.create({ data: { name: "Sekolah B", slug: `rph-query-b-${suffix}` } }),
    ]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;
    schoolIds.push(schoolAId, schoolBId);

    principalA = await actor("Kepala A", schoolAId, "PRINCIPAL", "MANAGE");
    teacherA = await actor("Guru A", schoolAId, "TEACHER", "MANAGE");
    otherTeacherA = await actor("Guru A Lain", schoolAId, "TEACHER", "VIEW");
    teacherB = await actor("Guru B", schoolBId, "TEACHER", "MANAGE");

    const [groupA, groupB] = await Promise.all([
      db.learningGroup.create({
        data: { schoolId: schoolAId, name: "Kelompok A", ageBand: "4-5 tahun" },
      }),
      db.learningGroup.create({
        data: { schoolId: schoolBId, name: "Kelompok B", ageBand: "5-6 tahun" },
      }),
    ]);
    groupAId = groupA.id;

    const [own, other, foreign] = await Promise.all([
      plan(schoolAId, groupA.id, teacherA.membershipId, "2026-09-14", "Pagi", "Milik Guru A"),
      plan(
        schoolAId,
        groupA.id,
        otherTeacherA.membershipId,
        "2026-09-15",
        "Siang",
        "Milik Guru A Lain",
      ),
      plan(schoolBId, groupB.id, teacherB.membershipId, "2026-09-16", "Pagi", "Milik Sekolah B"),
    ]);
    planAId = own.id;
    otherPlanAId = other.id;
    planBId = foreign.id;
    actAs(teacherA);
  });

  afterEach(async () => {
    requireSessionMock.mockReset();
    await db.auditLog.deleteMany({
      where: { OR: [{ actorUserId: { in: userIds } }, { schoolId: { in: schoolIds } }] },
    });
    await db.rphPlanObjective.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.rphPlan.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.rphTemplate.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.learningObjective.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.learningGroup.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.modulePermission.deleteMany({
      where: { membership: { schoolId: { in: schoolIds } } },
    });
    await db.schoolMembership.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.school.deleteMany({ where: { id: { in: schoolIds } } });
    schoolIds.length = 0;
    userIds.length = 0;
  });

  it("lets teachers read all same-school plans with creator names, supports scope=mine, and excludes foreign schools", async () => {
    const access = await getRphAccess();
    const allPlans = await listRphPlans();
    const mineOnly = await listRphPlans({ scope: "mine" });

    expect(access).toMatchObject({
      level: "MANAGE",
      membershipId: teacherA.membershipId,
      canManagePlan: true,
      canManageSettings: false,
      membership: { schoolId: schoolAId, userId: teacherA.id, role: "TEACHER" },
    });
    expect(allPlans.map(({ id }) => id).sort()).toEqual([planAId, otherPlanAId].sort());
    expect(allPlans.map(({ id }) => id)).not.toContain(planBId);
    expect(
      allPlans.find(({ id }) => id === otherPlanAId)?.creatorMembership.user.name,
    ).toBe("Guru A Lain");
    expect(mineOnly.map(({ id }) => id)).toEqual([planAId]);
  });

  it("lets VIEW teachers read all same-school plans and detail pages without edit authority", async () => {
    actAs(otherTeacherA);

    const access = await getRphAccess();
    const plans = await listRphPlans();
    const ownEditor = await getRphEditorData(otherPlanAId);
    const peerEditor = await getRphEditorData(planAId);

    expect(access).toMatchObject({
      level: "VIEW",
      membershipId: otherTeacherA.membershipId,
      canManagePlan: false,
      canManageSettings: false,
    });
    expect(plans.map(({ id }) => id).sort()).toEqual([planAId, otherPlanAId].sort());
    expect(plans.map(({ id }) => id)).not.toContain(planBId);
    expect(ownEditor).toMatchObject({
      plan: { id: otherPlanAId },
      canEditPlan: false,
    });
    expect(peerEditor).toMatchObject({
      plan: { id: planAId },
      canEditPlan: false,
    });
  });

  it("lets a principal read every current-school plan and loads groups on detail view, but never another school's", async () => {
    actAs(principalA);

    const access = await getRphAccess();
    const plans = await listRphPlans();
    const detail = await getRphEditorData(planAId);

    expect(access).toMatchObject({
      level: "MANAGE",
      canManagePlan: false,
      canManageSettings: true,
    });
    expect(plans.map(({ id }) => id).sort()).toEqual([planAId, otherPlanAId].sort());
    expect(plans.map(({ id }) => id)).not.toContain(planBId);
    expect(detail.canEditPlan).toBe(false);
    expect(detail.groups.map(({ id }) => id)).toEqual([groupAId]);

    const groups = await listRphGroups();
    expect(groups).toEqual([{ id: groupAId, name: "Kelompok A" }]);
  });

  it("returns accurate per-group status counts scoped strictly to the active school", async () => {
    const emptyGroup = await db.learningGroup.create({
      data: { schoolId: schoolAId, name: "Inklusi", ageBand: "4-7 tahun" },
    });
    await db.rphPlan.update({
      where: { id: otherPlanAId },
      data: { status: "READY" },
    });

    const stats = await listRphGroupsWithStats();
    expect(stats).toEqual([
      {
        id: emptyGroup.id,
        name: "Inklusi",
        ageBand: "4-7 tahun",
        totalPlans: 0,
        draftCount: 0,
        readyCount: 0,
        doneCount: 0,
      },
      {
        id: groupAId,
        name: "Kelompok A",
        ageBand: "4-5 tahun",
        totalPlans: 2,
        draftCount: 1,
        readyCount: 1,
        doneCount: 0,
      },
    ]);
  });

  it("applies school-scoped list filters", async () => {
    expect(
      await listRphPlans({
        learningGroupId: groupAId,
        status: "DRAFT",
        from: new Date("2026-09-14T00:00:00.000Z"),
        to: new Date("2026-09-14T00:00:00.000Z"),
      }),
    ).toEqual([expect.objectContaining({ id: planAId, theme: "Milik Guru A" })]);
  });

  it("allows reading peer editor records in the same school as read-only while hiding foreign-school plans", async () => {
    await expect(getRphEditorData(planAId)).resolves.toMatchObject({
      plan: {
        id: planAId,
        openingItems: [{ time: "", activity: "Pembuka" }],
        mainActivityItems: [{ time: "", activity: "Kegiatan inti" }],
        closingItems: [{ time: "", activity: "Penutup" }],
      },
      canEditPlan: true,
    });
    await expect(getRphEditorData(otherPlanAId)).resolves.toMatchObject({
      plan: { id: otherPlanAId },
      canEditPlan: false,
    });
    await expect(getRphEditorData(planBId)).rejects.toMatchObject({
      name: "RphRecordNotFoundError",
    });
  });

  it("allows same-school teachers to read peer RPH attachments while blocking peer deletion and foreign-school access", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "rph-collab-files-"));
    const prevStorageRoot = process.env.FILE_STORAGE_ROOT;
    process.env.FILE_STORAGE_ROOT = tempDir;

    try {
      const savedFile = await persistSchoolFile({
        schoolId: schoolAId,
        uploaderMembershipId: otherTeacherA.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "lembar-kegiatan.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 peer attachment"),
      });
      await db.rphAttachment.create({
        data: {
          schoolId: schoolAId,
          planId: otherPlanAId,
          fileId: savedFile.id,
        },
      });

      // teacherA (peer in same school with MANAGE) can GET attachment (200)
      actAs(teacherA);
      const getByPeer = await getFileRoute(new Request(`http://localhost/api/files/${savedFile.id}`), {
        params: Promise.resolve({ id: savedFile.id }),
      });
      expect(getByPeer.status).toBe(200);

      // teacherA CANNOT DELETE peer's attachment (403)
      const deleteByPeer = await deleteFileRoute(
        new Request(`http://localhost/api/files/${savedFile.id}`, { method: "DELETE" }),
        { params: Promise.resolve({ id: savedFile.id }) },
      );
      expect(deleteByPeer.status).toBe(403);

      // foreign school teacherB gets 404
      actAs(teacherB);
      const getByForeign = await getFileRoute(
        new Request(`http://localhost/api/files/${savedFile.id}`),
        { params: Promise.resolve({ id: savedFile.id }) },
      );
      expect(getByForeign.status).toBe(404);
    } finally {
      await db.rphAttachment.deleteMany({ where: { schoolId: schoolAId } });
      await db.fileAsset.deleteMany({ where: { schoolId: schoolAId } });
      if (prevStorageRoot === undefined) {
        delete process.env.FILE_STORAGE_ROOT;
      } else {
        process.env.FILE_STORAGE_ROOT = prevStorageRoot;
      }
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("uploads inlineActivity WebP files, isolates trashed plan attachments, and unlinks disk bytes only when all plan references are removed", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "rph-refcount-files-"));
    const prevStorageRoot = process.env.FILE_STORAGE_ROOT;
    process.env.FILE_STORAGE_ROOT = tempDir;

    try {
      actAs(teacherA);
      const formData = new FormData();
      formData.set("scope", "RPH_ATTACHMENT");
      formData.set("planId", planAId);
      formData.set("inlineActivity", "1");
      formData.set(
        "file",
        new File([Buffer.from("RIFFxxxxWEBPVP8 ")], "kegiatan-inti.webp", {
          type: "image/webp",
        }),
      );

      const uploadResponse = await uploadFileRoute(
        new Request("http://localhost/api/files", { method: "POST", body: formData }),
      );
      expect(uploadResponse.status).toBe(201);
      const uploadedJson = (await uploadResponse.json()) as { file: { id: string } };
      const fileId = uploadedJson.file.id;

      const attachmentRow = await db.rphAttachment.findFirstOrThrow({
        where: { schoolId: schoolAId, planId: planAId, fileId },
        include: { file: { select: { storageKey: true } } },
      });
      expect(attachmentRow.inlineActivity).toBe(true);
      const diskPath = resolveSafeStoragePath(attachmentRow.file.storageKey);

      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: planAId } },
        data: {
          mainActivityItems: [{ time: "08:00", activity: "Eksperimen", imageFileId: fileId }],
          mainActivities: "08:00 — Eksperimen",
        },
      });

      // Simulate duplicated plan referencing the same shared FileAsset
      const copiedPlan = await plan(
        schoolAId,
        groupAId,
        teacherA.membershipId,
        "2026-10-05",
        "Siang",
        "Salinan Foto",
      );
      await db.rphAttachment.create({
        data: { schoolId: schoolAId, planId: copiedPlan.id, fileId, inlineActivity: true },
      });

      // Deleting from active planAId scrubs imageFileId from planAId while keeping copiedPlan + FileAsset + disk file intact
      const deleteFromPlanA = await deleteFileRoute(
        new Request(`http://localhost/api/files/${fileId}?planId=${planAId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ id: fileId }) },
      );
      expect(deleteFromPlanA.status).toBe(200);
      const scrubbedPlanA = await db.rphPlan.findUniqueOrThrow({
        where: { schoolId_id: { schoolId: schoolAId, id: planAId } },
        select: { mainActivityItems: true },
      });
      expect(scrubbedPlanA.mainActivityItems).toEqual([{ time: "08:00", activity: "Eksperimen" }]);
      expect(await db.fileAsset.findUnique({ where: { id: fileId } })).not.toBeNull();
      await expect(access(diskPath)).resolves.toBeUndefined();

      // Reading while copiedPlan is active remains 200; trashing copiedPlan makes trashed-only GET 404
      const readWhileCopyActive = await getFileRoute(
        new Request(`http://localhost/api/files/${fileId}`),
        { params: Promise.resolve({ id: fileId }) },
      );
      expect(readWhileCopyActive.status).toBe(200);

      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: copiedPlan.id } },
        data: { trashedAt: new Date(), previousStatus: "DRAFT" },
      });
      const readWhenOnlyTrashed = await getFileRoute(
        new Request(`http://localhost/api/files/${fileId}`),
        { params: Promise.resolve({ id: fileId }) },
      );
      expect(readWhenOnlyTrashed.status).toBe(404);

      // Upload to trashed plan must be rejected cleanly
      const trashedUploadForm = new FormData();
      trashedUploadForm.set("scope", "RPH_ATTACHMENT");
      trashedUploadForm.set("planId", copiedPlan.id);
      trashedUploadForm.set(
        "file",
        new File([Buffer.from("RIFFxxxxWEBPVP8 ")], "ditolak.webp", {
          type: "image/webp",
        }),
      );
      const trashedUploadRes = await uploadFileRoute(
        new Request("http://localhost/api/files", {
          method: "POST",
          body: trashedUploadForm,
        }),
      );
      expect(trashedUploadRes.status).toBe(400);

      // Restore copiedPlan and delete its attachment -> now refcount is zero, removing FileAsset and disk bytes
      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: copiedPlan.id } },
        data: { trashedAt: null, previousStatus: null },
      });
      const deleteFromCopy = await deleteFileRoute(
        new Request(`http://localhost/api/files/${fileId}?planId=${copiedPlan.id}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ id: fileId }) },
      );
      expect(deleteFromCopy.status).toBe(200);
      expect(await db.fileAsset.findUnique({ where: { id: fileId } })).toBeNull();
      await expect(access(diskPath)).rejects.toThrow();
    } finally {
      await db.rphAttachment.deleteMany({ where: { schoolId: schoolAId } });
      await db.fileAsset.deleteMany({ where: { schoolId: schoolAId } });
      if (prevStorageRoot === undefined) {
        delete process.env.FILE_STORAGE_ROOT;
      } else {
        process.env.FILE_STORAGE_ROOT = prevStorageRoot;
      }
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("returns only active-school settings to a principal and rejects teachers", async () => {
    await db.learningObjective.createMany({
      data: [
        {
          schoolId: schoolAId,
          element: "JATI_DIRI",
          code: "A-01",
          title: "Tujuan A",
          description: "Sekolah A",
        },
        {
          schoolId: schoolBId,
          element: "JATI_DIRI",
          code: "B-01",
          title: "Tujuan B",
          description: "Sekolah B",
        },
      ],
    });

    await expect(getRphSettingsData()).rejects.toMatchObject({
      name: "RphAuthorizationError",
    });
    actAs(principalA);
    const settings = await getRphSettingsData();
    expect(settings.groups.map(({ id }) => id)).toContain(groupAId);
    expect(settings.groups.every(({ schoolId }) => schoolId === schoolAId)).toBe(true);
    expect(settings.objectives.map(({ code }) => code)).toEqual(["A-01"]);
  });

  it("excludes trashed plans from active queries, scopes trash visibility by role, and auto-purges expired trash after 30 days", async () => {
    expect(RPH_TRASH_RETENTION_DAYS).toBe(30);
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "rph-trash-purge-"));
    const prevStorageRoot = process.env.FILE_STORAGE_ROOT;
    process.env.FILE_STORAGE_ROOT = tempDir;

    try {
      const now = new Date("2026-12-22T00:00:00.000Z");
      const expiredAt = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      const recentAt = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

      const expiredOwnFile = await persistSchoolFile({
        schoolId: schoolAId,
        uploaderMembershipId: teacherA.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "expired.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 expired"),
      });
      const sharedFile = await persistSchoolFile({
        schoolId: schoolAId,
        uploaderMembershipId: teacherA.membershipId,
        scope: "RPH_ATTACHMENT",
        originalName: "shared.webp",
        mimeType: "image/webp",
        buffer: Buffer.from("RIFFxxxxWEBPVP8 shared"),
      });

      const [expiredAssetRow, sharedAssetRow] = await Promise.all([
        db.fileAsset.findUniqueOrThrow({
          where: { id: expiredOwnFile.id },
          select: { storageKey: true },
        }),
        db.fileAsset.findUniqueOrThrow({
          where: { id: sharedFile.id },
          select: { storageKey: true },
        }),
      ]);

      const expiredTeacherPlan = await plan(
        schoolAId,
        groupAId,
        teacherA.membershipId,
        "2026-10-10",
        "Pagi",
        "RPH Kedaluwarsa",
      );
      await db.rphAttachment.createMany({
        data: [
          { schoolId: schoolAId, planId: expiredTeacherPlan.id, fileId: expiredOwnFile.id, inlineActivity: true },
          { schoolId: schoolAId, planId: expiredTeacherPlan.id, fileId: sharedFile.id, inlineActivity: true },
          { schoolId: schoolAId, planId: planAId, fileId: sharedFile.id, inlineActivity: true },
        ],
      });
      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: expiredTeacherPlan.id } },
        data: { trashedAt: expiredAt, previousStatus: "READY" },
      });

      // Keep otherTeacherA plan in recent trash (5 days old)
      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: otherPlanAId } },
        data: { trashedAt: recentAt, previousStatus: "READY" },
      });

      // VIEW-only or peer teacher cannot see peer's recent trash; principal sees school trash before expiry
      actAs(principalA);
      const beforePurgePrincipal = await listTrashedRphPlans();
      expect(beforePurgePrincipal.map((p) => p.id)).toContain(otherPlanAId);
      expect(beforePurgePrincipal.find((p) => p.id === otherPlanAId)?.daysRemaining).toBeGreaterThanOrEqual(24);
      expect(beforePurgePrincipal.map((p) => p.id)).not.toContain(planBId);
      // Expired plan was already auto-purged when listing trash
      expect(beforePurgePrincipal.map((p) => p.id)).not.toContain(expiredTeacherPlan.id);
      expect(await db.rphPlan.findUnique({ where: { id: expiredTeacherPlan.id } })).toBeNull();
      // Orphaned expired disk file removed, shared disk file preserved!
      expect(await db.fileAsset.findUnique({ where: { id: expiredOwnFile.id } })).toBeNull();
      await expect(access(resolveSafeStoragePath(expiredAssetRow.storageKey))).rejects.toThrow();
      expect(await db.fileAsset.findUnique({ where: { id: sharedFile.id } })).not.toBeNull();
      await expect(access(resolveSafeStoragePath(sharedAssetRow.storageKey))).resolves.toBeUndefined();

      // teacherA sees 0 trashed plans now (their expired one purged; peer's recent trash hidden from teacherA)
      actAs(teacherA);
      expect(await countTrashedRphPlans()).toBe(0);
      expect(await listTrashedRphPlans()).toEqual([]);

      // Move planAId to recent trash -> active list & group hub omit trashed plans
      await db.rphPlan.update({
        where: { schoolId_id: { schoolId: schoolAId, id: planAId } },
        data: { trashedAt: new Date(), previousStatus: "DRAFT" },
      });
      expect(await listRphPlans()).toEqual([]);
      expect(await countTrashedRphPlans()).toBe(1);
      await expect(getRphEditorData(planAId)).rejects.toMatchObject({ name: "RphRecordNotFoundError" });
      expect(await purgeExpiredTrashedRphPlans(schoolAId)).toBe(0);
    } finally {
      await db.rphAttachment.deleteMany({ where: { schoolId: schoolAId } });
      await db.fileAsset.deleteMany({ where: { schoolId: schoolAId } });
      if (prevStorageRoot === undefined) {
        delete process.env.FILE_STORAGE_ROOT;
      } else {
        process.env.FILE_STORAGE_ROOT = prevStorageRoot;
      }
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
