import type { Prisma } from "@prisma/client";
import { cache } from "react";

import { requireSession } from "./auth";
import { db } from "./db";
import {
  type ActiveMembership,
  type ModuleKey,
  canAccess,
  permissionFor,
} from "./permissions";

export class MembershipRequiredError extends Error {
  constructor() {
    super("Pengguna tidak memiliki keanggotaan sekolah aktif.");
    this.name = "MembershipRequiredError";
  }
}

export class ModulePermissionRequiredError extends Error {
  constructor(module: ModuleKey, level: "VIEW" | "MANAGE") {
    super(`Izin ${level} untuk modul ${module} diperlukan.`);
    this.name = "ModulePermissionRequiredError";
  }
}

export class SuperuserRequiredError extends Error {
  constructor() {
    super("Hanya Superuser yang dapat mengelola sekolah dan kepala sekolah.");
    this.name = "SuperuserRequiredError";
  }
}

async function fetchActiveMembership(
  client: Prisma.TransactionClient,
): Promise<ActiveMembership> {
  const session = await requireSession();
  const userContext = await client.user.findUnique({
    where: { id: session.user.id },
    select: { activeSchoolId: true },
  });

  if (!userContext?.activeSchoolId) {
    throw new MembershipRequiredError();
  }

  const membership = await client.schoolMembership.findFirst({
    where: {
      userId: session.user.id,
      schoolId: userContext.activeSchoolId,
    },
    select: { userId: true, schoolId: true, role: true },
  });

  if (!membership) {
    throw new MembershipRequiredError();
  }

  return membership;
}

const fetchCachedActiveMembership = cache(() => fetchActiveMembership(db));

export async function requireActiveMembership(
  client: Prisma.TransactionClient = db,
): Promise<ActiveMembership> {
  return client === db
    ? fetchCachedActiveMembership()
    : fetchActiveMembership(client);
}

export async function requireSuperuser(client: Prisma.TransactionClient = db): Promise<ActiveMembership> {
  const membership = await requireActiveMembership(client);
  if (membership.role !== "SUPERUSER") throw new SuperuserRequiredError();
  return membership;
}

export async function requireModulePermission(
  module: ModuleKey,
  level: "VIEW" | "MANAGE",
): Promise<ActiveMembership> {
  const membership = await requireActiveMembership();
  const scopedMembership = await db.schoolMembership.findFirst({
    where: {
      userId: membership.userId,
      schoolId: membership.schoolId,
    },
    select: { id: true },
  });

  if (!scopedMembership) {
    throw new MembershipRequiredError();
  }

  const permission = await permissionFor(
    membership,
    scopedMembership.id,
    module,
  );

  if (!canAccess(permission, level)) {
    throw new ModulePermissionRequiredError(module, level);
  }

  return membership;
}
