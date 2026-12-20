import crypto from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "",
  schoolIds: [] as string[],
  userIds: [] as string[],
  tempDirs: [] as string[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/core/auth", () => ({
  requireSession: vi.fn(async () => ({ user: { id: state.userId } })),
}));

import { saveSchoolLetterhead } from "../../app/(protected)/rph/settings-actions";
import { db } from "../../lib/core/db";
import { RphAuthorizationError, RphRecordNotFoundError, getSchoolLetterhead } from "../../lib/rph/rph";
import { persistSchoolFile } from "../../lib/core/storage";

describe("School letterhead actions and isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (state.userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: state.userIds } } });
    }
    if (state.schoolIds.length > 0) {
      await db.school.updateMany({
        where: { id: { in: state.schoolIds } },
        data: { logoFileId: null },
      });
      await db.school.deleteMany({ where: { id: { in: state.schoolIds } } });
      state.schoolIds.length = 0;
    }
    if (state.userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: state.userIds } } });
      state.userIds.length = 0;
    }
    while (state.tempDirs.length > 0) {
      await rm(state.tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("lets principal save school logo & letterhead, and isolates teachers and foreign schools", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sekolah-logo-"));
    state.tempDirs.push(dir);
    process.env.FILE_STORAGE_ROOT = dir;

    const suffix = crypto.randomUUID();
    const schoolA = await db.school.create({ data: { name: "TK Kop A", slug: `tk-kop-a-${suffix}` } });
    const schoolB = await db.school.create({ data: { name: "TK Kop B", slug: `tk-kop-b-${suffix}` } });
    state.schoolIds.push(schoolA.id, schoolB.id);

    const principal = await db.user.create({
      data: { email: `p-${suffix}@test.local`, name: "Kepala A", activeSchoolId: schoolA.id },
    });
    const teacher = await db.user.create({
      data: { email: `t-${suffix}@test.local`, name: "Guru A", activeSchoolId: schoolA.id },
    });
    const principalB = await db.user.create({
      data: { email: `pb-${suffix}@test.local`, name: "Kepala B", activeSchoolId: schoolB.id },
    });
    state.userIds.push(principal.id, teacher.id, principalB.id);

    const mPrincipal = await db.schoolMembership.create({
      data: { userId: principal.id, schoolId: schoolA.id, role: "PRINCIPAL" },
    });
    await db.schoolMembership.create({
      data: {
        userId: teacher.id,
        schoolId: schoolA.id,
        role: "TEACHER",
        permissions: { create: [{ module: "RPH", level: "MANAGE" }] },
      },
    });
    const mPrincipalB = await db.schoolMembership.create({
      data: { userId: principalB.id, schoolId: schoolB.id, role: "PRINCIPAL" },
    });

    const logoA = await persistSchoolFile({
      schoolId: schoolA.id,
      uploaderMembershipId: mPrincipal.id,
      scope: "SCHOOL_LOGO",
      originalName: "logo-a.png",
      mimeType: "image/png",
      buffer: Buffer.from("fake-png"),
    });
    const logoB = await persistSchoolFile({
      schoolId: schoolB.id,
      uploaderMembershipId: mPrincipalB.id,
      scope: "SCHOOL_LOGO",
      originalName: "logo-b.png",
      mimeType: "image/png",
      buffer: Buffer.from("fake-png"),
    });

    state.userId = principal.id;
    await saveSchoolLetterhead({
      letterheadSubtitle: "YAYASAN CERIA NUSANTARA",
      address: "Jl. Anggrek No. 5",
      phone: "022-123456",
      email: "halo@tk-a.sch.id",
      npsn: "20299999",
      principalName: "Hj. Aminah, S.Pd.",
      logoFileId: logoA.id,
    });

    const loaded = await getSchoolLetterhead(schoolA.id);
    expect(loaded).toEqual({
      schoolName: "TK Kop A",
      letterheadSubtitle: "YAYASAN CERIA NUSANTARA",
      address: "Jl. Anggrek No. 5",
      phone: "022-123456",
      email: "halo@tk-a.sch.id",
      npsn: "20299999",
      principalName: "Hj. Aminah, S.Pd.",
      logoFile: { id: logoA.id, originalName: "logo-a.png" },
    });

    await expect(
      saveSchoolLetterhead({
        letterheadSubtitle: "",
        address: "",
        phone: "",
        email: "",
        npsn: "",
        principalName: "",
        logoFileId: logoB.id,
      }),
    ).rejects.toBeInstanceOf(RphRecordNotFoundError);

    state.userId = teacher.id;
    await expect(
      saveSchoolLetterhead({
        letterheadSubtitle: "",
        address: "Hack",
        phone: "",
        email: "",
        npsn: "",
        principalName: "",
        logoFileId: null,
      }),
    ).rejects.toBeInstanceOf(RphAuthorizationError);
  });
});
