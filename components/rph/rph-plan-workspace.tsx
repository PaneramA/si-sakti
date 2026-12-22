"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ComponentProps } from "react";

import { duplicatePlan } from "../../app/(protected)/rph/workflow-actions";
import type { ObjectiveOption } from "../../lib/rph/objectives";
import type { SchoolLetterheadDTO } from "../../lib/rph/rph";
import {
  RphAttachmentsPanel,
  type RphAttachmentItem,
  type StorageUsageDTO,
} from "./rph-attachments";
import { RphDetail, type DetailPlan } from "./rph-detail";
import { RphEditor, type EditorPlan } from "./rph-editor";
import { RphReassignGroupModal } from "./rph-reassign-group-modal";

type RphPlanWorkspaceProps = {
  planId: string;
  view: DetailPlan;
  editorPlan: EditorPlan;
  letterhead: SchoolLetterheadDTO | null;
  groups: Array<{ id: string; name: string }>;
  objectives: ObjectiveOption[];
  templates: ComponentProps<typeof RphEditor>["templates"];
  today: string;
  initialAttachments: RphAttachmentItem[];
  initialUsage: StorageUsageDTO | null;
  editable: boolean;
  initialEditing: boolean;
  canDuplicate?: boolean;
  canReassignGroup?: boolean;
  schoolId?: string;
  actorMembershipId?: string;
  serverUpdatedAt?: string;
};

export function RphPlanWorkspace({
  planId,
  view,
  editorPlan,
  letterhead,
  groups,
  objectives,
  templates,
  today,
  initialAttachments,
  initialUsage,
  editable,
  initialEditing,
  canDuplicate = false,
  canReassignGroup = false,
  schoolId,
  actorMembershipId,
  serverUpdatedAt,
}: RphPlanWorkspaceProps) {
  const router = useRouter();
  const duplicateBusy = useRef(false);
  const [editing, setEditing] = useState(editable && initialEditing);
  const [mobileTab, setMobileTab] = useState<"editor" | "preview">("editor");
  const [reassignOpen, setReassignOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [duplicating, startDuplicateTransition] = useTransition();
  const showEditor = editable && editing;

  function handleToggleEdit() {
    setEditing((current) => {
      const next = !current;
      if (next) {
        setMobileTab("editor");
      }
      return next;
    });
  }

  function handleDuplicate() {
    if (duplicateBusy.current) return;
    duplicateBusy.current = true;
    setActionError("");
    startDuplicateTransition(async () => {
      try {
        const result = await duplicatePlan({ planId });
        if (!result.ok) {
          setActionError(result.message);
          return;
        }
        router.push(`/rph/${encodeURIComponent(result.value.id)}`);
      } catch {
        setActionError("Tidak dapat menghubungi server. Silakan coba lagi.");
      } finally {
        duplicateBusy.current = false;
      }
    });
  }

  return (
    <>
      {actionError && (
        <p
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          data-print-hidden
          role="alert"
        >
          {actionError}
        </p>
      )}

      {showEditor && (
        <div
          aria-label="Tampilan workspace RPH mobile"
          className="grid grid-cols-2 gap-1 rounded-xl border border-stone-200/90 bg-white p-1 shadow-2xs xl:hidden"
          data-print-hidden
          role="group"
        >
          <button
            aria-pressed={mobileTab === "editor"}
            className={`min-h-9 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              mobileTab === "editor"
                ? "bg-[#0F5C58] text-white shadow-2xs"
                : "text-stone-600 hover:bg-stone-100"
            }`}
            onClick={() => setMobileTab("editor")}
            type="button"
          >
            Edit RPH
          </button>
          <button
            aria-pressed={mobileTab === "preview"}
            className={`min-h-9 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              mobileTab === "preview"
                ? "bg-[#0F5C58] text-white shadow-2xs"
                : "text-stone-600 hover:bg-stone-100"
            }`}
            onClick={() => setMobileTab("preview")}
            type="button"
          >
            Pratinjau
          </button>
        </div>
      )}

      <div
        className={
          showEditor
            ? "rph-print-grid grid min-w-0 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] xl:items-start"
            : "mx-auto min-w-0 max-w-4xl space-y-5"
        }
      >
        <div
          className={
            showEditor && mobileTab === "editor"
              ? "hidden min-w-0 print:block! xl:block"
              : "min-w-0"
          }
        >
          <RphDetail
            canDuplicate={canDuplicate}
            canEdit={editable}
            canReassignGroup={canReassignGroup}
            duplicating={duplicating}
            editing={showEditor}
            letterhead={letterhead}
            onDuplicate={handleDuplicate}
            onOpenReassign={() => setReassignOpen(true)}
            onToggleEdit={handleToggleEdit}
            plan={view}
          />
        </div>
        <div
          className={
            showEditor && mobileTab === "preview"
              ? "hidden min-w-0 space-y-4 xl:block"
              : "min-w-0 space-y-4"
          }
          data-print-hidden
          id="rph-editor-column"
        >
          {showEditor && (
            <RphEditor
              actorMembershipId={actorMembershipId}
              groups={groups}
              key={planId}
              objectives={objectives}
              plan={editorPlan}
              schoolId={schoolId}
              serverUpdatedAt={serverUpdatedAt}
              templates={templates}
              today={today}
            />
          )}
          {showEditor ? (
            <details
              className="group rounded-2xl border border-stone-200/90 bg-white shadow-xs"
              open={initialAttachments.length > 0}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-stone-50/70 sm:text-sm">
                <span>Lampiran &amp; foto RPH ({initialAttachments.length})</span>
                <span className="text-xs font-medium text-[#0F5C58] group-open:hidden">Buka</span>
                <span className="hidden text-xs font-medium text-stone-500 group-open:inline">Tutup</span>
              </summary>
              <div className="border-t border-stone-200/80 p-3">
                <RphAttachmentsPanel
                  canEdit={true}
                  initialAttachments={initialAttachments}
                  initialUsage={initialUsage}
                  planId={planId}
                />
              </div>
            </details>
          ) : (
            initialAttachments.length > 0 && (
              <RphAttachmentsPanel
                canEdit={false}
                initialAttachments={initialAttachments}
                initialUsage={initialUsage}
                planId={planId}
              />
            )
          )}
        </div>
      </div>

      {canReassignGroup && reassignOpen && (
        <RphReassignGroupModal
          creatorName={view.creatorName}
          currentGroupId={view.learningGroupId}
          groups={groups}
          onClose={() => setReassignOpen(false)}
          open={reassignOpen}
          planId={planId}
          planTheme={view.theme}
        />
      )}
    </>
  );
}
