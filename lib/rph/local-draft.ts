import type { SaveRphPlanInput } from "../../app/(protected)/rph/plan-actions";
import type { RphActivityItem } from "./activities";

export const MAX_LOCAL_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type LocalDraftEditorValues = Omit<
  SaveRphPlanInput,
  | "opening"
  | "mainActivities"
  | "closing"
  | "openingItems"
  | "mainActivityItems"
  | "closingItems"
> & {
  opening: string;
  openingItems: RphActivityItem[];
  mainActivities: string;
  mainActivityItems: RphActivityItem[];
  closing: string;
  closingItems: RphActivityItem[];
};

export type LocalRphDraftSnapshot = {
  values: LocalDraftEditorValues;
  currentStage: number;
  savedId?: string;
  baseServerUpdatedAt?: string;
  stagedUploadFileIds?: string[];
  updatedAtMs: number;
  dirty: boolean;
};

export function buildLocalDraftKey(
  schoolId: string,
  actorMembershipId: string,
  savedId?: string | null,
): string {
  const normalizedPlanId = savedId?.trim() || "new";
  return `rph:draft:v1:${schoolId}:${actorMembershipId}:${normalizedPlanId}`;
}

export function readLocalRphDraft(
  schoolId: string,
  actorMembershipId: string,
  savedId?: string | null,
  nowMs = Date.now(),
): LocalRphDraftSnapshot | null {
  if (typeof window === "undefined") return null;
  const key = buildLocalDraftKey(schoolId, actorMembershipId, savedId);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalRphDraftSnapshot>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.values ||
      typeof parsed.updatedAtMs !== "number" ||
      !Number.isFinite(parsed.updatedAtMs)
    ) {
      window.localStorage.removeItem(key);
      return null;
    }
    if (nowMs - parsed.updatedAtMs > MAX_LOCAL_DRAFT_AGE_MS) {
      window.localStorage.removeItem(key);
      return null;
    }
    const stagedUploadFileIds = Array.isArray(parsed.stagedUploadFileIds)
      ? Array.from(
          new Set(
            parsed.stagedUploadFileIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        )
      : undefined;
    return {
      values: parsed.values,
      currentStage:
        typeof parsed.currentStage === "number" && Number.isInteger(parsed.currentStage)
          ? parsed.currentStage
          : 0,
      savedId: typeof parsed.savedId === "string" ? parsed.savedId : undefined,
      baseServerUpdatedAt:
        typeof parsed.baseServerUpdatedAt === "string"
          ? parsed.baseServerUpdatedAt
          : undefined,
      ...(stagedUploadFileIds && stagedUploadFileIds.length > 0
        ? { stagedUploadFileIds }
        : {}),
      updatedAtMs: parsed.updatedAtMs,
      dirty: Boolean(parsed.dirty),
    };
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors in restricted browser contexts
    }
    return null;
  }
}

export function writeLocalRphDraft(
  schoolId: string,
  actorMembershipId: string,
  snapshot: LocalRphDraftSnapshot,
  savedId?: string | null,
): void {
  if (typeof window === "undefined") return;
  const key = buildLocalDraftKey(schoolId, actorMembershipId, savedId);
  try {
    window.localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Ignore quota/private-mode storage write failures gracefully
  }
}

export function clearLocalRphDraft(
  schoolId: string,
  actorMembershipId: string,
  savedId?: string | null,
): void {
  if (typeof window === "undefined") return;
  const key = buildLocalDraftKey(schoolId, actorMembershipId, savedId);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

export function hasPendingNewLocalDraft(
  schoolId: string,
  actorMembershipId: string,
  nowMs = Date.now(),
): boolean {
  const snapshot = readLocalRphDraft(schoolId, actorMembershipId, "new", nowMs);
  return Boolean(snapshot?.dirty);
}
