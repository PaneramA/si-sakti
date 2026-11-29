import { db } from "./db";
import {
  MODULE_KEYS,
  type ActiveMembership,
  type ModuleKey,
} from "./permissions";

export async function getDashboardModel(membership: ActiveMembership): Promise<
  | {
      kind: "superuser";
      schoolCount: number;
      principalCount: number;
      teacherCount: number;
    }
  | {
      kind: "school";
      schoolName: string;
      role: "PRINCIPAL" | "TEACHER";
      allowedModules: ModuleKey[];
    }
> {
  if (membership.role === "SUPERUSER") {
    const schools = await db.school.findMany({
      where: {
        memberships: {
          some: { userId: membership.userId, role: "SUPERUSER" },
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
      userId: membership.userId,
      schoolId: membership.schoolId,
      role: membership.role,
    },
    select: {
      school: { select: { name: true } },
      permissions: { select: { module: true, level: true } },
    },
  });

  if (!scopedMembership) {
    throw new Error("Active school membership was not found for dashboard.");
  }

  const allowedModules =
    membership.role === "PRINCIPAL"
      ? [...MODULE_KEYS]
      : scopedMembership.permissions
          .filter(({ level }) => level === "VIEW" || level === "MANAGE")
          .map(({ module }) => module as ModuleKey);

  return {
    kind: "school",
    schoolName: scopedMembership.school.name,
    role: membership.role,
    allowedModules,
  };
}
