import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

const modules = [
  "DASHBOARD",
  "STUDENTS",
  "RPH",
  "FINANCE",
  "INVENTORY",
  "USERS",
] as const;

type SeedIdentity = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: "SUPERUSER" | "PRINCIPAL" | "TEACHER";
  permissions: Partial<
    Record<(typeof modules)[number], "NONE" | "VIEW" | "MANAGE">
  >;
};

const identities: SeedIdentity[] = [
  {
    id: "seed-superuser",
    name: "Administrator Platform",
    email: "superuser@platform.test",
    password: "SandiSuperuser123!",
    role: "SUPERUSER",
    permissions: Object.fromEntries(
      modules.map((moduleKey) => [moduleKey, "MANAGE"]),
    ),
  },
  {
    id: "seed-principal-tk-ceria",
    name: "Kepala Sekolah TK Ceria",
    email: "principal@tk-ceria.test",
    password: "SandiAman123!",
    role: "PRINCIPAL",
    permissions: Object.fromEntries(
      modules.map((moduleKey) => [moduleKey, "MANAGE"]),
    ),
  },
  {
    id: "seed-teacher-tk-ceria",
    name: "Guru TK Ceria",
    email: "teacher@tk-ceria.test",
    password: "SandiGuru123!",
    role: "TEACHER",
    permissions: {
      DASHBOARD: "VIEW",
      STUDENTS: "VIEW",
      RPH: "MANAGE",
      FINANCE: "NONE",
      INVENTORY: "VIEW",
      USERS: "NONE",
    },
  },
];

async function seedIdentity(identity: SeedIdentity, schoolId: string) {
  const password = await hash(identity.password, 12);
  const user = await prisma.user.upsert({
    where: { email: identity.email },
    update: {
      name: identity.name,
      emailVerified: true,
      activeSchoolId: schoolId,
      passwordHash: password,
    },
    create: {
      id: identity.id,
      email: identity.email,
      emailVerified: true,
      activeSchoolId: schoolId,
      name: identity.name,
      passwordHash: password,
    },
  });

  await prisma.account.upsert({
    where: {
      providerId_accountId: {
        providerId: "credential",
        accountId: user.id,
      },
    },
    update: { password },
    create: {
      id: `account-${identity.id}`,
      providerId: "credential",
      accountId: user.id,
      userId: user.id,
      password,
    },
  });

  const membership = await prisma.schoolMembership.upsert({
    where: { userId_schoolId: { userId: user.id, schoolId } },
    update: { role: identity.role },
    create: { userId: user.id, schoolId, role: identity.role },
  });

  for (const moduleKey of modules) {
    const level = identity.permissions[moduleKey] ?? "NONE";
    await prisma.modulePermission.upsert({
      where: {
        membershipId_module: { membershipId: membership.id, module: moduleKey },
      },
      update: { level },
      create: { membershipId: membership.id, module: moduleKey, level },
    });
  }
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Development seed is disabled in production.");
  }

  if (process.env.NODE_ENV !== "development") {
    throw new Error("Development seed is only available when NODE_ENV=development.");
  }

  if (process.env.ALLOW_DEVELOPMENT_SEED !== "true") {
    throw new Error(
      "Set ALLOW_DEVELOPMENT_SEED=true to create local development identities.",
    );
  }

  const school = await prisma.school.upsert({
    where: { slug: "tk-ceria" },
    update: { name: "TK Ceria" },
    create: {
      id: "seed-school-tk-ceria",
      name: "TK Ceria",
      slug: "tk-ceria",
    },
  });

  for (const identity of identities) {
    await seedIdentity(identity, school.id);
  }

  await prisma.learningGroup.upsert({
    where: { id: "seed-learning-group-tk-ceria-b" },
    update: { schoolId: school.id, name: "Kelompok B", ageBand: "5–6 tahun" },
    create: {
      id: "seed-learning-group-tk-ceria-b",
      schoolId: school.id,
      name: "Kelompok B",
      ageBand: "5–6 tahun",
    },
  });

  const objectives = [
    {
      id: "seed-objective-tk-ceria-nabp-1",
      element: "NILAI_AGAMA_DAN_BUDI_PEKERTI" as const,
      code: "NABP-1",
      title: "Mengenal ciptaan Tuhan",
      description: "Anak menunjukkan rasa syukur saat merawat tanaman.",
    },
    {
      id: "seed-objective-tk-ceria-jd-1",
      element: "JATI_DIRI" as const,
      code: "JD-1",
      title: "Bekerja sama dalam kegiatan bermain",
      description: "Anak terlibat dan berbagi peran dengan teman.",
    },
    {
      id: "seed-objective-tk-ceria-dlmstresa-1",
      element:
        "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI" as const,
      code: "DLMSTReSA-1",
      title: "Mengamati pertumbuhan tanaman",
      description: "Anak mengamati perubahan sederhana pada tanaman.",
    },
  ];

  for (const objective of objectives) {
    await prisma.learningObjective.upsert({
      where: { id: objective.id },
      update: { schoolId: school.id, ...objective, active: true },
      create: { schoolId: school.id, ...objective, active: true },
    });
  }

  await prisma.rphTemplate.upsert({
    where: { id: "seed-rph-template-tk-ceria-kebun-sekolah" },
    update: {
      schoolId: school.id,
      name: "Kebun sekolah",
      planLabel: "RPH",
      theme: "Aku dan lingkungan",
      subtheme: "Kebun sekolah",
      opening: "Bernyanyi dan mengamati kebun.",
      mainActivities: "Menanam serta merawat bibit bersama.",
      closing: "Berbagi cerita tentang pengalaman menanam.",
      materials: "Benih, tanah, pot, dan alat siram.",
      assessmentFocus: "Rasa syukur, kerja sama, dan pengamatan.",
      assessmentTechniques: "Observasi, Catatan anekdot",
    },
    create: {
      id: "seed-rph-template-tk-ceria-kebun-sekolah",
      schoolId: school.id,
      name: "Kebun sekolah",
      planLabel: "RPH",
      theme: "Aku dan lingkungan",
      subtheme: "Kebun sekolah",
      opening: "Bernyanyi dan mengamati kebun.",
      mainActivities: "Menanam serta merawat bibit bersama.",
      closing: "Berbagi cerita tentang pengalaman menanam.",
      materials: "Benih, tanah, pot, dan alat siram.",
      assessmentFocus: "Rasa syukur, kerja sama, dan pengamatan.",
      assessmentTechniques: "Observasi, Catatan anekdot",
    },
  });
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
