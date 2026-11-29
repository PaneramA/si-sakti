"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import {
  createTeacher,
  resetTeacherPassword,
} from "../../app/(protected)/school/users/actions";

const fieldClass =
  "mt-1 block min-h-11 w-full rounded-[5px] border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-blue-500 focus:outline-2 focus:outline-blue-100";
const buttonClass =
  "min-h-11 rounded-[5px] bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60";

type Props =
  | { mode: "create"; schoolId: string }
  | { mode: "reset"; membershipId: string; teacherEmail: string };

export function TeacherForm(props: Props) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const label =
    props.mode === "create"
      ? "Tambah guru"
      : `Reset kata sandi ${props.teacherEmail}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage("");
    setFailed(false);

    startTransition(async () => {
      try {
        if (props.mode === "create") {
          await createTeacher({
            name: String(data.get("name") ?? ""),
            email: String(data.get("email") ?? ""),
            temporaryPassword: String(data.get("password") ?? ""),
            schoolId: props.schoolId,
          });
        } else {
          await resetTeacherPassword({
            membershipId: props.membershipId,
            newPassword: String(data.get("password") ?? ""),
          });
        }
        form.reset();
        setMessage(
          props.mode === "create"
            ? "Akun guru berhasil dibuat."
            : "Kata sandi berhasil direset. Sesi lama telah diakhiri.",
        );
      } catch {
        setFailed(true);
        setMessage(
          "Gagal menyimpan. Periksa data dan pastikan akses Anda masih aktif.",
        );
      }
    });
  }

  return (
    <form aria-label={label} className="space-y-4" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        {props.mode === "create" && (
          <>
            <label className="block text-sm font-medium" htmlFor={`${id}-name`}>
              Nama guru
              <input
                id={`${id}-name`}
                className={fieldClass}
                name="name"
                required
                maxLength={120}
                autoComplete="name"
              />
            </label>
            <label className="block text-sm font-medium" htmlFor={`${id}-email`}>
              Email guru
              <input
                id={`${id}-email`}
                className={fieldClass}
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
              />
            </label>
          </>
        )}
        <label className="block text-sm font-medium" htmlFor={`${id}-password`}>
          {props.mode === "create" ? "Kata sandi sementara" : "Kata sandi baru"}
          <input
            id={`${id}-password`}
            className={fieldClass}
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={72}
            autoComplete="new-password"
            aria-describedby={`${id}-password-hint`}
          />
        </label>
        <p id={`${id}-password-hint`} className="text-xs text-slate-500">
          Minimal 12 karakter, maksimal 72 byte. Bagikan secara pribadi kepada guru.
        </p>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending
            ? "Menyimpan…"
            : props.mode === "create"
              ? "Simpan guru"
              : "Reset kata sandi"}
        </button>
      </fieldset>
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={`text-sm ${failed ? "text-red-700" : "text-emerald-700"}`}
        >
          {message}
        </p>
      )}
    </form>
  );
}
