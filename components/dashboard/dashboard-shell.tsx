"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import type { NavIconKey, NavigationItem } from "../../lib/core/navigation";
import { LogoutButton } from "../auth/logout-button";
import {
  DashboardIcon,
  FinanceIcon,
  InventoryIcon,
  RphIcon,
  SchoolBrandIcon,
  SettingsIcon,
  StudentsIcon,
  UsersIcon,
} from "../ui/icons";

function NavIcon({ icon, className }: { icon?: NavIconKey; className?: string }) {
  if (icon === "students") return <StudentsIcon className={className} />;
  if (icon === "rph") return <RphIcon className={className} />;
  if (icon === "finance") return <FinanceIcon className={className} />;
  if (icon === "inventory") return <InventoryIcon className={className} />;
  if (icon === "users") return <UsersIcon className={className} />;
  if (icon === "schools") return <SchoolBrandIcon className={className} />;
  if (icon === "settings") return <SettingsIcon className={className} />;
  return <DashboardIcon className={className} />;
}

function isRouteActive(pathname: string, href?: string): boolean {
  if (!href || href.startsWith("#")) return false;
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavigationEntry({
  item,
  mobile = false,
  active = false,
}: {
  item: NavigationItem;
  mobile?: boolean;
  active?: boolean;
}) {
  if (mobile) {
    const mobileClass = active
      ? "flex flex-col items-center gap-1 rounded-xl bg-teal-50 px-2.5 py-1.5 text-[11px] font-bold text-[#0F5C58]"
      : "flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-stone-600 transition hover:text-[#0F5C58]";

    if (item.href) {
      return (
        <Link className={mobileClass} href={item.href} prefetch={false}>
          <NavIcon className="size-4" icon={item.icon} />
          <span className="max-w-20 truncate">{item.label}</span>
        </Link>
      );
    }
    return (
      <span aria-disabled="true" className="flex cursor-not-allowed flex-col items-center gap-1 px-2 py-1.5 text-[11px] text-stone-400">
        <NavIcon className="size-4" icon={item.icon} />
        <span>{item.label}</span>
      </span>
    );
  }

  const desktopClass = active
    ? "flex items-center gap-3 rounded-xl bg-white/15 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm ring-1 ring-white/20 transition"
    : "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-teal-100/85 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  if (item.href) {
    return (
      <Link className={desktopClass} href={item.href} prefetch={false}>
        <NavIcon className="size-[18px] shrink-0 opacity-90" icon={item.icon} />
        <span>{item.label}</span>
      </Link>
    );
  }

  return (
    <span aria-disabled="true" className={`${desktopClass} cursor-not-allowed opacity-55`}>
      <NavIcon className="size-[18px] shrink-0" icon={item.icon} />
      <span>{item.label}</span>
    </span>
  );
}

export function DashboardShell({
  title,
  logoFileId,
  subtitle,
  navigation,
  hasSessionCache = true,
  children,
}: {
  title: string;
  logoFileId?: string | null;
  subtitle?: string;
  navigation: NavigationItem[];
  hasSessionCache?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const primaryMobileItems = navigation.slice(0, 3);
  const overflowMobileItems = navigation.slice(3);
  const logoSrc = logoFileId ? `/api/files/${encodeURIComponent(logoFileId)}` : null;

  useEffect(() => {
    const refreshSessionCache = () => {
      if (document.visibilityState === "hidden") return;
      void fetch("/api/auth/get-session", {
        credentials: "same-origin",
        cache: "no-store",
      }).catch(() => undefined);
    };

    let lastHiddenAt = 0;
    if (!hasSessionCache) {
      refreshSessionCache();
    }

    const intervalId = window.setInterval(refreshSessionCache, 62_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        lastHiddenAt = Date.now();
      } else if (lastHiddenAt > 0 && Date.now() - lastHiddenAt >= 60_000) {
        lastHiddenAt = 0;
        refreshSessionCache();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [hasSessionCache]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FAF8F5] text-slate-900">
      <aside
        data-print-hidden
        className="fixed inset-y-0 left-0 z-30 hidden w-68 flex-col border-r border-teal-950/20 bg-gradient-to-b from-[#0F4C49] via-[#0B3937] to-[#082928] p-5 text-white md:flex"
      >
        <Link className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/5" href="/dashboard" prefetch={false}>
          {logoSrc ? (
            // Authenticated /api/files endpoint requires native <img>.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={`Logo ${title}`}
              className="size-10 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm"
              src={logoSrc}
            />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-400 text-slate-950 shadow-sm">
              <SchoolBrandIcon className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-amber-300">
              SI-SAKTI
            </p>
            <p className="truncate text-base font-bold text-white">{title}</p>
          </div>
        </Link>
        <p className="mt-2 px-1.5 text-[11px] leading-relaxed text-teal-100/75">
          Sistem Informasi Sekolah Aktif, Kreatif, dan Terintegrasi
        </p>

        {subtitle && (
          <p className="mt-3 rounded-lg bg-white/8 px-3 py-2 text-xs font-medium text-teal-100/90 ring-1 ring-white/10">
            {subtitle}
          </p>
        )}

        <nav aria-label="Navigasi utama" className="mt-7 flex-1 space-y-1.5 overflow-y-auto">
          {navigation.map((item) => (
            <NavigationEntry
              active={isRouteActive(pathname, item.href)}
              item={item}
              key={item.label}
            />
          ))}
        </nav>

        <div className="mt-4 border-t border-white/10 pt-4">
          <LogoutButton className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-left text-sm font-semibold text-teal-50 transition hover:bg-white/15" />
        </div>
      </aside>

      <header
        data-print-hidden
        className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-stone-200/80 bg-[#FAF8F5]/95 px-4 backdrop-blur-md md:hidden"
      >
        <Link className="flex min-w-0 items-center gap-2.5" href="/dashboard" prefetch={false}>
          {logoSrc ? (
            // Authenticated /api/files endpoint requires native <img>.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={`Logo ${title}`}
              className="size-8 shrink-0 rounded-lg border border-stone-200 bg-white object-contain p-0.5 shadow-xs"
              src={logoSrc}
            />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#0F5C58] text-white shadow-xs">
              <SchoolBrandIcon className="size-4" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#0F5C58]">
              SI-SAKTI
            </p>
            <p className="truncate text-sm font-bold leading-tight text-slate-900">{title}</p>
          </div>
        </Link>
        <LogoutButton className="shrink-0 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-stone-50" />
      </header>

      <main className="min-w-0 pb-36 md:ml-68 md:pb-8">{children}</main>

      <nav
        data-print-hidden
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-30 flex min-h-16 items-center justify-around border-t border-stone-200/90 bg-white/95 px-2 py-1 shadow-[0_-6px_20px_-8px_rgba(15,23,42,0.12)] backdrop-blur-md md:hidden"
      >
        {primaryMobileItems.map((item) => (
          <NavigationEntry
            active={isRouteActive(pathname, item.href)}
            item={item}
            key={item.label}
            mobile
          />
        ))}
        {overflowMobileItems.length > 0 ? (
          <details className="static">
            <summary className="flex cursor-pointer list-none flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-semibold text-[#0F5C58]">
              <span className="grid size-4 place-items-center text-base leading-none">•••</span>
              <span>Menu</span>
            </summary>
            <div className="animate-enter fixed inset-x-3 bottom-[4.5rem] z-40 rounded-3xl border border-stone-200 bg-white p-3 shadow-2xl">
              <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Menu SI-SAKTI
              </p>
              <div className="grid grid-cols-2 gap-2">
                {overflowMobileItems.map((item) =>
                  item.href ? (
                    <Link
                      className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-sm font-semibold transition ${
                        isRouteActive(pathname, item.href)
                          ? "border-teal-200 bg-teal-50 text-[#0F5C58]"
                          : "border-stone-200/80 bg-[#FAF8F5]/75 text-slate-700 hover:bg-stone-100"
                      }`}
                      href={item.href}
                      key={item.label}
                      prefetch={false}
                    >
                      <NavIcon className="size-4 shrink-0 text-[#0F5C58]" icon={item.icon} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      className="block cursor-not-allowed rounded-2xl border border-stone-100 px-3 py-3 text-sm text-stone-400"
                      key={item.label}
                    >
                      {item.label}
                    </span>
                  ),
                )}
              </div>
            </div>
          </details>
        ) : null}
      </nav>
    </div>
  );
}
