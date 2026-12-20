import { LoginForm } from "@/components/auth/login-form";
import {
  FinanceIcon,
  InventoryIcon,
  RphIcon,
  SchoolBrandIcon,
  StudentsIcon,
} from "@/components/ui/icons";

const highlights = [
  {
    icon: StudentsIcon,
    title: "Data Murid & Kelas",
    desc: "Penempatan rombel, wali kelas, dan kontak darurat wali.",
  },
  {
    icon: RphIcon,
    title: "Rencana Pembelajaran",
    desc: "Penyusunan RPH 5 langkah, lampiran dokumen, dan cetak PDF.",
  },
  {
    icon: FinanceIcon,
    title: "SPP & Buku Kas",
    desc: "Tagihan per murid, kuitansi cetak, dan audit koreksi void.",
  },
  {
    icon: InventoryIcon,
    title: "Inventaris Sarpras",
    desc: "Pantau kondisi sarana dan riwayat perawatan berkala.",
  },
];

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#FAF8F5] px-4 py-10 sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -left-40 size-96 rounded-full bg-teal-200/40 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 -bottom-32 size-96 rounded-full bg-amber-200/45 blur-3xl"
      />

      <div className="relative grid w-full max-w-5xl gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <section className="hidden space-y-6 pr-4 lg:block">
          <div className="inline-flex items-center gap-3 rounded-full border border-teal-200/80 bg-white/80 px-4 py-2 shadow-xs backdrop-blur-sm">
            <span className="grid size-7 place-items-center rounded-full bg-[#0F5C58] text-white">
              <SchoolBrandIcon className="size-4" />
            </span>
            <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#0F5C58]">
              SI-SAKTI
            </span>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
              SI-SAKTI
            </h1>
            <p className="text-lg font-bold tracking-tight text-[#0F5C58]">
              Sistem Informasi Sekolah Aktif, Kreatif, dan Terintegrasi
            </p>
          </div>
          <p className="max-w-xl text-base leading-relaxed text-stone-600">
            Satu ruang kerja terpadu untuk kepala sekolah, guru, bendahara, dan petugas sarana dalam mengelola kelas, RPH harian, SPP, serta inventaris.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-stone-200/80 bg-white/85 p-4 shadow-xs backdrop-blur-xs"
                >
                  <span className="grid size-9 place-items-center rounded-xl bg-teal-50 text-[#0F5C58]">
                    <Icon className="size-4" />
                  </span>
                  <h2 className="mt-3 text-sm font-bold text-slate-900">{item.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="w-full rounded-3xl border border-stone-200/90 bg-white p-6 shadow-[0_12px_40px_-16px_rgba(15,92,88,0.16)] sm:p-9">
          <div className="mb-7">
            <div className="mb-4 flex items-center gap-3 lg:hidden">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0F5C58] text-white shadow-xs">
                <SchoolBrandIcon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold tracking-wide text-[#0F5C58]">SI-SAKTI</p>
                <p className="text-[11px] leading-tight font-medium text-stone-500">
                  Sistem Informasi Sekolah Aktif, Kreatif, dan Terintegrasi
                </p>
              </div>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Selamat datang kembali
            </h1>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              Masuk dengan akun sekolah Anda untuk melanjutkan pekerjaan hari ini.
            </p>
          </div>
          <LoginForm />
        </section>
      </div>
    </main>
  );
}
