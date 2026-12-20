"use client";

import { useState, type ComponentProps } from "react";

import type { SchoolLetterheadDTO } from "../../lib/rph/rph";
import type { ObjectiveOption } from "../../lib/rph/objectives";
import {
  RphAttachmentsPanel,
  type RphAttachmentItem,
  type StorageUsageDTO,
} from "./rph-attachments";
import { RphDetail, type DetailPlan } from "./rph-detail";
import { RphEditor, type EditorPlan } from "./rph-editor";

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
}: RphPlanWorkspaceProps) {
  const [editing, setEditing] = useState(editable && initialEditing);
  const showEditor = editable && editing;

  function handleToggleEdit() {
    setEditing((current) => {
      const next = !current;
      if (next && typeof window !== "undefined" && window.innerWidth < 1280) {
        window.requestAnimationFrame(() => {
          document.getElementById("rph-editor-column")?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      }
      return next;
    });
  }

  return (
    <>
      {showEditor && (
        <div className="flex flex-wrap gap-2 xl:hidden" data-print-hidden>
          <a
            className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58]"
            href="#rph-preview-document"
          >
            Pratinjau Dokumen
          </a>
          <a
            className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58]"
            href="#rph-editor-column"
          >
            Edit RPH ↓
          </a>
        </div>
      )}

      <div
        className={
          showEditor
            ? "rph-print-grid grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] xl:items-start"
            : "mx-auto max-w-4xl space-y-5"
        }
      >
        <RphDetail
          canEdit={editable}
          editing={showEditor}
          letterhead={letterhead}
          onToggleEdit={handleToggleEdit}
          plan={view}
        />
        <div className="space-y-4" data-print-hidden id="rph-editor-column">
          {showEditor && (
            <RphEditor
              groups={groups}
              key={planId}
              objectives={objectives}
              plan={editorPlan}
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
    </>
  );
}
