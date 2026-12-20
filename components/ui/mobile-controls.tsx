"use client";

import { useState, type ReactNode } from "react";

export function MobileActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-3 bottom-[4.5rem] z-25 flex items-center gap-2 rounded-2xl border border-teal-900/15 bg-white/95 p-2 shadow-lg backdrop-blur-md sm:hidden">
      {children}
    </div>
  );
}

export function CollapsibleFilter({
  title = "Filter & pencarian",
  activeCount = 0,
  children,
}: {
  title?: string;
  activeCount?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(activeCount > 0);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between md:hidden">
        <button
          aria-expanded={open}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-stone-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-stone-50"
          onClick={() => setOpen((prev) => !prev)}
          type="button"
        >
          <span>{title}</span>
          {activeCount > 0 && (
            <span className="rounded-full bg-[#0F5C58] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {activeCount}
            </span>
          )}
          <span aria-hidden="true" className="text-stone-400">
            {open ? "▲" : "▼"}
          </span>
        </button>
      </div>
      <div className={open ? "block" : "hidden md:block"}>{children}</div>
    </div>
  );
}
