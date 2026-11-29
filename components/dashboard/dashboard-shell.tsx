import Link from "next/link";
import type { ReactNode } from "react";

import { LogoutButton } from "../auth/logout-button";

type NavigationItem = {
  href?: string;
  label: string;
};

function NavigationEntry({ item, mobile = false }: { item: NavigationItem; mobile?: boolean }) {
  const className = mobile
    ? "block max-w-24 px-2 py-2 text-center text-xs font-semibold text-blue-700"
    : "block rounded-[5px] px-3 py-2 text-sm font-medium text-blue-50 transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  if (item.href) return <Link className={className} href={item.href}>{item.label}</Link>;
  return (
    <span aria-disabled="true" className={`${className} cursor-not-allowed opacity-65`}>
      {item.label}<span className="block text-[10px] font-normal">Belum tersedia</span>
    </span>
  );
}

export function DashboardShell({
  title,
  navigation,
  children,
}: {
  title: string;
  navigation: NavigationItem[];
  children: ReactNode;
}) {
  const primaryMobileItems = navigation.slice(0, 3);
  const overflowMobileItems = navigation.slice(3);

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      <aside data-print-hidden className="fixed inset-y-0 hidden w-64 flex-col bg-gradient-to-b from-blue-700 to-blue-950 p-6 text-white md:flex">
        <p className="text-sm font-semibold tracking-wide text-blue-100">Aplikasi Sekolah</p>
        <p className="mt-2 text-xl font-bold">{title}</p>
        <nav aria-label="Navigasi utama" className="mt-10 space-y-2">
          {navigation.map((item) => (
            <NavigationEntry item={item} key={item.label} />
          ))}
        </nav>
        <LogoutButton className="mt-auto rounded-[5px] border border-blue-300/60 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-white/15" />
      </aside>

      <header data-print-hidden className="sticky top-0 z-10 flex min-h-14 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden">
        <p className="text-sm font-bold text-blue-800">{title}</p>
        <LogoutButton className="rounded-[5px] px-3 py-2 text-xs font-semibold text-blue-700" />
      </header>

      <main className="min-w-0 pb-20 md:ml-64 md:pb-0">{children}</main>

      <nav
        data-print-hidden
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-20 flex min-h-16 items-center justify-around border-t border-slate-200 bg-white px-2 shadow-[0_-2px_10px_rgb(15_23_42/0.08)] md:hidden"
      >
        {primaryMobileItems.map((item) => (
          <NavigationEntry item={item} key={item.label} mobile />
        ))}
        {overflowMobileItems.length > 0 ? (
          <details className="relative">
            <summary className="cursor-pointer list-none px-2 py-2 text-xs font-semibold text-blue-700">
              Menu
            </summary>
            <div className="absolute bottom-11 right-0 w-44 rounded-[5px] border border-slate-200 bg-white p-2 shadow-lg">
              {overflowMobileItems.map((item) => (
                item.href ? (
                  <Link className="block rounded-[4px] px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50" href={item.href} key={item.label}>{item.label}</Link>
                ) : (
                  <span aria-disabled="true" className="block cursor-not-allowed rounded-[4px] px-3 py-2 text-sm text-slate-400" key={item.label}>{item.label} · Belum tersedia</span>
                )
              ))}
            </div>
          </details>
        ) : null}
      </nav>
    </div>
  );
}
