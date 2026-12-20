"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import {
  changeOwnPasswordAction,
  saveOwnProfileAction,
} from "../../app/(protected)/school/settings/actions";
import { FormFeedback, type FeedbackState } from "../ui/form-feedback";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

export function AccountSettingsForm({
  user,
}: {
  user: {
    name: string;
    email: string;
  };
}) {
  const id = useId();
  const [name, setName] = useState(user.name);
  const [profilePending, startProfileTransition] = useTransition();
  const [profileFeedback, setProfileFeedback] = useState<FeedbackState>({
    message: "",
    failed: false,
  });

  const [passwordPending, startPasswordTransition] = useTransition();
  const [passwordFeedback, setPasswordFeedback] = useState<FeedbackState>({
    message: "",
    failed: false,
  });

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileFeedback({ message: "", failed: false });

    startProfileTransition(async () => {
      try {
        const result = await saveOwnProfileAction({ name });
        if (!result.ok) {
          setProfileFeedback({ message: result.message, failed: true });
          return;
        }
        setProfileFeedback({ message: result.message, failed: false });
      } catch {
        setProfileFeedback({
          message: "Nama akun gagal diperbarui.",
          failed: true,
        });
      }
    });
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPasswordFeedback({ message: "", failed: false });

    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        message: "Konfirmasi kata sandi baru tidak cocok.",
        failed: true,
      });
      return;
    }

    startPasswordTransition(async () => {
      try {
        const result = await changeOwnPasswordAction({
          currentPassword,
          newPassword,
          confirmPassword,
        });
        if (!result.ok) {
          setPasswordFeedback({ message: result.message, failed: true });
          return;
        }
        form.reset();
        setPasswordFeedback({ message: result.message, failed: false });
      } catch {
        setPasswordFeedback({
          message: "Kata sandi gagal diubah. Periksa kembali isian Anda.",
          failed: true,
        });
      }
    });
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <h3 className="text-lg font-bold text-slate-900">Profil akun saya</h3>
        <p className="mt-0.5 text-xs text-stone-600 sm:text-sm">
          Nama tampilan ini muncul di dokumen RPH dan catatan aktivitas sekolah.
        </p>

        <form
          aria-label="Profil akun saya"
          className="mt-4 space-y-4"
          onSubmit={submitProfile}
        >
          <fieldset className="min-w-0 space-y-4" disabled={profilePending}>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-email`}>
              Email masuk
              <input
                className={`${fieldClass} cursor-not-allowed opacity-70`}
                disabled
                id={`${id}-email`}
                readOnly
                type="email"
                value={user.email}
              />
            </label>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-name`}>
              Nama lengkap
              <input
                autoComplete="name"
                className={fieldClass}
                id={`${id}-name`}
                maxLength={120}
                name="name"
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
            <button className={buttonClass} disabled={profilePending} type="submit">
              {profilePending ? "Menyimpan…" : "Simpan nama akun"}
            </button>
          </fieldset>
          <FormFeedback feedback={profileFeedback} />
        </form>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <h3 className="text-lg font-bold text-slate-900">Ubah kata sandi</h3>
        <p className="mt-0.5 text-xs text-stone-600 sm:text-sm">
          Perlu memasukkan kata sandi saat ini. Minimal 12 karakter (maks. 72 byte).
        </p>

        <form
          aria-label="Ubah kata sandi akun saya"
          className="mt-4 space-y-4"
          onSubmit={submitPassword}
        >
          <fieldset className="min-w-0 space-y-4" disabled={passwordPending}>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-current-pw`}>
              Kata sandi saat ini
              <input
                autoComplete="current-password"
                className={fieldClass}
                id={`${id}-current-pw`}
                maxLength={72}
                name="currentPassword"
                required
                type="password"
              />
            </label>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-new-pw`}>
              Kata sandi baru
              <input
                autoComplete="new-password"
                className={fieldClass}
                id={`${id}-new-pw`}
                maxLength={72}
                minLength={12}
                name="newPassword"
                required
                type="password"
              />
            </label>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-confirm-pw`}>
              Konfirmasi kata sandi baru
              <input
                autoComplete="new-password"
                className={fieldClass}
                id={`${id}-confirm-pw`}
                maxLength={72}
                minLength={12}
                name="confirmPassword"
                required
                type="password"
              />
            </label>
            <button className={buttonClass} disabled={passwordPending} type="submit">
              {passwordPending ? "Menyimpan…" : "Ubah kata sandi"}
            </button>
          </fieldset>
          <FormFeedback feedback={passwordFeedback} />
        </form>
      </section>
    </div>
  );
}
