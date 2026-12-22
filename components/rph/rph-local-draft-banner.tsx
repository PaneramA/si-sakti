"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { hasPendingNewLocalDraft } from "../../lib/rph/local-draft";

function subscribeStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

export function RphLocalDraftBanner({
  schoolId,
  actorMembershipId,
}: {
  schoolId: string;
  actorMembershipId: string;
}) {
  const hasDraft = useSyncExternalStore(
    subscribeStorage,
    () => hasPendingNewLocalDraft(schoolId, actorMembershipId),
    () => false,
  );

  if (!hasDraft) return null;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 shadow-2xs sm:text-sm"
      role="status"
    >
      <span className="font-medium">
        Draf RPH yang belum sempat tersimpan di server masih aman di perangkat ini.
      </span>
      <Link
        className="font-bold text-[#0F5C58] underline-offset-2 hover:underline"
        href="/rph/new"
      >
        Lanjutkan draf lokal terakhir →
      </Link>
    </div>
  );
}
