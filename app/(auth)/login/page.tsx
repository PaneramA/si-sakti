import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10">
      <section className="w-full max-w-md rounded-lg border border-blue-100 bg-white p-6 shadow-lg shadow-blue-100/60 sm:p-8">
        <div className="mb-7">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.16em] text-blue-600">
            Aplikasi Sekolah
          </p>
          <h1 className="text-2xl font-bold text-slate-900">
            Selamat datang kembali
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Masuk dengan akun sekolah untuk melanjutkan.
          </p>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
