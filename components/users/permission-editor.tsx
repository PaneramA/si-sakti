"use client";

import { useState, useTransition } from "react";

import { updateModulePermission } from "../../app/(protected)/school/users/actions";
import {
  MODULE_KEYS,
  type ModuleKey,
  type PermissionLevel,
} from "../../lib/core/permissions";

const moduleLabels: Record<ModuleKey, string> = {
  DASHBOARD: "Dashboard",
  STUDENTS: "Data murid",
  RPH: "RPH",
  FINANCE: "Keuangan",
  INVENTORY: "Inventaris",
  USERS: "Pengguna",
};

const permissionLabels: Record<PermissionLevel, string> = {
  NONE: "Tidak ada akses",
  VIEW: "Lihat",
  MANAGE: "Kelola",
};

type Props = {
  membershipId: string;
  permissions: Partial<Record<ModuleKey, PermissionLevel>>;
  canManage: boolean;
};

export function PermissionEditor({ membershipId, permissions, canManage }: Props) {
  const [levels, setLevels] = useState<Record<ModuleKey, PermissionLevel>>(
    Object.fromEntries(
      MODULE_KEYS.map((module) => [module, permissions[module] ?? "NONE"]),
    ) as Record<ModuleKey, PermissionLevel>,
  );
  const [pendingModule, setPendingModule] = useState<ModuleKey | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function save(module: ModuleKey) {
    setPendingModule(module);
    setMessage("");
    setFailed(false);
    startTransition(async () => {
      try {
        await updateModulePermission({
          membershipId,
          module,
          level: levels[module],
        });
        setMessage(`Izin ${moduleLabels[module]} berhasil disimpan.`);
      } catch {
        setFailed(true);
        setMessage("Izin gagal disimpan. Muat ulang dan coba lagi.");
      } finally {
        setPendingModule(null);
      }
    });
  }

  return (
    <section aria-label="Izin modul" className="space-y-2.5">
      <h3 className="text-xs font-bold uppercase tracking-wider text-stone-600">Izin modul</h3>
      <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-300 bg-white">
        {MODULE_KEYS.map((module) => (
          <div
            key={module}
            className="grid gap-2 px-3.5 py-2.5 even:bg-[#FAF8F5]/75 sm:grid-cols-[minmax(0,1fr)_9.5rem_12rem] sm:items-center"
          >
            <label className="text-sm font-semibold text-slate-800" htmlFor={`${membershipId}-${module}`}>
              {moduleLabels[module]}
            </label>
            {canManage ? (
              <>
                <select
                  id={`${membershipId}-${module}`}
                  aria-label={`Izin ${moduleLabels[module]}`}
                  className="min-h-9 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0F5C58] focus:outline-none sm:text-sm"
                  disabled={pending}
                  value={levels[module]}
                  onChange={(event) =>
                    setLevels((current) => ({
                      ...current,
                      [module]: event.target.value as PermissionLevel,
                    }))
                  }
                >
                  {(["NONE", "VIEW", "MANAGE"] as const).map((level) => (
                    <option key={level} value={level}>
                      {permissionLabels[level]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => save(module)}
                  className="min-h-9 w-full cursor-pointer rounded-lg border border-[#0F5C58] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50 disabled:opacity-60"
                >
                  {pending && pendingModule === module
                    ? "Menyimpan…"
                    : `Simpan izin ${moduleLabels[module]}`}
                </button>
              </>
            ) : (
              <p className="text-sm text-stone-600 sm:col-span-2">
                {permissionLabels[levels[module]]}
              </p>
            )}
          </div>
        ))}
      </div>
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={`text-sm ${failed ? "text-red-700" : "text-emerald-700"}`}
        >
          {message}
        </p>
      )}
    </section>
  );
}
