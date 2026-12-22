import { cache } from "react";

import { db } from "./db";
import {
  MODULE_KEYS,
  type ActiveMembership,
  type ModuleKey,
} from "./permissions";
import { requestMembershipSnapshots } from "./request-snapshot";
import { getSchoolStorageUsage } from "./storage";

export type SchoolDashboardStats = {
  activeStudentCount: number;
  classCount: number;
  rphReadyOrDoneCount: number;
  rphDraftCount: number;
  unpaidBillsCount: number | null;
  inventoryAttentionCount: number | null;
  storageUsage: {
    usedBytes: number;
    quotaBytes: number;
    percentUsed: number;
    nearQuotaWarning: boolean;
  } | null;
};

const loadDashboardModel = cache(
  async (
    userId: string,
    schoolId: string,
    role: ActiveMembership["role"],
  ): Promise<
    | {
        kind: "superuser";
        schoolCount: number;
        principalCount: number;
        teacherCount: number;
      }
    | {
        kind: "school";
        schoolName: string;
        schoolLogoFileId: string | null;
        role: "PRINCIPAL" | "TEACHER";
        allowedModules: ModuleKey[];
      }
  > => {
    if (role === "SUPERUSER") {
      const schools = await db.school.findMany({
        where: {
          memberships: {
            some: { userId, role: "SUPERUSER" },
          },
        },
        select: {
          id: true,
          memberships: {
            where: { role: { in: ["PRINCIPAL", "TEACHER"] } },
            select: { userId: true, role: true },
          },
        },
      });

      const principalIds = new Set<string>();
      const teacherIds = new Set<string>();
      for (const school of schools) {
        for (const member of school.memberships) {
          if (member.role === "PRINCIPAL") principalIds.add(member.userId);
          if (member.role === "TEACHER") teacherIds.add(member.userId);
        }
      }

      return {
        kind: "superuser",
        schoolCount: schools.length,
        principalCount: principalIds.size,
        teacherCount: teacherIds.size,
      };
    }

    const scopedMembership = await db.schoolMembership.findFirst({
      where: {
        userId,
        schoolId,
        role,
      },
      select: {
        school: {
          select: {
            name: true,
            logoFile: { select: { id: true, archivedAt: true } },
          },
        },
        permissions: { select: { module: true, level: true } },
      },
    });

    if (!scopedMembership) {
      throw new Error("Active school membership was not found for dashboard.");
    }

    const allowedModules =
      role === "PRINCIPAL"
        ? [...MODULE_KEYS]
        : scopedMembership.permissions
            .filter(({ level }) => level === "VIEW" || level === "MANAGE")
            .map(({ module }) => module as ModuleKey);

    return {
      kind: "school",
      schoolName: scopedMembership.school.name,
      schoolLogoFileId:
        scopedMembership.school.logoFile && !scopedMembership.school.logoFile.archivedAt
          ? scopedMembership.school.logoFile.id
          : null,
      role,
      allowedModules,
    };
  },
);

export async function getDashboardModel(membership: ActiveMembership) {
  if (membership.role !== "SUPERUSER") {
    const snapshot = requestMembershipSnapshots.get(membership);
    if (snapshot) {
      const allowedModules =
        membership.role === "PRINCIPAL"
          ? [...MODULE_KEYS]
          : snapshot.permissions
              .filter(({ level }) => level === "VIEW" || level === "MANAGE")
              .map(({ module }) => module);

      return {
        kind: "school" as const,
        schoolName: snapshot.schoolName,
        schoolLogoFileId: snapshot.schoolLogoFileId,
        role: membership.role,
        allowedModules,
      };
    }
  }

  return loadDashboardModel(membership.userId, membership.schoolId, membership.role);
}

export async function getSchoolDashboardStats(
  membership: ActiveMembership,
  allowedModules: ModuleKey[],
): Promise<SchoolDashboardStats> {
  if (membership.role === "SUPERUSER") {
    return {
      activeStudentCount: 0,
      classCount: 0,
      rphReadyOrDoneCount: 0,
      rphDraftCount: 0,
      unpaidBillsCount: null,
      inventoryAttentionCount: null,
      storageUsage: null,
    };
  }

  const schoolId = membership.schoolId;
  const canSeeFinance =
    membership.role === "PRINCIPAL" || allowedModules.includes("FINANCE");
  const canSeeInventory =
    membership.role === "PRINCIPAL" || allowedModules.includes("INVENTORY");

  if (membership.role === "PRINCIPAL") {
    const [
      activeStudentCount,
      classCount,
      rphReadyOrDoneCount,
      rphDraftCount,
      unpaidBillsCount,
      inventoryAttentionCount,
      storageUsage,
    ] = await Promise.all([
      db.student.count({ where: { schoolId, status: "ACTIVE" } }),
      db.schoolClass.count({ where: { schoolId } }),
      db.rphPlan.count({
        where: { schoolId, trashedAt: null, status: { in: ["READY", "DONE"] } },
      }),
      db.rphPlan.count({
        where: { schoolId, trashedAt: null, status: "DRAFT" },
      }),
      canSeeFinance
        ? db.studentBill.count({
            where: { schoolId, status: { in: ["UNPAID", "PARTIAL"] } },
          })
        : Promise.resolve(null),
      canSeeInventory
        ? db.inventoryItem.count({
            where: { schoolId, condition: { in: ["NEEDS_MAINTENANCE", "DAMAGED"] } },
          })
        : Promise.resolve(null),
      getSchoolStorageUsage(schoolId),
    ]);

    return {
      activeStudentCount,
      classCount,
      rphReadyOrDoneCount,
      rphDraftCount,
      unpaidBillsCount,
      inventoryAttentionCount,
      storageUsage: {
        usedBytes: storageUsage.usedBytes,
        quotaBytes: storageUsage.quotaBytes,
        percentUsed: storageUsage.percentUsed,
        nearQuotaWarning: storageUsage.nearQuotaWarning,
      },
    };
  }

  const teacherMembership = await db.schoolMembership.findFirst({
    where: { userId: membership.userId, schoolId, role: "TEACHER" },
    select: {
      id: true,
      assignedClasses: { select: { classId: true } },
    },
  });
  const classIds = teacherMembership?.assignedClasses.map(({ classId }) => classId) ?? [];

  const [
    activeStudentCount,
    rphReadyOrDoneCount,
    rphDraftCount,
    unpaidBillsCount,
    inventoryAttentionCount,
  ] = await Promise.all([
    classIds.length > 0
      ? db.student.count({
          where: {
            schoolId,
            status: "ACTIVE",
            enrollments: {
              some: { schoolId, classId: { in: classIds }, active: true },
            },
          },
        })
      : Promise.resolve(0),
    teacherMembership
      ? db.rphPlan.count({
          where: {
            schoolId,
            trashedAt: null,
            creatorMembershipId: teacherMembership.id,
            status: { in: ["READY", "DONE"] },
          },
        })
      : Promise.resolve(0),
    teacherMembership
      ? db.rphPlan.count({
          where: {
            schoolId,
            trashedAt: null,
            creatorMembershipId: teacherMembership.id,
            status: "DRAFT",
          },
        })
      : Promise.resolve(0),
    canSeeFinance
      ? db.studentBill.count({
          where: { schoolId, status: { in: ["UNPAID", "PARTIAL"] } },
        })
      : Promise.resolve(null),
    canSeeInventory
      ? db.inventoryItem.count({
          where: { schoolId, condition: { in: ["NEEDS_MAINTENANCE", "DAMAGED"] } },
        })
      : Promise.resolve(null),
  ]);

  return {
    activeStudentCount,
    classCount: classIds.length,
    rphReadyOrDoneCount,
    rphDraftCount,
    unpaidBillsCount,
    inventoryAttentionCount,
    storageUsage: null,
  };
}
