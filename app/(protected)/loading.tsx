export default function ProtectedLoading() {
  return (
    <div className="w-full space-y-5 px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="animate-pulse space-y-5">
        <div className="h-28 rounded-2xl bg-stone-200/75 sm:h-32" />
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="h-28 rounded-xl border border-stone-200/70 bg-white" />
          <div className="h-28 rounded-xl border border-stone-200/70 bg-white" />
          <div className="h-28 rounded-xl border border-stone-200/70 bg-white" />
          <div className="h-28 rounded-xl border border-stone-200/70 bg-white" />
        </div>
        <div className="h-56 rounded-2xl border border-stone-200/70 bg-white" />
      </div>
    </div>
  );
}
