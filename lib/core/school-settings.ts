import { compare } from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { recordAudit } from "./audit";
import { getOptionalSessionId, requireSession } from "./auth";
import { replaceControlledCredential } from "./controlled-credentials";
import { db } from "./db";
import { hashControlledPassword, passwordSchema } from "./password-policy";
import type { ModuleKey, PermissionLevel } from "./permissions";
import { requireActiveMembership } from "./school-context";
import { getSchoolStorageUsage } from "./storage";
import { getSchoolLetterhead, type SchoolLetterheadDTO } from "../rph/rph";

export class SchoolSettingsAuthorizationError extends Error {
  constructor(message = "Akses pengaturan sekolah ditolak.") {
    super(message);
    this.name = "SchoolSettingsAuthorizationError";
  }
}

export class SchoolSettingsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchoolSettingsValidationError";
  }
}

export class SchoolSettingsNotFoundError extends Error {
  constructor(message = "Data sekolah atau logo tidak ditemukan di sekolah aktif.") {
    super(message);
    this.name = "SchoolSettingsNotFoundError";
  }
}

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const optionalLogoIdSchema = z
  .union([z.string().trim().min(1).max(128), z.literal(""), z.null()])
  .optional()
  .transform((value) => value || null);

export const schoolProfileSchema = z.object({
  schoolName: z
    .string()
    .trim()
    .min(2, "Nama sekolah minimal 2 karakter.")
    .max(160, "Nama sekolah maksimal 160 karakter.")
    .optional(),
  letterheadSubtitle: optionalTrimmed(160),
  address: optionalTrimmed(320),
  phone: optionalTrimmed(60),
  email: z
    .union([
      z.string().trim().email("Format email sekolah tidak valid.").max(160),
      z.literal(""),
    ])
    .transform((value) => value || null),
  npsn: optionalTrimmed(40),
  principalName: optionalTrimmed(120),
  logoFileId: optionalLogoIdSchema,
});

export type SaveSchoolProfileInput = {
  schoolName?: string;
  letterheadSubtitle: string;
  address: string;
  phone: string;
  email: string;
  npsn: string;
  principalName: string;
  logoFileId: string | null;
};

export type SchoolTeacherItem = {
  id: string;
  name: string;
  email: string;
  permissions: Partial<Record<ModuleKey, PermissionLevel>>;
  assignedClassLabels: string[];
};

export type SchoolGeneralSettingsData = {
  role: "PRINCIPAL" | "TEACHER";
  schoolId: string;
  schoolName: string;
  schoolLogoFile: { id: string; originalName: string } | null;
  user: {
    id: string;
    name: string;
    email: string;
  };
  letterhead: SchoolLetterheadDTO | null;
  teachers: SchoolTeacherItem[];
  storageUsage: {
    usedBytes: number;
    quotaBytes: number;
    fileCount: number;
    percentUsed: number;
    nearQuotaWarning: boolean;
  } | null;
};

async function requirePrincipalActor(client: Prisma.TransactionClient = db) {
  const membership = await requireActiveMembership(client);
  if (membership.role !== "PRINCIPAL") {
    throw new SchoolSettingsAuthorizationError(
      "Hanya kepala sekolah yang dapat mengubah profil, logo, dan pengaturan sekolah.",
    );
  }
  return membership;
}

async function requireSchoolMemberActor(client: Prisma.TransactionClient = db) {
  const membership = await requireActiveMembership(client);
  if (membership.role !== "PRINCIPAL" && membership.role !== "TEACHER") {
    throw new SchoolSettingsAuthorizationError(
      "Pengaturan akun sekolah hanya tersedia untuk Kepala Sekolah dan Guru.",
    );
  }
  return membership;
}

export async function saveSchoolProfile(
  input: SaveSchoolProfileInput,
): Promise<{ id: string; schoolName: string }> {
  await requirePrincipalActor();
  const parsed = schoolProfileSchema.parse(input);

  return db.$transaction(async (tx) => {
    const actor = await requirePrincipalActor(tx);
    const schoolId = actor.schoolId;

    if (parsed.logoFileId) {
      const logo = await tx.fileAsset.findFirst({
        where: {
          id: parsed.logoFileId,
          schoolId,
          scope: "SCHOOL_LOGO",
          archivedAt: null,
        },
        select: { id: true },
      });
      if (!logo) {
        throw new SchoolSettingsNotFoundError();
      }
    }

    const updated = await tx.school.update({
      where: { id: schoolId },
      data: {
        ...(parsed.schoolName !== undefined ? { name: parsed.schoolName } : {}),
        letterheadSubtitle: parsed.letterheadSubtitle,
        address: parsed.address,
        phone: parsed.phone,
        email: parsed.email,
        npsn: parsed.npsn,
        principalName: parsed.principalName,
        logoFileId: parsed.logoFileId,
      },
      select: { id: true, name: true },
    });

    await recordAudit(
      {
        actorUserId: actor.userId,
        schoolId,
        action: "SCHOOL_PROFILE_UPDATED",
        entityType: "School",
        entityId: schoolId,
        metadata: {
          hasLogo: String(Boolean(parsed.logoFileId)),
          renamed: String(parsed.schoolName !== undefined),
        },
      },
      tx,
    );

    return { id: updated.id, schoolName: updated.name };
  });
}

export async function getSchoolGeneralSettings(): Promise<SchoolGeneralSettingsData> {
  const actor = await requireActiveMembership();
  if (actor.role !== "PRINCIPAL" && actor.role !== "TEACHER") {
    throw new SchoolSettingsAuthorizationError(
      "Pengaturan sekolah hanya tersedia untuk akun Kepala Sekolah dan Guru.",
    );
  }

  const [user, school] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: actor.userId },
      select: { id: true, name: true, email: true },
    }),
    db.school.findUniqueOrThrow({
      where: { id: actor.schoolId },
      select: {
        id: true,
        name: true,
        logoFile: {
          select: { id: true, originalName: true, archivedAt: true },
        },
      },
    }),
  ]);

  const schoolLogoFile =
    school.logoFile && !school.logoFile.archivedAt
      ? { id: school.logoFile.id, originalName: school.logoFile.originalName }
      : null;

  if (actor.role === "TEACHER") {
    return {
      role: "TEACHER",
      schoolId: school.id,
      schoolName: school.name,
      schoolLogoFile,
      user,
      letterhead: null,
      teachers: [],
      storageUsage: null,
    };
  }

  const [letterhead, teacherRows, storageUsage] = await Promise.all([
    getSchoolLetterhead(actor.schoolId),
    db.schoolMembership.findMany({
      where: { schoolId: actor.schoolId, role: "TEACHER" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        permissions: { select: { module: true, level: true } },
        assignedClasses: {
          orderBy: [{ isHomeroom: "desc" }, { createdAt: "asc" }],
          select: {
            isHomeroom: true,
            schoolClass: {
              select: {
                name: true,
                academicYear: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
    getSchoolStorageUsage(actor.schoolId),
  ]);

  const teachers: SchoolTeacherItem[] = teacherRows.map((teacher) => ({
    id: teacher.id,
    name: teacher.user.name,
    email: teacher.user.email,
    permissions: Object.fromEntries(
      teacher.permissions.map(({ module, level }) => [module, level]),
    ) as Partial<Record<ModuleKey, PermissionLevel>>,
    assignedClassLabels: teacher.assignedClasses.map(
      ({ isHomeroom, schoolClass }) =>
        `${schoolClass.name} (${schoolClass.academicYear.name})${isHomeroom ? " · Wali kelas" : ""}`,
    ),
  }));

  return {
    role: "PRINCIPAL",
    schoolId: school.id,
    schoolName: school.name,
    schoolLogoFile,
    user,
    letterhead,
    teachers,
    storageUsage: {
      usedBytes: storageUsage.usedBytes,
      quotaBytes: storageUsage.quotaBytes,
      fileCount: storageUsage.fileCount,
      percentUsed: storageUsage.percentUsed,
      nearQuotaWarning: storageUsage.nearQuotaWarning,
    },
  };
}

const ownProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama lengkap wajib diisi.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
});

export async function updateOwnProfile(input: { name: string }): Promise<{ name: string }> {
  await requireSchoolMemberActor();
  const parsed = ownProfileSchema.parse(input);

  return db.$transaction(async (tx) => {
    const member = await requireSchoolMemberActor(tx);
    const updated = await tx.user.update({
      where: { id: member.userId },
      data: { name: parsed.name },
      select: { name: true },
    });

    await recordAudit(
      {
        actorUserId: member.userId,
        schoolId: member.schoolId,
        action: "OWN_PROFILE_UPDATED",
        entityType: "User",
        entityId: member.userId,
        metadata: {},
      },
      tx,
    );

    return updated;
  });
}

const ownPasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Kata sandi saat ini wajib diisi.")
      .max(72, "Kata sandi maksimal 72 karakter."),
    newPassword: passwordSchema,
    confirmPassword: z
      .string()
      .min(1, "Konfirmasi kata sandi wajib diisi.")
      .max(72, "Kata sandi maksimal 72 karakter."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi kata sandi baru tidak cocok.",
  });

export async function changeOwnPassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const session = await requireSession();
  await requireSchoolMemberActor();
  const parsed = ownPasswordSchema.parse(input);

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      passwordHash: true,
      accounts: {
        where: { providerId: "credential" },
        select: { password: true },
        take: 1,
      },
    },
  });

  const existingHash = user?.passwordHash ?? user?.accounts[0]?.password ?? null;
  if (!user || !existingHash) {
    throw new SchoolSettingsValidationError("Kredensial akun tidak ditemukan.");
  }

  const verified = await compare(parsed.currentPassword, existingHash);
  if (!verified) {
    throw new SchoolSettingsValidationError("Kata sandi saat ini tidak sesuai.");
  }

  const newHash = await hashControlledPassword(parsed.newPassword);
  const preserveSessionId = await getOptionalSessionId();

  await db.$transaction(
    async (tx) => {
      const txActor = await requireSchoolMemberActor(tx);
      const freshUser = await tx.user.findUnique({
        where: { id: user.id },
        select: {
          passwordHash: true,
          accounts: {
            where: { providerId: "credential" },
            select: { password: true },
            take: 1,
          },
        },
      });
      const currentStoredHash =
        freshUser?.passwordHash ?? freshUser?.accounts[0]?.password ?? null;
      if (currentStoredHash !== existingHash) {
        throw new SchoolSettingsValidationError(
          "Kredensial akun berubah secara bersamaan. Silakan muat ulang dan coba lagi.",
        );
      }
      if (preserveSessionId) {
        const activeSession = await tx.session.findUnique({
          where: { id: preserveSessionId },
          select: { userId: true },
        });
        if (!activeSession || activeSession.userId !== user.id) {
          throw new SchoolSettingsValidationError(
            "Sesi Anda tidak lagi aktif. Silakan masuk ulang terlebih dahulu.",
          );
        }
      }

      await replaceControlledCredential(tx, user.id, newHash, {
        preserveSessionId,
      });
      await recordAudit(
        {
          actorUserId: user.id,
          schoolId: txActor.schoolId,
          action: "OWN_PASSWORD_CHANGED",
          entityType: "User",
          entityId: user.id,
          metadata: { keptCurrentSession: String(Boolean(preserveSessionId)) },
        },
        tx,
      );
    },
    { isolationLevel: "Serializable" },
  );
}
