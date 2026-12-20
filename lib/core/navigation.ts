import type { ModuleKey } from "./permissions";

export type NavIconKey =
  | "dashboard"
  | "students"
  | "rph"
  | "finance"
  | "inventory"
  | "users"
  | "schools"
  | "settings";

export type NavigationItem = {
  href?: string;
  label: string;
  icon?: NavIconKey;
};

export const moduleLabels: Record<ModuleKey, string> = {
  DASHBOARD: "Dashboard",
  STUDENTS: "Data murid",
  RPH: "RPH",
  FINANCE: "Keuangan",
  INVENTORY: "Inventaris",
  USERS: "Pengguna",
};

export function moduleHref(
  module: ModuleKey,
  role: "PRINCIPAL" | "TEACHER",
): string | undefined {
  if (module === "DASHBOARD") return "/dashboard";
  if (module === "STUDENTS") return "/students";
  if (module === "RPH") return "/rph";
  if (module === "FINANCE") return "/finance";
  if (module === "INVENTORY") return "/inventory";
  if (module === "USERS" && role === "PRINCIPAL") return "/school/users";
  return undefined;
}

const iconMap: Record<ModuleKey, NavIconKey> = {
  DASHBOARD: "dashboard",
  STUDENTS: "students",
  RPH: "rph",
  FINANCE: "finance",
  INVENTORY: "inventory",
  USERS: "users",
};

export function buildSchoolNavigation(
  allowedModules: ModuleKey[],
  role: "PRINCIPAL" | "TEACHER",
): NavigationItem[] {
  const items: NavigationItem[] = allowedModules
    .filter((module) => module !== "USERS")
    .map((module) => ({
      label: moduleLabels[module],
      href: moduleHref(module, role),
      icon: iconMap[module],
    }));

  items.push({
    label: "Pengaturan",
    href: "/school/settings",
    icon: "settings",
  });

  return items;
}
