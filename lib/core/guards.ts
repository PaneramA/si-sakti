import type { Prisma } from "@prisma/client";
import { cache } from "react";

import { db } from "./db";
import {
  type ActiveMembership,
  type ModuleKey,
  type PermissionLevel,
  canAccess,
} from "./permissions";
import { requestMembershipSnapshots } from "./request-snapshot";
import { requireActiveMembership } from "./school-context";

export type ModuleContext = {
  membership: ActiveMembership;
  membershipId: string;
  level: "VIEW" | "MANAGE";
  canManage: boolean;
  assignedClassIds: string[];
};

async function loadModuleContext(
  module: ModuleKey,
  client: Prisma.TransactionClient,
  includeAssignedClasses: boolean,
): Promise<
  | { denied: true }
  | {
      denied: false;
      context: ModuleContext;
    }
> {
  const membership = await requireActiveMembership(client);
  if (client === db) {
    const snapshot = requestMembershipSnapshots.get(membership);
    if (snapshot) {
      if (membership.role === "SUPERUSER") {
        return { denied: true };
      }
      if (membership.role === "PRINCIPAL") {
        return {
          denied: false,
          context: {
            membership,
            membershipId: snapshot.membershipId,
            level: "MANAGE",
            canManage: true,
            assignedClassIds: [],
          },
        };
      }
      const level: PermissionLevel =
        snapshot.permissions.find((entry) => entry.module === module)?.level ??
        "NONE";
      if (level !== "VIEW" && level !== "MANAGE") {
        return { denied: true };
      }
      return {
        denied: false,
        context: {
          membership,
          membershipId: snapshot.membershipId,
          level,
          canManage: canAccess(level, "MANAGE"),
          assignedClassIds: includeAssignedClasses
            ? snapshot.assignedClassIds
            : [],
        },
      };
    }
  }

  const persistedMembership = await client.schoolMembership.findFirst({
    where: {
      userId: membership.userId,
      schoolId: membership.schoolId,
    },
    select: {
      id: true,
      permissions: {
        where: { module },
        select: { level: true },
        take: 1,
      },
      ...(includeAssignedClasses
        ? {
            assignedClasses: {
              select: { classId: true },
            },
          }
        : {}),
    },
  });

  if (!persistedMembership || membership.role === "SUPERUSER") {
    return { denied: true };
  }

  if (membership.role === "PRINCIPAL") {
    return {
      denied: false,
      context: {
        membership,
        membershipId: persistedMembership.id,
        level: "MANAGE",
        canManage: true,
        assignedClassIds: [],
      },
    };
  }

  const level: PermissionLevel =
    persistedMembership.permissions[0]?.level ?? "NONE";
  if (level !== "VIEW" && level !== "MANAGE") {
    return { denied: true };
  }

  const assignedClasses =
    "assignedClasses" in persistedMembership &&
    Array.isArray(persistedMembership.assignedClasses)
      ? persistedMembership.assignedClasses
      : [];

  return {
    denied: false,
    context: {
      membership,
      membershipId: persistedMembership.id,
      level,
      canManage: canAccess(level, "MANAGE"),
      assignedClassIds: assignedClasses.map(({ classId }) => classId),
    },
  };
}

const loadCachedDefaultModuleContext = cache(
  (module: ModuleKey, includeAssignedClasses: boolean) =>
    loadModuleContext(module, db, includeAssignedClasses),
);

const DEFAULT_DENIED_MESSAGES: Record<ModuleKey, string> = {
  DASHBOARD: "Pengguna tidak memiliki akses ke Dashboard di sekolah aktif.",
  STUDENTS: "Pengguna tidak memiliki akses ke modul Data murid di sekolah aktif.",
  RPH: "Pengguna tidak memiliki akses ke modul RPH di sekolah aktif.",
  FINANCE: "Pengguna tidak memiliki akses ke modul Keuangan di sekolah aktif.",
  INVENTORY: "Pengguna tidak memiliki akses ke modul Inventaris di sekolah aktif.",
  USERS: "Pengguna tidak memiliki akses ke modul Pengguna di sekolah aktif.",
};

export async function resolveModuleContext<TError extends Error>(
  module: ModuleKey,
  client: Prisma.TransactionClient,
  createDeniedError: (message: string) => TError,
  options?: { includeAssignedClasses?: boolean },
): Promise<ModuleContext> {
  const includeAssignedClasses = options?.includeAssignedClasses ?? false;
  const result =
    client === db
      ? await loadCachedDefaultModuleContext(module, includeAssignedClasses)
      : await loadModuleContext(module, client, includeAssignedClasses);

  if (result.denied) {
    throw createDeniedError(DEFAULT_DENIED_MESSAGES[module]);
  }

  return result.context;
}
