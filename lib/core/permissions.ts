import { db } from "./db";

export const MODULE_KEYS = [
  "DASHBOARD",
  "STUDENTS",
  "RPH",
  "FINANCE",
  "INVENTORY",
  "USERS",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export type PermissionLevel = "NONE" | "VIEW" | "MANAGE";

export const TEACHER_DEFAULT_PERMISSIONS: Readonly<
  Record<ModuleKey, PermissionLevel>
> = {
  DASHBOARD: "VIEW",
  STUDENTS: "VIEW",
  RPH: "MANAGE",
  FINANCE: "NONE",
  INVENTORY: "VIEW",
  USERS: "NONE",
};

export type ActiveMembership = {
  userId: string;
  schoolId: string;
  role: "SUPERUSER" | "PRINCIPAL" | "TEACHER";
};

type MembershipContext = Pick<ActiveMembership, "userId" | "schoolId">;

export class SchoolAuthorizationError extends Error {
  readonly code = "MEMBERSHIP_CONTEXT_MISMATCH";

  constructor() {
    super("Membership does not belong to the active user and school.");
    this.name = "SchoolAuthorizationError";
  }
}

export function canAccess(
  level: PermissionLevel,
  required: "VIEW" | "MANAGE",
): boolean {
  if (required === "MANAGE") {
    return level === "MANAGE";
  }

  return level === "VIEW" || level === "MANAGE";
}

export async function listSchoolMembers(
  schoolId: string,
): Promise<Array<{ schoolId: string; userId: string }>> {
  return db.schoolMembership.findMany({
    where: { schoolId },
    select: { schoolId: true, userId: true },
    orderBy: { userId: "asc" },
  });
}

export async function permissionFor(
  context: MembershipContext,
  membershipId: string,
  module: ModuleKey,
): Promise<PermissionLevel> {
  const membership = await db.schoolMembership.findFirst({
    where: {
      id: membershipId,
      userId: context.userId,
      schoolId: context.schoolId,
    },
    select: {
      permissions: {
        where: { module },
        select: { level: true },
        take: 1,
      },
    },
  });

  if (!membership) {
    throw new SchoolAuthorizationError();
  }

  return membership.permissions[0]?.level ?? "NONE";
}
