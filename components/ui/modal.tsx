"use client";

import { useEffect, useId, type ReactNode } from "react";

import { CloseIcon } from "./icons";

const sizeClasses = {
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-3xl",
} as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  size = "lg",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: keyof typeof sizeClasses;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className={`animate-enter flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-stone-200/90 bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-3xl ${sizeClasses[size]}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-stone-300/90 sm:hidden"
        />
        <div className="flex items-start justify-between gap-4 border-b border-stone-200/80 bg-[#FAF8F5]/75 px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl" id={titleId}>
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-xs leading-relaxed text-stone-600 sm:text-sm">{description}</p>
            )}
          </div>
          <button
            aria-label="Tutup dialog"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 pb-7 sm:px-6 sm:py-5">{children}</div>
      </div>
    </div>
  );
}

export function StatusBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  if (!message) return null;

  return (
    <div
      className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm font-medium text-emerald-900"
      role="status"
    >
      <span>{message}</span>
      {onDismiss && (
        <button
          aria-label="Tutup pemberitahuan"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-emerald-800 transition hover:bg-emerald-100"
          onClick={onDismiss}
          type="button"
        >
          <CloseIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
