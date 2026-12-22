import type {
  ActiveMembership,
  ModuleKey,
  PermissionLevel,
} from "./permissions";

export type ActiveMembershipSnapshot = {
  membershipId: string;
  schoolName: string;
  schoolLogoFileId: string | null;
  permissions: Array<{ module: ModuleKey; level: PermissionLevel }>;
  assignedClassIds: string[];
};

/**
 * Per-request metadata keyed by the memoized ActiveMembership reference
 * returned from fetchCachedActiveMembership(), avoiding extra DB round-trips
 * in guards and dashboard shell while remaining transparent to unit mocks.
 */
export const requestMembershipSnapshots = new WeakMap<
  ActiveMembership,
  ActiveMembershipSnapshot
>();
