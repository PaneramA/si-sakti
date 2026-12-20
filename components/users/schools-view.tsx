"use client";

import Link from "next/link";
import { useState } from "react";

import { PlusIcon } from "../ui/icons";
import { MobileActionBar } from "../ui/mobile-controls";
import { Modal, StatusBanner } from "../ui/modal";
import { PrincipalForm, SchoolSelectButton } from "./principal-form";

type SchoolListItem = {
  id: string;
  name: string;
  principalCount: number;
};

type PrincipalListItem = {
  id: string;
  name: string;
  email: string;
};

type SchoolsModal =
  | { kind: "school" }
  | { kind: "principal" }
  | { kind: "reset"; principal: PrincipalListItem }
  | null;

export function SchoolsView({
  activeSchoolId,
  activeSchoolName,
  schools,
  principals,
}: {
  activeSchoolId: string;
  activeSchoolName: string;
  schools: SchoolListItem[];
  principals: PrincipalListItem[];
}) {
  const [modal, setModal] = useState<SchoolsModal>(null);
  const [banner, setBanner] = useState("");

  function handleSuccess(message: string) {
    setModal(null);
    setBanner(message);
  }

  return (
    <div className="w-full px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Link className="text-xs font-semibold text-[#0F5C58] hover:underline" href="/dashboard">
              ← Dashboard
            </Link>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Kelola sekolah</h1>
            <p className="text-xs text-stone-600 sm:text-sm">
              Tambahkan sekolah dan kelola akses kepala sekolah secara terpusat.
            </p>
          </div>
          <div className="hidden flex-wrap items-center gap-3 sm:flex">
            <button
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
              onClick={() => setModal({ kind: "school" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah sekolah</span>
            </button>
            <button
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
              onClick={() => setModal({ kind: "principal" })}
              type="button"
            >
              <PlusIcon className="size-4" />
              <span>Tambah kepala sekolah</span>
            </button>
          </div>
        </header>

        <StatusBanner message={banner} onDismiss={() => setBanner("")} />

        <section className="rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Daftar sekolah</h2>
              <p className="mt-0.5 text-sm text-stone-600">{schools.length} sekolah terdaftar.</p>
            </div>
          </div>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {schools.map((school) => (
              <li
                key={school.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F5]/75 p-4"
              >
                <div className="min-w-0">
                  <p className="break-words font-bold text-slate-900">{school.name}</p>
                  <p className="mt-1 text-sm text-stone-500">
                    {school.principalCount} kepala sekolah
                  </p>
                </div>
                {school.id === activeSchoolId ? (
                  <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-[#0F5C58] ring-1 ring-teal-200">
                    Sekolah aktif
                  </span>
                ) : (
                  <SchoolSelectButton schoolId={school.id} />
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4" aria-label="Kepala sekolah aktif">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="break-words text-xl font-bold text-slate-900">
              Sekolah aktif: {activeSchoolName}
            </h2>
          </div>
          {principals.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-stone-300 bg-white p-6 text-stone-500">
              Belum ada kepala sekolah.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {principals.map((principal) => (
                <article
                  key={principal.id}
                  className="flex flex-col justify-between rounded-xl border border-stone-300/90 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div>
                    <h3 className="font-bold text-slate-900">{principal.name}</h3>
                    <p className="mt-1 break-all text-sm text-stone-500">{principal.email}</p>
                  </div>
                  <div className="mt-4">
                    <button
                      className="min-h-10 cursor-pointer rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F5C58] transition hover:bg-teal-50"
                      onClick={() => setModal({ kind: "reset", principal })}
                      type="button"
                    >
                      Reset kata sandi kepala sekolah
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <MobileActionBar>
          <button
            className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-3 py-2 text-xs font-semibold text-white shadow-sm"
            onClick={() => setModal({ kind: "school" })}
            type="button"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>Tambah sekolah</span>
          </button>
          <button
            className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F5C58]"
            onClick={() => setModal({ kind: "principal" })}
            type="button"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>Tambah kepala sekolah</span>
          </button>
        </MobileActionBar>

        <Modal
          description="Sekolah baru akan otomatis menjadi sekolah aktif setelah disimpan."
          onClose={() => setModal(null)}
          open={modal?.kind === "school"}
          size="md"
          title="Tambah sekolah"
        >
          <PrincipalForm mode="school" onDone={handleSuccess} />
        </Modal>

        <Modal
          description={`Tambahkan akun kepala sekolah untuk ${activeSchoolName}.`}
          onClose={() => setModal(null)}
          open={modal?.kind === "principal"}
          size="md"
          title="Tambah kepala sekolah"
        >
          <PrincipalForm key={activeSchoolId} mode="principal" onDone={handleSuccess} />
        </Modal>

        <Modal
          description={
            modal?.kind === "reset"
              ? `Atur ulang kata sandi untuk ${modal.principal.name} (${modal.principal.email}).`
              : undefined
          }
          onClose={() => setModal(null)}
          open={modal?.kind === "reset"}
          size="md"
          title="Reset kata sandi kepala sekolah"
        >
          {modal?.kind === "reset" && (
            <PrincipalForm
              mode="reset"
              onDone={handleSuccess}
              principalEmail={modal.principal.email}
              principalUserId={modal.principal.id}
            />
          )}
        </Modal>
      </div>
    </div>
  );
}
