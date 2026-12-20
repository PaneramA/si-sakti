"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { addPrincipal, createSchoolAndPrincipal, resetPrincipalPassword, selectSchool } from "../../app/(protected)/superuser/schools/actions";

const fieldClass = "mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-[#FAF8F5]/60 px-3.5 py-2 text-slate-900 outline-none transition focus:border-[#0F5C58] focus:bg-white focus:ring-3 focus:ring-teal-500/15";
const buttonClass = "min-h-11 cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C58] disabled:opacity-60";

type Props =
  | { mode: "school"; onDone?: (message: string) => void }
  | { mode: "principal"; onDone?: (message: string) => void }
  | { mode: "reset"; principalUserId: string; principalEmail: string; onDone?: (message: string) => void };

export function PrincipalForm(props: Props) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const label = props.mode === "school" ? "Tambah sekolah" : props.mode === "principal" ? "Tambah kepala sekolah" : `Reset kata sandi ${props.principalEmail}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage("");
    setFailed(false);
    startTransition(async () => {
      try {
        if (props.mode === "reset") {
          await resetPrincipalPassword({ principalUserId: props.principalUserId, newPassword: String(data.get("password") ?? "") });
        } else {
          const principal = { principalName: String(data.get("principalName") ?? ""), principalEmail: String(data.get("principalEmail") ?? ""), temporaryPassword: String(data.get("password") ?? "") };
          if (props.mode === "school") await createSchoolAndPrincipal({ ...principal, schoolName: String(data.get("schoolName") ?? "") });
          else await addPrincipal(principal);
        }
        form.reset();
        const successMessage =
          props.mode === "reset"
            ? "Kata sandi berhasil direset. Sesi lama telah diakhiri."
            : "Data berhasil disimpan.";
        setMessage(successMessage);
        props.onDone?.(successMessage);
      } catch {
        setFailed(true);
        setMessage("Gagal menyimpan. Periksa data, gunakan email yang belum terdaftar, dan pastikan akses Anda masih aktif. Silakan coba lagi.");
      }
    });
  }

  return (
    <form aria-label={label} onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        {props.mode === "school" && <label className="block text-sm font-medium" htmlFor={`${id}-school`}>Nama sekolah<input className={fieldClass} id={`${id}-school`} name="schoolName" required maxLength={160} /></label>}
        {props.mode !== "reset" && <>
          <label className="block text-sm font-medium" htmlFor={`${id}-name`}>Nama kepala sekolah<input className={fieldClass} id={`${id}-name`} name="principalName" required maxLength={120} autoComplete="name" /></label>
          <label className="block text-sm font-medium" htmlFor={`${id}-email`}>Email kepala sekolah<input className={fieldClass} id={`${id}-email`} name="principalEmail" type="email" required maxLength={254} autoComplete="email" /></label>
        </>}
        <label className="block text-sm font-medium" htmlFor={`${id}-password`}>{props.mode === "reset" ? "Kata sandi baru" : "Kata sandi sementara"}<input className={fieldClass} id={`${id}-password`} name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" aria-describedby={`${id}-hint`} /></label>
        <p id={`${id}-hint`} className="text-xs text-slate-500">Minimal 12 karakter, maksimal 72 byte. Bagikan kata sandi secara pribadi kepada kepala sekolah.</p>
        <button type="submit" className={buttonClass} disabled={pending}>{pending ? "Menyimpan…" : props.mode === "school" ? "Simpan sekolah" : props.mode === "principal" ? "Simpan kepala sekolah" : "Reset kata sandi"}</button>
      </fieldset>
      {message && <p role={failed ? "alert" : "status"} className={`text-sm ${failed ? "text-red-700" : "text-emerald-700"}`}>{message}</p>}
    </form>
  );
}

export function SchoolSelectButton({ schoolId }: { schoolId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return <div>
    <button className={buttonClass} disabled={pending} onClick={() => {
      setError("");
      startTransition(async () => {
        try { await selectSchool(schoolId); }
        catch { setError("Sekolah tidak dapat dipilih. Muat ulang dan coba lagi."); }
      });
    }}>{pending ? "Memilih…" : "Pilih sekolah"}</button>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </div>;
}
