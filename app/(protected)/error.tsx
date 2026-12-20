"use client";

import Link from "next/link";

export default function ProtectedError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Halaman gagal dimuat
        </h1>
        <p className="text-sm text-stone-600">
          Terjadi gangguan sementara saat mengambil data. Silakan coba muat ulang.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <button
            className="min-h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:brightness-105"
            onClick={() => reset()}
            type="button"
          >
            Muat ulang
          </button>
          <Link
            className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-[#0F5C58] transition hover:bg-teal-50"
            href="/dashboard"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </main>
  );
}
