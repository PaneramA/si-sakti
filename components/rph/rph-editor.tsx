"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import type { SaveRphPlanInput } from "../../app/(protected)/rph/plan-actions";
import {
  duplicatePlan,
  saveAutoDraftPlan,
  savePlan,
  trashPlan,
} from "../../app/(protected)/rph/workflow-actions";
import { optimizeImageFileIfNeeded } from "../../lib/core/image-optimize";
import {
  clearLocalRphDraft,
  readLocalRphDraft,
  writeLocalRphDraft,
  type LocalDraftEditorValues,
} from "../../lib/rph/local-draft";
import { statusLabels, type PlanStatus } from "./rph-status";
import {
  formatActivityItemsToText,
  resolveActivityItems,
  type RphActivityItem,
} from "../../lib/rph/activities";
import {
  OBJECTIVE_ELEMENT_META,
  OBJECTIVE_ELEMENT_ORDER,
  type ObjectiveElementKey,
  type ObjectiveOption,
} from "../../lib/rph/objectives";
import { assessmentTechniques as techniques, normalizeAssessmentTechniques, parseAssessmentTechniques } from "../../lib/rph/techniques";
import { PlusIcon } from "../ui/icons";
import { fieldClass, secondaryButtonClass as buttonClass } from "../ui/styles";
import { RphActivityRows } from "./rph-activity-rows";
import { RphObjectiveModal } from "./rph-objective-modal";

export type EditorPlan = Omit<
  SaveRphPlanInput,
  | "status"
  | "opening"
  | "mainActivities"
  | "closing"
  | "openingItems"
  | "mainActivityItems"
  | "closingItems"
> & {
  id: string;
  status: PlanStatus;
  opening: string;
  openingItems?: RphActivityItem[];
  mainActivities: string;
  mainActivityItems?: RphActivityItem[];
  closing: string;
  closingItems?: RphActivityItem[];
};
type Template = Pick<
  SaveRphPlanInput,
  | "planLabel"
  | "theme"
  | "subtheme"
  | "materials"
  | "assessmentFocus"
  | "assessmentTechniques"
> & {
  id: string;
  name: string;
  opening: string;
  openingItems?: RphActivityItem[];
  mainActivities: string;
  mainActivityItems?: RphActivityItem[];
  closing: string;
  closingItems?: RphActivityItem[];
};
type EditorValues = Omit<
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
export type RphEditorProps = {
  today: string;
  groups: Array<{ id: string; name: string }>;
  objectives: ObjectiveOption[];
  templates: Template[];
  plan?: EditorPlan;
  defaultLearningGroupId?: string;
  schoolId?: string;
  actorMembershipId?: string;
  serverUpdatedAt?: string;
};
const stageLabels = ["Identitas", "Tujuan", "Kegiatan", "Asesmen", "Tinjau & simpan"] as const;
const LOCAL_WRITE_THROTTLE_MS = 250;
const SERVER_AUTOSAVE_DEBOUNCE_MS = 1800;

export function RphEditor({
  today,
  groups,
  objectives,
  templates,
  plan,
  defaultLearningGroupId,
  schoolId,
  actorMembershipId,
  serverUpdatedAt,
}: RphEditorProps) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const startedOnNewPageRef = useRef(!plan?.id);
  const [savedId, setSavedId] = useState(plan?.id);
  const savedIdRef = useRef(savedId);
  savedIdRef.current = savedId;
  const draftCreationPromiseRef = useRef<Promise<string> | null>(null);
  const autoSaveInFlightRef = useRef<Promise<void> | null>(null);
  const stagedUploadFileIdsRef = useRef<Set<string>>(new Set());
  const dirtyRef = useRef(false);
  const editVersionRef = useRef(0);
  const syncedEditVersionRef = useRef(0);
  const localWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverUpdatedAtRef = useRef(serverUpdatedAt);
  const [recoveredLocalDraft, setRecoveredLocalDraft] = useState(false);
  const [syncState, setSyncState] = useState<"idle" | "saving" | "saved" | "offline" | "error">("idle");
  const [status, setStatus] = useState<PlanStatus>(plan?.status ?? "DRAFT");
  const statusRef = useRef(status);
  statusRef.current = status;
  const [confirmation, setConfirmation] = useState(false);
  const [duplicateDate, setDuplicateDate] = useState(today);
  const [duplicateSession, setDuplicateSession] = useState(plan?.session ?? "Pagi");
  const [feedback, setFeedback] = useState({ message: "", failed: false });
  const [currentStage, setCurrentStage] = useState(0);
  const currentStageRef = useRef(currentStage);
  currentStageRef.current = currentStage;
  const [activeActivityTab, setActiveActivityTab] = useState<
    "opening" | "main" | "closing" | "materials"
  >("opening");
  const [addedObjectives, setAddedObjectives] = useState<ObjectiveOption[]>([]);
  const [objectiveModalOpen, setObjectiveModalOpen] = useState(false);
  const [objectiveSearch, setObjectiveSearch] = useState("");
  const [objectiveElementFilter, setObjectiveElementFilter] = useState<"ALL" | ObjectiveElementKey>("ALL");

  const baselineValues = useMemo<EditorValues>(
    () => ({
      learningGroupId: plan?.learningGroupId ?? defaultLearningGroupId ?? groups[0]?.id ?? "",
      date: plan?.date ?? today,
      session: plan?.session ?? "Pagi",
      planLabel: plan?.planLabel ?? "RPH",
      templateId: plan?.templateId ?? null,
      theme: plan?.theme ?? "",
      subtheme: plan?.subtheme ?? "",
      durationMinutes: plan?.durationMinutes ?? 90,
      opening: plan?.opening ?? "",
      openingItems: resolveActivityItems(plan?.openingItems, plan?.opening),
      mainActivities: plan?.mainActivities ?? "",
      mainActivityItems: resolveActivityItems(plan?.mainActivityItems, plan?.mainActivities),
      closing: plan?.closing ?? "",
      closingItems: resolveActivityItems(plan?.closingItems, plan?.closing),
      materials: plan?.materials ?? "",
      assessmentFocus: plan?.assessmentFocus ?? "",
      assessmentTechniques: normalizeAssessmentTechniques(plan?.assessmentTechniques ?? ""),
      objectiveIds: plan?.objectiveIds ?? [],
      status: "DRAFT",
      reflectionSuccess: plan?.reflectionSuccess ?? "",
      reflectionResponse: plan?.reflectionResponse ?? "",
      reflectionFollowUp: plan?.reflectionFollowUp ?? "",
    }),
    [defaultLearningGroupId, groups, plan, today],
  );
  const [values, setValues] = useState<EditorValues>(baselineValues);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const baselineValuesRef = useRef(baselineValues);

  function hasValidAutoDraftIdentity(candidate: EditorValues): boolean {
    return Boolean(
      candidate.learningGroupId &&
        candidate.date &&
        candidate.session?.trim() &&
        candidate.durationMinutes >= 1,
    );
  }

  const clearPendingSyncTimers = useCallback(() => {
    if (localWriteTimerRef.current) {
      clearTimeout(localWriteTimerRef.current);
      localWriteTimerRef.current = null;
    }
    if (serverSaveTimerRef.current) {
      clearTimeout(serverSaveTimerRef.current);
      serverSaveTimerRef.current = null;
    }
  }, []);

  function clearAllScopedLocalDrafts(extraPlanId?: string) {
    if (!schoolId || !actorMembershipId) return;
    clearLocalRphDraft(schoolId, actorMembershipId, "new");
    if (plan?.id) clearLocalRphDraft(schoolId, actorMembershipId, plan.id);
    if (savedIdRef.current) clearLocalRphDraft(schoolId, actorMembershipId, savedIdRef.current);
    if (extraPlanId) clearLocalRphDraft(schoolId, actorMembershipId, extraPlanId);
  }

  function writeLocalSnapshotImmediate(
    nextValues: EditorValues = valuesRef.current,
    nextStage: number = currentStageRef.current,
  ) {
    if (!schoolId || !actorMembershipId || !dirtyRef.current) return;
    const stagedUploadFileIds =
      stagedUploadFileIdsRef.current.size > 0
        ? Array.from(stagedUploadFileIdsRef.current)
        : undefined;
    writeLocalRphDraft(
      schoolId,
      actorMembershipId,
      {
        values: nextValues as LocalDraftEditorValues,
        currentStage: nextStage,
        savedId: savedIdRef.current,
        baseServerUpdatedAt: serverUpdatedAtRef.current,
        ...(stagedUploadFileIds ? { stagedUploadFileIds } : {}),
        updatedAtMs: Date.now(),
        dirty: true,
      },
      savedIdRef.current ?? "new",
    );
  }

  const writeLocalSnapshotRef = useRef(writeLocalSnapshotImmediate);

  async function ensureSavedDraftId(): Promise<string> {
    if (savedIdRef.current) return savedIdRef.current;
    if (draftCreationPromiseRef.current) return draftCreationPromiseRef.current;

    const createPromise = (async () => {
      const currentValues = valuesRef.current;
      if (!hasValidAutoDraftIdentity(currentValues)) {
        throw new Error(
          "Lengkapi kelompok, tanggal, sesi, dan durasi terlebih dahulu sebelum menyimpan draf.",
        );
      }

      const attemptVersion = editVersionRef.current;
      const result = await saveAutoDraftPlan({
        ...currentValues,
        id: undefined,
        status: "DRAFT",
      });
      if (!result.ok) {
        throw new Error(result.message);
      }
      const createdId = result.value.id;
      syncedEditVersionRef.current = Math.max(
        syncedEditVersionRef.current,
        attemptVersion,
      );
      savedIdRef.current = createdId;
      setSavedId(createdId);
      setStatus(result.value.status);
      if (schoolId && actorMembershipId) {
        clearLocalRphDraft(schoolId, actorMembershipId, "new");
        if (editVersionRef.current > attemptVersion) {
          writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
        }
      }
      if (typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `/rph/${encodeURIComponent(createdId)}`,
        );
      }
      return createdId;
    })();

    draftCreationPromiseRef.current = createPromise;
    try {
      return await createPromise;
    } finally {
      if (draftCreationPromiseRef.current === createPromise) {
        draftCreationPromiseRef.current = null;
      }
    }
  }

  async function flushAutoDraftToServer(): Promise<void> {
    if (autoSaveInFlightRef.current) {
      return autoSaveInFlightRef.current;
    }
    if (serverSaveTimerRef.current) {
      clearTimeout(serverSaveTimerRef.current);
      serverSaveTimerRef.current = null;
    }
    if (!dirtyRef.current || statusRef.current !== "DRAFT" || busy.current) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      writeLocalSnapshotImmediate();
      setSyncState("offline");
      return;
    }
    const candidate = valuesRef.current;
    if (!hasValidAutoDraftIdentity(candidate)) return;

    const runFlush = (async () => {
      setSyncState("saving");
      try {
        let syncTargetId = savedIdRef.current;
        if (!syncTargetId) {
          syncTargetId = await ensureSavedDraftId();
          if (editVersionRef.current > syncedEditVersionRef.current) {
            const followUpVersion = editVersionRef.current;
            const syncRes = await saveAutoDraftPlan({
              ...valuesRef.current,
              id: syncTargetId,
              status: "DRAFT",
            });
            if (!syncRes.ok) {
              writeLocalSnapshotImmediate();
              setSyncState("error");
              return;
            }
            syncedEditVersionRef.current = followUpVersion;
          }
        } else {
          const attemptVersion = editVersionRef.current;
          const result = await saveAutoDraftPlan({
            ...valuesRef.current,
            id: syncTargetId,
            status: "DRAFT",
          });
          if (!result.ok) {
            writeLocalSnapshotImmediate();
            setSyncState("error");
            return;
          }
          syncedEditVersionRef.current = attemptVersion;
        }

        if (editVersionRef.current === syncedEditVersionRef.current) {
          dirtyRef.current = false;
          clearAllScopedLocalDrafts(syncTargetId);
          setRecoveredLocalDraft(false);
          setSyncState("saved");
        } else {
          writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
          if (
            statusRef.current === "DRAFT" &&
            hasValidAutoDraftIdentity(valuesRef.current)
          ) {
            if (typeof navigator !== "undefined" && !navigator.onLine) {
              setSyncState("offline");
            } else {
              if (serverSaveTimerRef.current) {
                clearTimeout(serverSaveTimerRef.current);
              }
              serverSaveTimerRef.current = setTimeout(() => {
                void flushAutoDraftRef.current();
              }, SERVER_AUTOSAVE_DEBOUNCE_MS);
            }
          }
        }
      } catch {
        writeLocalSnapshotImmediate();
        setSyncState(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
        );
      }
    })();

    autoSaveInFlightRef.current = runFlush;
    try {
      await runFlush;
    } finally {
      if (autoSaveInFlightRef.current === runFlush) {
        autoSaveInFlightRef.current = null;
      }
    }
  }

  const flushAutoDraftRef = useRef(flushAutoDraftToServer);

  function scheduleSync(nextValues: EditorValues) {
    if (schoolId && actorMembershipId) {
      if (localWriteTimerRef.current) clearTimeout(localWriteTimerRef.current);
      localWriteTimerRef.current = setTimeout(() => {
        localWriteTimerRef.current = null;
        writeLocalSnapshotImmediate();
      }, LOCAL_WRITE_THROTTLE_MS);
    }

    if (serverSaveTimerRef.current) {
      clearTimeout(serverSaveTimerRef.current);
      serverSaveTimerRef.current = null;
    }

    if (statusRef.current !== "DRAFT" || !hasValidAutoDraftIdentity(nextValues)) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncState("offline");
      return;
    }

    serverSaveTimerRef.current = setTimeout(() => {
      void flushAutoDraftRef.current();
    }, SERVER_AUTOSAVE_DEBOUNCE_MS);
  }

  function updateEditorValues(
    updater: EditorValues | ((current: EditorValues) => EditorValues),
  ) {
    const nextValues =
      typeof updater === "function" ? updater(valuesRef.current) : updater;
    valuesRef.current = nextValues;
    setValues(nextValues);
    dirtyRef.current = true;
    editVersionRef.current += 1;
    scheduleSync(nextValues);
  }

  function navigateStage(nextStageOrUpdater: number | ((stage: number) => number)) {
    const nextStage =
      typeof nextStageOrUpdater === "function"
        ? nextStageOrUpdater(currentStageRef.current)
        : nextStageOrUpdater;
    currentStageRef.current = nextStage;
    setCurrentStage(nextStage);
    if (dirtyRef.current) {
      writeLocalSnapshotImmediate(valuesRef.current, nextStage);
    }
  }

  function handleResetLocalDraft() {
    clearPendingSyncTimers();
    clearAllScopedLocalDrafts();
    const targetPlanId = savedIdRef.current;
    if (targetPlanId && stagedUploadFileIdsRef.current.size > 0) {
      const stagedIds = Array.from(stagedUploadFileIdsRef.current);
      stagedUploadFileIdsRef.current.clear();
      for (const fileId of stagedIds) {
        void fetch(
          `/api/files/${encodeURIComponent(fileId)}?planId=${encodeURIComponent(targetPlanId)}`,
          { method: "DELETE" },
        ).catch(() => undefined);
      }
    }
    valuesRef.current = baselineValuesRef.current;
    setValues(baselineValuesRef.current);
    currentStageRef.current = 0;
    setCurrentStage(0);
    dirtyRef.current = false;
    editVersionRef.current = 0;
    syncedEditVersionRef.current = 0;
    setRecoveredLocalDraft(false);
    setSyncState(
      typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "idle",
    );
  }

  useEffect(() => {
    serverUpdatedAtRef.current = serverUpdatedAt;
    baselineValuesRef.current = baselineValues;
    flushAutoDraftRef.current = flushAutoDraftToServer;
    writeLocalSnapshotRef.current = writeLocalSnapshotImmediate;
  });

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncState("offline");
    }

    if (!schoolId || !actorMembershipId) return;

    const snapshot = readLocalRphDraft(
      schoolId,
      actorMembershipId,
      plan?.id ?? "new",
    );
    if (!snapshot?.dirty) return;

    const serverMs = serverUpdatedAtRef.current
      ? Date.parse(serverUpdatedAtRef.current)
      : 0;
    const shouldRestore = !plan?.id || !serverMs || snapshot.updatedAtMs > serverMs;
    if (!shouldRestore) return;

    const restored: EditorValues = {
      ...baselineValuesRef.current,
      ...snapshot.values,
      openingItems: resolveActivityItems(
        snapshot.values.openingItems,
        snapshot.values.opening,
      ),
      mainActivityItems: resolveActivityItems(
        snapshot.values.mainActivityItems,
        snapshot.values.mainActivities,
      ),
      closingItems: resolveActivityItems(
        snapshot.values.closingItems,
        snapshot.values.closing,
      ),
    };
    const restoredStage = Math.min(
      stageLabels.length - 1,
      Math.max(0, snapshot.currentStage),
    );
    valuesRef.current = restored;
    setValues(restored);
    currentStageRef.current = restoredStage;
    setCurrentStage(restoredStage);
    if (snapshot.savedId && !savedIdRef.current) {
      savedIdRef.current = snapshot.savedId;
      setSavedId(snapshot.savedId);
    }
    if (snapshot.stagedUploadFileIds?.length) {
      stagedUploadFileIdsRef.current = new Set(snapshot.stagedUploadFileIds);
    }
    dirtyRef.current = true;
    editVersionRef.current += 1;
    setRecoveredLocalDraft(true);
  }, [schoolId, actorMembershipId, plan?.id]);

  useEffect(() => {
    function handleOffline() {
      if (serverSaveTimerRef.current) {
        clearTimeout(serverSaveTimerRef.current);
        serverSaveTimerRef.current = null;
      }
      writeLocalSnapshotRef.current();
      setSyncState("offline");
    }

    function handleOnline() {
      setSyncState((current) => (current === "offline" ? "idle" : current));
      if (dirtyRef.current) {
        void flushAutoDraftRef.current();
      }
    }

    function handlePageHideOrBlur() {
      if (!dirtyRef.current) return;
      writeLocalSnapshotRef.current();
      if (
        statusRef.current === "DRAFT" &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        void flushAutoDraftRef.current();
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        handlePageHideOrBlur();
      }
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pagehide", handlePageHideOrBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (dirtyRef.current) {
        writeLocalSnapshotRef.current();
      }
      clearPendingSyncTimers();
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pagehide", handlePageHideOrBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [clearPendingSyncTimers]);

  async function handleUploadRowImage(
    rowIndex: number,
    rawFile: File,
  ): Promise<{ fileId: string }> {
    const planId = await ensureSavedDraftId();
    const prepared = await optimizeImageFileIfNeeded(rawFile);
    const body = new FormData();
    body.set("scope", "RPH_ATTACHMENT");
    body.set("planId", planId);
    body.set("inlineActivity", "1");
    body.set("file", prepared);

    const response = await fetch("/api/files", { method: "POST", body });
    const payload = (await response.json()) as {
      file?: { id: string };
      error?: string;
    };
    if (!response.ok || !payload.file?.id) {
      throw new Error(payload.error ?? "Foto gagal diunggah.");
    }

    const uploadedFileId = payload.file.id;
    clearPendingSyncTimers();
    const baseItems =
      valuesRef.current.mainActivityItems.length > 0
        ? valuesRef.current.mainActivityItems
        : [{ time: "", activity: "" }];
    const previousFileId = baseItems[rowIndex]?.imageFileId;
    const nextItems = baseItems.map((row, index) =>
      index === rowIndex ? { ...row, imageFileId: uploadedFileId } : row,
    );
    const nextValues: EditorValues = {
      ...valuesRef.current,
      mainActivityItems: nextItems,
      mainActivities: formatActivityItemsToText(nextItems),
    };
    valuesRef.current = nextValues;
    setValues(nextValues);
    editVersionRef.current += 1;
    const uploadVersion = editVersionRef.current;

    if (statusRef.current === "DRAFT") {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        dirtyRef.current = true;
        writeLocalSnapshotImmediate(nextValues, currentStageRef.current);
        setSyncState("offline");
        return { fileId: uploadedFileId };
      }
      if (autoSaveInFlightRef.current) {
        try {
          await autoSaveInFlightRef.current;
        } catch {
          // Proceed with syncing latest upload state
        }
      }
      setSyncState("saving");
      try {
        const syncRes = await saveAutoDraftPlan({
          ...nextValues,
          id: planId,
          status: "DRAFT",
        });
        if (!syncRes.ok) {
          dirtyRef.current = true;
          writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
          setSyncState("error");
        } else {
          syncedEditVersionRef.current = Math.max(
            syncedEditVersionRef.current,
            uploadVersion,
          );
          if (editVersionRef.current === uploadVersion) {
            dirtyRef.current = false;
            clearAllScopedLocalDrafts(planId);
            setRecoveredLocalDraft(false);
            setSyncState("saved");
          } else {
            dirtyRef.current = true;
            writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
          }
        }
      } catch {
        dirtyRef.current = true;
        writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
        setSyncState(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
        );
      }
    } else {
      stagedUploadFileIdsRef.current.add(uploadedFileId);
      dirtyRef.current = true;
      if (previousFileId && stagedUploadFileIdsRef.current.has(previousFileId)) {
        stagedUploadFileIdsRef.current.delete(previousFileId);
        void fetch(
          `/api/files/${encodeURIComponent(previousFileId)}?planId=${encodeURIComponent(planId)}`,
          { method: "DELETE" },
        ).catch(() => undefined);
      }
      writeLocalSnapshotImmediate(nextValues, currentStageRef.current);
    }

    return { fileId: uploadedFileId };
  }

  async function handleRemoveRowImage(
    rowIndex: number,
    fileId: string,
    mode: "photo-only" | "delete-row" = "photo-only",
  ) {
    clearPendingSyncTimers();
    const planId = savedIdRef.current;
    const currentItems = valuesRef.current.mainActivityItems;
    const nextItems =
      mode === "delete-row"
        ? currentItems.length <= 1
          ? []
          : currentItems.filter((_, index) => index !== rowIndex)
        : currentItems.map((row, index) =>
            index === rowIndex ? { time: row.time, activity: row.activity } : row,
          );
    const nextValues: EditorValues = {
      ...valuesRef.current,
      mainActivityItems: nextItems,
      mainActivities: formatActivityItemsToText(nextItems),
    };
    valuesRef.current = nextValues;
    setValues(nextValues);
    editVersionRef.current += 1;
    const removeVersion = editVersionRef.current;

    if (!planId) {
      dirtyRef.current = true;
      writeLocalSnapshotImmediate(nextValues, currentStageRef.current);
      return;
    }

    if (statusRef.current === "DRAFT") {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        dirtyRef.current = true;
        writeLocalSnapshotImmediate(nextValues, currentStageRef.current);
        setSyncState("offline");
        return;
      }
      if (autoSaveInFlightRef.current) {
        try {
          await autoSaveInFlightRef.current;
        } catch {
          // Proceed with syncing latest removal state
        }
      }
      setSyncState("saving");
      try {
        const syncRes = await saveAutoDraftPlan({
          ...nextValues,
          id: planId,
          status: "DRAFT",
        });
        if (!syncRes.ok) {
          dirtyRef.current = true;
          writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
          setSyncState("error");
          return;
        }
        syncedEditVersionRef.current = Math.max(
          syncedEditVersionRef.current,
          removeVersion,
        );
        if (editVersionRef.current === removeVersion) {
          dirtyRef.current = false;
          clearAllScopedLocalDrafts(planId);
          setRecoveredLocalDraft(false);
          setSyncState("saved");
        } else {
          dirtyRef.current = true;
          writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
        }
      } catch {
        dirtyRef.current = true;
        writeLocalSnapshotImmediate(valuesRef.current, currentStageRef.current);
        setSyncState(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
        );
      }
      return;
    }

    dirtyRef.current = true;
    if (stagedUploadFileIdsRef.current.has(fileId)) {
      stagedUploadFileIdsRef.current.delete(fileId);
      void fetch(
        `/api/files/${encodeURIComponent(fileId)}?planId=${encodeURIComponent(planId)}`,
        { method: "DELETE" },
      ).catch(() => undefined);
    }
    writeLocalSnapshotImmediate(nextValues, currentStageRef.current);
  }

  function run(operation: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try { await operation(); }
      catch { setFeedback({ message: "Tidak dapat menghubungi server. Coba simpan kembali.", failed: true }); }
      finally { busy.current = false; }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requested = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const nextStatus = requested === "READY" || requested === "DONE" ? requested : "DRAFT";
    clearPendingSyncTimers();
    run(async () => {
      if (draftCreationPromiseRef.current) {
        try {
          await draftCreationPromiseRef.current;
        } catch {
          // Manual submit will persist directly if background creation failed
        }
      }
      if (autoSaveInFlightRef.current) {
        try {
          await autoSaveInFlightRef.current;
        } catch {
          // Manual submit sends the latest state regardless of prior background error
        }
      }
      const result = await savePlan({ ...valuesRef.current, id: savedIdRef.current, status: nextStatus });
      if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; }
      stagedUploadFileIdsRef.current.clear();
      dirtyRef.current = false;
      syncedEditVersionRef.current = editVersionRef.current;
      clearAllScopedLocalDrafts(result.value.id);
      setRecoveredLocalDraft(false);
      setSyncState("saved");
      const shouldNavigateToDetail = startedOnNewPageRef.current;
      startedOnNewPageRef.current = false;
      savedIdRef.current = result.value.id;
      setSavedId(result.value.id);
      setStatus(result.value.status);
      setFeedback({ message: "RPH berhasil disimpan.", failed: false });
      if (shouldNavigateToDetail) router.replace(`/rph/${encodeURIComponent(result.value.id)}`);
      router.refresh();
    });
  }

  function applyTemplate(templateId: string) {
    const template = templates.find((item) => item.id === templateId);
    updateEditorValues((current) => {
      if (!template) return { ...current, templateId: null };
      const openingItems = resolveActivityItems(template.openingItems, template.opening);
      const mainActivityItems = resolveActivityItems(template.mainActivityItems, template.mainActivities);
      const closingItems = resolveActivityItems(template.closingItems, template.closing);
      return {
        ...current,
        templateId: template.id,
        theme: template.theme,
        subtheme: template.subtheme,
        openingItems,
        opening: formatActivityItemsToText(openingItems),
        mainActivityItems,
        mainActivities: formatActivityItemsToText(mainActivityItems),
        closingItems,
        closing: formatActivityItemsToText(closingItems),
        materials: template.materials,
        assessmentFocus: template.assessmentFocus,
        assessmentTechniques: normalizeAssessmentTechniques(template.assessmentTechniques),
      };
    });
  }

  function textField(name: "theme" | "subtheme" | "session", label: string, maxLength = 160) {
    return <label className="block min-w-0 text-sm font-medium" htmlFor={`${id}-${name}`}>{label}<input className={fieldClass} id={`${id}-${name}`} list={name === "session" ? `${id}-session-list` : undefined} maxLength={maxLength} name={name} onChange={(event) => updateEditorValues((current) => ({ ...current, [name]: event.target.value }))} required={name === "session"} value={values[name]} /></label>;
  }
  function textarea(name: "materials" | "assessmentFocus" | "reflectionSuccess" | "reflectionResponse" | "reflectionFollowUp", label: string) {
    return <label className="block text-sm font-medium" htmlFor={`${id}-${name}`}>{label}<textarea className={fieldClass} id={`${id}-${name}`} maxLength={12000} name={name} onChange={(event) => updateEditorValues((current) => ({ ...current, [name]: event.target.value }))} rows={3} value={values[name] ?? ""} /></label>;
  }
  const availableObjectives: ObjectiveOption[] = [
    ...objectives,
    ...addedObjectives.filter(
      (added) => !objectives.some((existing) => existing.id === added.id),
    ),
  ];
  const normalizedSearch = objectiveSearch.trim().toLowerCase();
  const filteredObjectives = availableObjectives.filter((objective) => {
    if (
      objectiveElementFilter !== "ALL" &&
      objective.element &&
      objective.element !== objectiveElementFilter
    ) {
      return false;
    }
    if (!normalizedSearch) return true;
    return (
      objective.code.toLowerCase().includes(normalizedSearch) ||
      objective.title.toLowerCase().includes(normalizedSearch) ||
      (objective.description ?? "").toLowerCase().includes(normalizedSearch)
    );
  });

  const selected = values.objectiveIds ?? [];
  const hasObjective = selected.some((objectiveId) => availableObjectives.some((objective) => objective.id === objectiveId));
  const hasMainActivities = Boolean(
    (values.mainActivityItems ?? []).some((item) => item.activity.trim()) ||
      values.mainActivities?.trim(),
  );
  const hasAssessmentFocus = Boolean(values.assessmentFocus.trim());
  const selectedTechniques = parseAssessmentTechniques(values.assessmentTechniques).selected;
  const reflectionBlank = !values.reflectionSuccess?.trim() && !values.reflectionResponse?.trim() && !values.reflectionFollowUp?.trim();
  const ready = hasObjective && hasMainActivities && hasAssessmentFocus;

  function selectObjectiveId(objectiveId: string) {
    updateEditorValues((current) => {
      const currentIds = current.objectiveIds ?? [];
      if (currentIds.includes(objectiveId)) return current;
      return { ...current, objectiveIds: [...currentIds, objectiveId] };
    });
  }

  const openingFilledCount = (values.openingItems ?? []).filter((item) => item.activity.trim()).length;
  const mainFilledCount = (values.mainActivityItems ?? []).filter(
    (item) => item.activity.trim() || Boolean(item.imageFileId),
  ).length;
  const closingFilledCount = (values.closingItems ?? []).filter((item) => item.activity.trim()).length;
  const stageCompletion = [
    Boolean(values.learningGroupId && values.date),
    hasObjective,
    hasMainActivities,
    hasAssessmentFocus,
    ready,
  ];

  return <section aria-label="Editor RPH" className="w-full min-w-0 space-y-3" data-print-hidden>
    <div className="min-w-0 overflow-x-clip rounded-2xl border border-stone-200/90 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-stone-200/80 bg-[#FAF8F5]/70 px-3.5 py-2.5 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            {savedId ? "Edit RPH" : "RPH baru"}
          </h2>
          <p className="text-xs text-stone-500">
            Langkah {currentStage + 1} dari {stageLabels.length} · klik tab untuk pindah bagian.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {syncState === "saving" && (
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
              Menyimpan draf…
            </span>
          )}
          {syncState === "saved" && (
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-[#0F5C58]">
              Tersimpan otomatis
            </span>
          )}
          {syncState === "offline" && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
              Offline — tersimpan di perangkat
            </span>
          )}
          {syncState === "error" && (
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 ring-1 ring-rose-200">
              Gagal sinkronisasi draf — tersimpan lokal
            </span>
          )}
          {recoveredLocalDraft && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
              <span>Draf lokal dipulihkan</span>
              <button
                className="cursor-pointer font-bold text-[#0F5C58] underline"
                onClick={handleResetLocalDraft}
                type="button"
              >
                Mulai ulang draf
              </button>
            </div>
          )}
          <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-[#0F5C58] ring-1 ring-teal-200">
            {statusLabels[status]}
          </span>
        </div>
      </div>

      <nav aria-label="Tahapan pengisian RPH" className="border-b border-stone-200/80 px-2.5 py-2 sm:px-5 sm:py-2.5">
        <ol className="grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-1.5">
          {stageLabels.map((label, index) => {
            const active = index === currentStage;
            const done = stageCompletion[index];
            return (
              <li aria-current={active ? "step" : undefined} className="min-w-0" key={label}>
                <button
                  className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-1.5 py-1.5 text-xs font-semibold transition sm:w-auto sm:justify-start sm:px-2.5 ${
                    active
                      ? "bg-[#0F5C58] text-white shadow-2xs"
                      : done
                        ? "bg-teal-50/80 text-[#0F5C58] hover:bg-teal-100/70"
                        : "text-stone-600 hover:bg-stone-100"
                  }`}
                  onClick={() => navigateStage(index)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold sm:size-4 sm:text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : done
                          ? "bg-emerald-600 text-white"
                          : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    {done && !active ? "✓" : index + 1}
                  </span>
                  <span className="sr-only sm:not-sr-only sm:inline">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <datalist id={`${id}-session-list`}>
        <option value="Pagi" />
        <option value="Siang" />
        <option value="Full Day" />
      </datalist>

      <form aria-label="Rencana pembelajaran" className="min-w-0 p-3 sm:p-5" onSubmit={submit}>
        {currentStage === 0 && <Step title="1. Identitas" disabled={pending}>
          <label className="block min-w-0 text-sm font-medium">Template kegiatan<select className={fieldClass} name="templateId" onChange={(event) => applyTemplate(event.target.value)} value={values.templateId ?? ""}><option value="">Tanpa template</option>{values.templateId && !templates.some((template) => template.id === values.templateId) && <option disabled value={values.templateId}>Template asal (diarsipkan)</option>}{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select><span className="mt-1 block text-xs text-slate-500">Opsional: isi otomatis tema, kegiatan, dan asesmen.</span></label>
          <div className="space-y-2.5 sm:space-y-3">
            <label className="block min-w-0 text-sm font-medium">Kelompok<select className={fieldClass} name="learningGroupId" onChange={(event) => updateEditorValues((current) => ({ ...current, learningGroupId: event.target.value }))} required value={values.learningGroupId}><option value="">Pilih kelompok</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <label className="min-w-0 text-sm font-medium">Tanggal<input className={fieldClass} name="date" onChange={(event) => updateEditorValues((current) => ({ ...current, date: event.target.value }))} required type="date" value={values.date} /></label>
              {textField("session", "Sesi", 40)}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <label className="min-w-0 text-sm font-medium">Label dokumen<select className={fieldClass} name="planLabel" onChange={(event) => updateEditorValues((current) => ({ ...current, planLabel: event.target.value as SaveRphPlanInput["planLabel"] }))} value={values.planLabel}><option value="RPH">RPH</option><option value="RPPH">RPPH</option><option value="MODUL_AJAR">Modul Ajar</option></select></label>
              <label className="min-w-0 text-sm font-medium">Durasi (menit)<input className={fieldClass} max={1440} min={1} name="durationMinutes" onChange={(event) => updateEditorValues((current) => ({ ...current, durationMinutes: event.target.value === "" ? 0 : Number(event.target.value) }))} required type="number" value={values.durationMinutes || ""} /></label>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
              {textField("theme", "Tema")}{textField("subtheme", "Subtema")}
            </div>
          </div>
          {groups.length === 0 && <p className="text-sm text-amber-800">Minta kepala sekolah menambahkan kelompok sebelum menyimpan RPH.</p>}
        </Step>}
        {currentStage === 1 && <Step title="2. Tujuan" disabled={pending}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600 sm:text-sm">
              Pilih setidaknya satu tujuan aktif ({selected.length} dipilih).
            </p>
            <button
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#0F5C58] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50"
              onClick={() => setObjectiveModalOpen(true)}
              type="button"
            >
              <PlusIcon className="size-3.5" />
              <span>Tambah tujuan</span>
            </button>
          </div>

          {availableObjectives.length > 0 && (
            <div className="space-y-2 rounded-xl border border-stone-200/80 bg-[#FAF8F5]/60 p-2.5">
              <input
                aria-label="Cari tujuan pembelajaran"
                className="min-h-9 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none transition placeholder:text-stone-400 focus:border-[#0F5C58] sm:text-sm"
                onChange={(event) => setObjectiveSearch(event.target.value)}
                placeholder="Cari kode atau kalimat tujuan…"
                type="search"
                value={objectiveSearch}
              />
              {availableObjectives.some((item) => Boolean(item.element)) && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      objectiveElementFilter === "ALL"
                        ? "bg-[#0F5C58] text-white"
                        : "border border-stone-200 bg-white text-stone-600 hover:border-teal-300"
                    }`}
                    onClick={() => setObjectiveElementFilter("ALL")}
                    type="button"
                  >
                    Semua elemen
                  </button>
                  {OBJECTIVE_ELEMENT_ORDER.map((key) => (
                    <button
                      key={key}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        objectiveElementFilter === key
                          ? "bg-[#0F5C58] text-white"
                          : "border border-stone-200 bg-white text-stone-600 hover:border-teal-300"
                      }`}
                      onClick={() => setObjectiveElementFilter(key)}
                      type="button"
                    >
                      {OBJECTIVE_ELEMENT_META[key].shortLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {availableObjectives.length === 0 && (
            <p className="text-sm text-amber-800">
              Belum ada tujuan aktif. Klik <strong>Tambah tujuan</strong> untuk membuat tujuan pertama, atau simpan draf terlebih dahulu.
            </p>
          )}
          {availableObjectives.length > 0 && filteredObjectives.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-stone-300 bg-white p-3 text-xs text-stone-600">
              <span>Tidak ada tujuan yang cocok dengan pencarian Anda.</span>
              <button
                className="cursor-pointer font-semibold text-[#0F5C58] hover:underline"
                onClick={() => setObjectiveModalOpen(true)}
                type="button"
              >
                + Buat sebagai tujuan baru
              </button>
            </div>
          )}

          <div className="space-y-2">
            {filteredObjectives.map((objective) => {
              const meta = objective.element ? OBJECTIVE_ELEMENT_META[objective.element] : null;
              return (
                <label
                  className="flex min-h-10 cursor-pointer items-start gap-3 rounded-xl border border-stone-200 p-3 text-sm transition hover:bg-[#FAF8F5]/60"
                  key={objective.id}
                >
                  <input
                    checked={selected.includes(objective.id)}
                    className="mt-0.5 size-4 shrink-0 accent-[#0F5C58]"
                    name="objectiveIds"
                    onChange={(event) =>
                      updateEditorValues((current) => {
                        const currentSelected = current.objectiveIds ?? [];
                        return {
                          ...current,
                          objectiveIds: event.target.checked
                            ? currentSelected.includes(objective.id)
                              ? currentSelected
                              : [...currentSelected, objective.id]
                            : currentSelected.filter((value) => value !== objective.id),
                        };
                      })
                    }
                    type="checkbox"
                    value={objective.id}
                  />
                  <span className="min-w-0 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {meta && (
                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                          {meta.shortLabel}
                        </span>
                      )}
                      <span className="font-semibold text-[#0F5C58]">{objective.code}</span>
                      <span className="text-slate-800">· {objective.title}</span>
                    </span>
                    {objective.description && (
                      <span className="block text-xs text-stone-500">{objective.description}</span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
          {selected.some((objectiveId) => !availableObjectives.some((objective) => objective.id === objectiveId)) && <p className="text-sm text-amber-800">Tujuan nonaktif yang tersimpan tetap dipertahankan. Pilih tujuan aktif untuk menandai siap.</p>}
        </Step>}
        {currentStage === 2 && (
          <Step title="3. Kegiatan" disabled={pending}>
            <div
              aria-label="Subbagian kegiatan RPH"
              className="grid grid-cols-4 gap-1 rounded-xl border border-stone-200 bg-[#FAF8F5] p-1 sm:hidden"
              role="group"
            >
              {[
                { key: "opening" as const, label: "Pembuka", count: openingFilledCount },
                { key: "main" as const, label: "Inti", count: mainFilledCount },
                { key: "closing" as const, label: "Penutup", count: closingFilledCount },
                {
                  key: "materials" as const,
                  label: "Media",
                  count: values.materials?.trim() ? 1 : 0,
                },
              ].map((tab) => {
                const active = activeActivityTab === tab.key;
                return (
                  <button
                    aria-pressed={active}
                    className={`flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-lg px-1 py-1 text-[11px] font-bold transition ${
                      active
                        ? "bg-[#0F5C58] text-white shadow-2xs"
                        : "text-stone-600 hover:bg-white"
                    }`}
                    key={tab.key}
                    onClick={() => setActiveActivityTab(tab.key)}
                    type="button"
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1 text-[10px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-stone-200/80 text-stone-700"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-4">
              <div
                className={activeActivityTab === "opening" ? "block" : "hidden sm:block"}
                data-activity-section="opening"
              >
                <RphActivityRows
                  disabled={pending}
                  items={values.openingItems ?? []}
                  label="Kegiatan pembuka"
                  namePrefix="opening"
                  onChange={(items) =>
                    updateEditorValues((current) => ({
                      ...current,
                      openingItems: items,
                      opening: formatActivityItemsToText(items),
                    }))
                  }
                  subtitle="Penyambutan, doa pembuka, atau apersepsi."
                  tone="amber"
                />
              </div>
              <div
                className={activeActivityTab === "main" ? "block" : "hidden sm:block"}
                data-activity-section="main"
              >
                <RphActivityRows
                  allowRowImages
                  disabled={pending}
                  items={values.mainActivityItems ?? []}
                  label="Kegiatan inti"
                  namePrefix="mainActivities"
                  onChange={(items) =>
                    updateEditorValues((current) => ({
                      ...current,
                      mainActivityItems: items,
                      mainActivities: formatActivityItemsToText(items),
                    }))
                  }
                  onRemoveRowImage={handleRemoveRowImage}
                  onUploadRowImage={handleUploadRowImage}
                  subtitle="Rangkaian aktivitas belajar utama (wajib diisi untuk status siap digunakan)."
                  tone="teal"
                />
              </div>
              <div
                className={activeActivityTab === "closing" ? "block" : "hidden sm:block"}
                data-activity-section="closing"
              >
                <RphActivityRows
                  disabled={pending}
                  items={values.closingItems ?? []}
                  label="Kegiatan penutup"
                  namePrefix="closing"
                  onChange={(items) =>
                    updateEditorValues((current) => ({
                      ...current,
                      closingItems: items,
                      closing: formatActivityItemsToText(items),
                    }))
                  }
                  subtitle="Refleksi, doa penutup, dan pesan pulang."
                  tone="slate"
                />
              </div>
              <div
                className={`${
                  activeActivityTab === "materials" ? "block" : "hidden sm:block"
                } space-y-2.5 rounded-2xl border border-stone-200/95 border-l-4 border-l-stone-400 bg-[#FAF8F5]/80 p-3.5 shadow-2xs sm:p-4`}
                data-activity-section="materials"
              >
                <label className="block min-w-0" htmlFor={`${id}-materials`}>
                  <span className="block text-sm font-bold text-slate-900">
                    Media dan bahan
                  </span>
                  <span className="mt-0.5 block text-xs text-stone-500">
                    Alat peraga, bahan main, atau sumber belajar yang disiapkan.
                  </span>
                  <textarea
                    className="mt-2.5 block min-h-24 w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-2xs outline-none transition focus:border-[#0F5C58] focus:ring-3 focus:ring-teal-500/15"
                    id={`${id}-materials`}
                    maxLength={12000}
                    name="materials"
                    onChange={(event) =>
                      updateEditorValues((current) => ({
                        ...current,
                        materials: event.target.value,
                      }))
                    }
                    placeholder="Contoh: Bibit tomat, pot kecil, tanah, sekop anak, dan alat siram."
                    rows={3}
                    value={values.materials ?? ""}
                  />
                </label>
              </div>
            </div>
          </Step>
        )}
        {currentStage === 3 && <Step title="4. Asesmen" disabled={pending}>{textarea("assessmentFocus", "Fokus asesmen")}<p className="text-sm font-semibold">Teknik asesmen</p><div className="grid gap-2 sm:grid-cols-2">{techniques.map((technique) => <label className="flex min-h-10 items-center gap-2.5 text-sm" key={technique}><input checked={selectedTechniques.includes(technique)} className="size-4 accent-[#0F5C58]" name="assessmentTechniques" onChange={(event) => updateEditorValues((current) => ({ ...current, assessmentTechniques: (event.target.checked ? [...selectedTechniques, technique] : selectedTechniques.filter((value) => value !== technique)).join(", ") }))} type="checkbox" value={technique} />{technique}</label>)}</div></Step>}
        {currentStage === 4 && <Step title="5. Tinjau & simpan" disabled={pending}>
          <p className="text-sm text-slate-700">{ready ? "Semua komponen inti sudah lengkap dan siap disimpan." : "Lengkapi tujuan aktif, kegiatan inti, dan fokus asesmen sebelum menandai siap. Draf boleh belum lengkap."}</p>
          <ul className="list-inside list-disc space-y-1 text-xs text-slate-600 sm:text-sm"><li>{selected.length} tujuan dipilih</li><li>Kegiatan inti: {hasMainActivities ? "Terisi" : "Belum diisi"}</li><li>Fokus asesmen: {values.assessmentFocus.trim() ? "Terisi" : "Belum diisi"}</li></ul>
          {(status === "READY" || status === "DONE") && <div className="space-y-3 border-t border-stone-200 pt-3.5"><h3 className="text-sm font-semibold text-slate-900">Refleksi pembelajaran</h3>{textarea("reflectionSuccess", "Yang berjalan baik")}{textarea("reflectionResponse", "Respons anak")}{textarea("reflectionFollowUp", "Tindak lanjut")}{reflectionBlank && <p className="text-xs text-amber-800 sm:text-sm">Refleksi belum diisi. Anda tetap dapat menyelesaikan RPH dan melengkapinya nanti.</p>}</div>}
          <div className="flex flex-wrap gap-2.5 pt-1">
            {status === "DRAFT" && <><button className={buttonClass} name="status" type="submit" value="DRAFT">Simpan draf</button><button className={`${buttonClass} border-transparent bg-gradient-to-r from-[#0F5C58] to-[#17857E] text-white hover:brightness-105`} name="status" type="submit" value="READY">Tandai siap digunakan</button></>}
            {status === "READY" && <><button className={buttonClass} name="status" type="submit" value="READY">Simpan perubahan</button><button className={`${buttonClass} border-transparent bg-gradient-to-r from-[#0F5C58] to-[#17857E] text-white hover:brightness-105`} name="status" type="submit" value="DONE">Tandai selesai</button></>}
            {status === "DONE" && <button className={buttonClass} name="status" type="submit" value="DONE">Simpan refleksi</button>}
          </div>
        </Step>}
        <div className="sticky bottom-[4.35rem] z-20 -mx-3 mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-stone-200 bg-white/95 px-3 py-2.5 backdrop-blur-xs sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pt-4 sm:pb-0 sm:backdrop-blur-none md:bottom-0">
          <button className={buttonClass} disabled={pending || currentStage === 0} onClick={() => navigateStage((stage) => Math.max(0, stage - 1))} type="button">Kembali</button>
          {currentStage < stageLabels.length - 1 && <button className={`${buttonClass} border-transparent bg-gradient-to-r from-[#0F5C58] to-[#17857E] text-white hover:brightness-105`} disabled={pending} onClick={() => navigateStage((stage) => Math.min(stageLabels.length - 1, stage + 1))} type="button">Lanjut</button>}
        </div>
      </form>
    </div>

    {savedId && (
      <details className="group rounded-2xl border border-stone-200/90 bg-white shadow-xs">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-stone-50/70 sm:text-sm">
          <span>Opsi lanjutan (Duplikasi &amp; Hapus)</span>
          <span className="text-xs font-medium text-[#0F5C58] group-open:hidden">Buka</span>
          <span className="hidden text-xs font-medium text-stone-500 group-open:inline">Tutup</span>
        </summary>
        <div className="space-y-3 border-t border-stone-200/80 p-4">
          <p className="text-xs text-stone-600">Duplikasi memakai isi terakhir yang disimpan.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium sm:text-sm">Tanggal duplikasi<input className={fieldClass} disabled={pending} onChange={(event) => setDuplicateDate(event.target.value)} type="date" value={duplicateDate} /></label>
            <label className="text-xs font-medium sm:text-sm">Sesi duplikasi<input className={fieldClass} disabled={pending} maxLength={40} onChange={(event) => setDuplicateSession(event.target.value)} value={duplicateSession} /></label>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button className={buttonClass} disabled={pending} onClick={() => run(async () => { const result = await duplicatePlan({ planId: savedId, date: duplicateDate, session: duplicateSession }); if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; } router.replace(`/rph/${encodeURIComponent(result.value.id)}`); router.refresh(); })} type="button">Duplikasi RPH</button>
            <button className={`${buttonClass} border-rose-200 text-rose-700 hover:bg-rose-50`} disabled={pending} onClick={() => setConfirmation(true)} type="button">Hapus RPH</button>
          </div>
          {confirmation && (
            <div aria-label="Konfirmasi hapus" className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs sm:text-sm" role="group">
              <p>Pindahkan RPH ini ke Tempat Sampah? Anda dapat memulihkannya dalam 30 hari.</p>
              <div className="flex flex-wrap gap-2">
                <button className={buttonClass} disabled={pending} onClick={() => run(async () => { clearPendingSyncTimers(); const result = await trashPlan({ planId: savedId }); if (!result.ok) { setFeedback({ message: result.message, failed: true }); return; } dirtyRef.current = false; clearAllScopedLocalDrafts(savedId); setConfirmation(false); router.replace("/rph"); router.refresh(); })} type="button">Ya, hapus</button>
                <button className={buttonClass} disabled={pending} onClick={() => setConfirmation(false)} type="button">Batal</button>
              </div>
            </div>
          )}
        </div>
      </details>
    )}
    {pending && <p aria-live="polite" className="text-sm text-[#0F5C58]">Menyimpan…</p>}
    {feedback.message && <p className={`rounded-xl border p-3.5 text-sm ${feedback.failed ? "border-rose-200 bg-rose-50 text-rose-800" : "border-teal-200 bg-teal-50 text-teal-900"}`} role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
    {objectiveModalOpen && (
      <RphObjectiveModal
        existingObjectives={availableObjectives}
        onClose={() => setObjectiveModalOpen(false)}
        onCreated={(created) => {
          setAddedObjectives((prev) => [...prev, created]);
          selectObjectiveId(created.id);
          setObjectiveSearch("");
          setObjectiveElementFilter("ALL");
          setObjectiveModalOpen(false);
          setFeedback({
            message: `Tujuan "${created.code} · ${created.title}" ditambahkan ke bank sekolah dan dipilih.`,
            failed: false,
          });
          router.refresh();
        }}
        onSelectExisting={(existing) => {
          selectObjectiveId(existing.id);
          setObjectiveModalOpen(false);
          setFeedback({
            message: `Tujuan "${existing.code} · ${existing.title}" dipilih untuk RPH ini.`,
            failed: false,
          });
        }}
        open={objectiveModalOpen}
      />
    )}
  </section>;
}

function Step({ title, children, disabled }: { title: string; children: ReactNode; disabled: boolean }) {
  return <fieldset className="min-w-0 space-y-3.5" disabled={disabled}><legend className="mb-2 text-base font-bold text-slate-900 sm:text-lg">{title}</legend>{children}</fieldset>;
}
