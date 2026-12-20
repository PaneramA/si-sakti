export default function ProtectedLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat halaman"
      className="min-h-screen bg-[#FAF8F5] px-4 py-6 sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-6xl animate-pulse space-y-5">
        <div className="space-y-2">
          <div className="h-3.5 w-24 rounded-full bg-stone-200" />
          <div className="h-7 w-56 rounded-xl bg-stone-200" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-stone-200/70" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-20 rounded-2xl border border-stone-200 bg-white p-4"
            >
              <div className="h-3 w-20 rounded bg-stone-200" />
              <div className="mt-3 h-5 w-14 rounded bg-stone-200/80" />
            </div>
          ))}
        </div>
        <div className="h-64 rounded-2xl border border-stone-200 bg-white p-5">
          <div className="h-4 w-44 rounded bg-stone-200" />
          <div className="mt-4 space-y-3">
            <div className="h-10 rounded-xl bg-stone-100" />
            <div className="h-10 rounded-xl bg-stone-100" />
            <div className="h-10 rounded-xl bg-stone-100" />
          </div>
        </div>
      </div>
    </div>
  );
}
