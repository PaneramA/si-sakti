"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { z } from "zod";

const authClient = createAuthClient();

const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

export function LoginForm() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const formData = new FormData(event.currentTarget);
    const parsed = loginSchema.safeParse({
      identifier: formData.get("identifier"),
      password: formData.get("password"),
    });

    if (!parsed.success) {
      setErrorMessage("Email dan kata sandi wajib diisi.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.signIn.email({
        email: parsed.data.identifier,
        password: parsed.data.password,
      });

      if (result.error) {
        setErrorMessage(
          result.error.status === 429
            ? "Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi."
            : "Email atau kata sandi tidak sesuai.",
        );
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage(
        "Tidak dapat menghubungi server. Silakan coba beberapa saat lagi.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <div>
        <label
          className="mb-1.5 block text-sm font-semibold text-slate-800"
          htmlFor="identifier"
        >
          Email
        </label>
        <input
          autoComplete="username"
          className="min-h-11 w-full rounded-xl border border-stone-300 bg-[#FAF8F5]/60 px-3.5 py-2.5 text-slate-900 outline-none transition placeholder:text-stone-400 focus:border-[#0F5C58] focus:bg-white focus:ring-3 focus:ring-teal-500/15"
          id="identifier"
          name="identifier"
          placeholder="nama@sekolah.test"
          type="email"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label
            className="block text-sm font-semibold text-slate-800"
            htmlFor="password"
          >
            Kata sandi
          </label>
          <button
            className="text-xs font-semibold text-[#0F5C58] hover:underline"
            onClick={() => setShowPassword((value) => !value)}
            type="button"
          >
            {showPassword ? "Sembunyikan" : "Tampilkan"}
          </button>
        </div>
        <input
          autoComplete="current-password"
          className="min-h-11 w-full rounded-xl border border-stone-300 bg-[#FAF8F5]/60 px-3.5 py-2.5 text-slate-900 outline-none transition placeholder:text-stone-400 focus:border-[#0F5C58] focus:bg-white focus:ring-3 focus:ring-teal-500/15"
          id="password"
          name="password"
          placeholder="Masukkan kata sandi"
          type={showPassword ? "text" : "password"}
        />
      </div>

      {errorMessage ? (
        <p
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
          role="alert"
        >
          {errorMessage}
        </p>
      ) : null}

      <button
        className="min-h-12 w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#0F5C58] to-[#17857E] px-4 py-3 text-sm font-bold text-white shadow-md shadow-teal-900/15 transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isSubmitting}
        type="submit"
      >
        {isSubmitting ? "Memproses…" : "Masuk ke Dashboard"}
      </button>
    </form>
  );
}
