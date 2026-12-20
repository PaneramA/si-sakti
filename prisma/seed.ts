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

  const academicYear = await prisma.academicYear.upsert({
    where: { id: "seed-academic-year-tk-ceria-2026" },
    update: {
      schoolId: school.id,
      name: "2026/2027",
      startsAt: new Date("2026-07-13T00:00:00.000Z"),
      endsAt: new Date("2027-06-25T00:00:00.000Z"),
      isActive: true,
    },
    create: {
      id: "seed-academic-year-tk-ceria-2026",
      schoolId: school.id,
      name: "2026/2027",
      startsAt: new Date("2026-07-13T00:00:00.000Z"),
      endsAt: new Date("2027-06-25T00:00:00.000Z"),
      isActive: true,
    },
  });

  const schoolClass = await prisma.schoolClass.upsert({
    where: { id: "seed-class-tk-ceria-b1" },
    update: {
      schoolId: school.id,
      academicYearId: academicYear.id,
      learningGroupId: "seed-learning-group-tk-ceria-b",
      name: "Kelompok B1",
      ageBand: "5–6 tahun",
    },
    create: {
      id: "seed-class-tk-ceria-b1",
      schoolId: school.id,
      academicYearId: academicYear.id,
      learningGroupId: "seed-learning-group-tk-ceria-b",
      name: "Kelompok B1",
      ageBand: "5–6 tahun",
    },
  });

  const teacherMembership = await prisma.schoolMembership.findUnique({
    where: {
      userId_schoolId: {
        userId: "seed-teacher-tk-ceria",
        schoolId: school.id,
      },
    },
    select: { id: true },
  });

  if (teacherMembership) {
    await prisma.classTeacher.upsert({
      where: {
        classId_membershipId: {
          classId: schoolClass.id,
          membershipId: teacherMembership.id,
        },
      },
      update: { schoolId: school.id, isHomeroom: true },
      create: {
        schoolId: school.id,
        classId: schoolClass.id,
        membershipId: teacherMembership.id,
        isHomeroom: true,
      },
    });
  }

  const students = [
    {
      id: "seed-student-tk-ceria-1",
      studentNumber: "2026-001",
      name: "Alya Putri",
      birthDate: new Date("2021-03-14T00:00:00.000Z"),
      guardianName: "Siti Rahma",
      emergencyPhone: "081234567890",
    },
    {
      id: "seed-student-tk-ceria-2",
      studentNumber: "2026-002",
      name: "Bima Pratama",
      birthDate: new Date("2021-08-22T00:00:00.000Z"),
      guardianName: "Ahmad Pratama",
      emergencyPhone: "081298765432",
    },
  ];

  for (const student of students) {
    await prisma.student.upsert({
      where: { id: student.id },
      update: { ...student, schoolId: school.id, status: "ACTIVE" },
      create: { ...student, schoolId: school.id, status: "ACTIVE" },
    });
    await prisma.studentClassEnrollment.upsert({
      where: {
        studentId_classId: { studentId: student.id, classId: schoolClass.id },
      },
      update: { schoolId: school.id, active: true },
      create: {
        id: `enrollment-${student.id}`,
        schoolId: school.id,
        studentId: student.id,
        classId: schoolClass.id,
        active: true,
      },
    });
  }

  const principalMembership = await prisma.schoolMembership.findUnique({
    where: {
      userId_schoolId: {
        userId: "seed-principal-tk-ceria",
        schoolId: school.id,
      },
    },
    select: { id: true },
  });

  if (principalMembership) {
    const paidBill = await prisma.studentBill.upsert({
      where: { id: "seed-bill-tk-ceria-1" },
      update: {
        schoolId: school.id,
        studentId: "seed-student-tk-ceria-1",
        title: "SPP Juli 2026",
        periodMonth: 7,
        periodYear: 2026,
        amount: 250000,
        paidAmount: 250000,
        dueDate: new Date("2026-07-10T00:00:00.000Z"),
        status: "PAID",
      },
      create: {
        id: "seed-bill-tk-ceria-1",
        schoolId: school.id,
        studentId: "seed-student-tk-ceria-1",
        title: "SPP Juli 2026",
        periodMonth: 7,
        periodYear: 2026,
        amount: 250000,
        paidAmount: 250000,
        dueDate: new Date("2026-07-10T00:00:00.000Z"),
        status: "PAID",
      },
    });

    await prisma.studentBill.upsert({
      where: { id: "seed-bill-tk-ceria-2" },
      update: {
        schoolId: school.id,
        studentId: "seed-student-tk-ceria-2",
        title: "SPP Juli 2026",
        periodMonth: 7,
        periodYear: 2026,
        amount: 250000,
        paidAmount: 0,
        dueDate: new Date("2026-07-10T00:00:00.000Z"),
        status: "UNPAID",
      },
      create: {
        id: "seed-bill-tk-ceria-2",
        schoolId: school.id,
        studentId: "seed-student-tk-ceria-2",
        title: "SPP Juli 2026",
        periodMonth: 7,
        periodYear: 2026,
        amount: 250000,
        paidAmount: 0,
        dueDate: new Date("2026-07-10T00:00:00.000Z"),
        status: "UNPAID",
      },
    });

    const seedPayment = await prisma.payment.upsert({
      where: { id: "seed-payment-tk-ceria-1" },
      update: {
        schoolId: school.id,
        billId: paidBill.id,
        studentId: "seed-student-tk-ceria-1",
        recordedByMembershipId: principalMembership.id,
        amount: 250000,
        paidAt: new Date("2026-07-08T00:00:00.000Z"),
        method: "CASH",
        note: "Pembayaran tunai di sekolah",
        status: "POSTED",
      },
      create: {
        id: "seed-payment-tk-ceria-1",
        schoolId: school.id,
        billId: paidBill.id,
        studentId: "seed-student-tk-ceria-1",
        recordedByMembershipId: principalMembership.id,
        amount: 250000,
        paidAt: new Date("2026-07-08T00:00:00.000Z"),
        method: "CASH",
        note: "Pembayaran tunai di sekolah",
        status: "POSTED",
      },
    });

    await prisma.receiptRecord.upsert({
      where: { id: "seed-receipt-tk-ceria-1" },
      update: {
        schoolId: school.id,
        paymentId: seedPayment.id,
        receiptNumber: "KW-2026-0001",
      },
      create: {
        id: "seed-receipt-tk-ceria-1",
        schoolId: school.id,
        paymentId: seedPayment.id,
        receiptNumber: "KW-2026-0001",
      },
    });

    await prisma.cashTransaction.upsert({
      where: { id: "seed-cash-tk-ceria-in-1" },
      update: {
        schoolId: school.id,
        recordedByMembershipId: principalMembership.id,
        direction: "IN",
        category: "SPP",
        amount: 250000,
        occurredAt: new Date("2026-07-08T00:00:00.000Z"),
        description: "Penerimaan SPP Juli - Alya Putri",
        status: "POSTED",
      },
      create: {
        id: "seed-cash-tk-ceria-in-1",
        schoolId: school.id,
        recordedByMembershipId: principalMembership.id,
        direction: "IN",
        category: "SPP",
        amount: 250000,
        occurredAt: new Date("2026-07-08T00:00:00.000Z"),
        description: "Penerimaan SPP Juli - Alya Putri",
        status: "POSTED",
      },
    });

    await prisma.cashTransaction.upsert({
      where: { id: "seed-cash-tk-ceria-out-1" },
      update: {
        schoolId: school.id,
        recordedByMembershipId: principalMembership.id,
        direction: "OUT",
        category: "Perlengkapan Belajar",
        amount: 85000,
        occurredAt: new Date("2026-07-09T00:00:00.000Z"),
        description: "Pembelian krayon dan kertas gambar",
        status: "POSTED",
      },
      create: {
        id: "seed-cash-tk-ceria-out-1",
        schoolId: school.id,
        recordedByMembershipId: principalMembership.id,
        direction: "OUT",
        category: "Perlengkapan Belajar",
        amount: 85000,
        occurredAt: new Date("2026-07-09T00:00:00.000Z"),
        description: "Pembelian krayon dan kertas gambar",
        status: "POSTED",
      },
    });

    const item2 = await prisma.inventoryItem.upsert({
      where: { id: "seed-inventory-tk-ceria-1" },
      update: {
        schoolId: school.id,
        code: "INV-001",
        name: "Meja Belajar Kelompok",
        category: "Mebel",
        location: "Ruang Kelompok B1",
        quantity: 4,
        acquiredAt: new Date("2025-07-15T00:00:00.000Z"),
        condition: "GOOD",
        notes: "Meja kayu ukuran anak",
      },
      create: {
        id: "seed-inventory-tk-ceria-1",
        schoolId: school.id,
        code: "INV-001",
        name: "Meja Belajar Kelompok",
        category: "Mebel",
        location: "Ruang Kelompok B1",
        quantity: 4,
        acquiredAt: new Date("2025-07-15T00:00:00.000Z"),
        condition: "GOOD",
        notes: "Meja kayu ukuran anak",
      },
    });

    const swing = await prisma.inventoryItem.upsert({
      where: { id: "seed-inventory-tk-ceria-2" },
      update: {
        schoolId: school.id,
        code: "INV-002",
        name: "Ayunan Taman",
        category: "APE Luar",
        location: "Halaman Bermain",
        quantity: 2,
        acquiredAt: new Date("2024-08-10T00:00:00.000Z"),
        condition: "NEEDS_MAINTENANCE",
        notes: "Rantai perlu pelumasan berkala",
      },
      create: {
        id: "seed-inventory-tk-ceria-2",
        schoolId: school.id,
        code: "INV-002",
        name: "Ayunan Taman",
        category: "APE Luar",
        location: "Halaman Bermain",
        quantity: 2,
        acquiredAt: new Date("2024-08-10T00:00:00.000Z"),
        condition: "NEEDS_MAINTENANCE",
        notes: "Rantai perlu pelumasan berkala",
      },
    });

    if (item2 && swing) {
      await prisma.inventoryMaintenanceLog.upsert({
        where: { id: "seed-inventory-log-tk-ceria-1" },
        update: {
          schoolId: school.id,
          itemId: swing.id,
          recordedByMembershipId: principalMembership.id,
          previousCondition: "GOOD",
          newCondition: "NEEDS_MAINTENANCE",
          note: "Cat tiang mulai terkelupas, jadwalkan pengecatan ulang",
        },
        create: {
          id: "seed-inventory-log-tk-ceria-1",
          schoolId: school.id,
          itemId: swing.id,
          recordedByMembershipId: principalMembership.id,
          previousCondition: "GOOD",
          newCondition: "NEEDS_MAINTENANCE",
          note: "Cat tiang mulai terkelupas, jadwalkan pengecatan ulang",
        },
      });
    }
  }
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
