import { cookies } from "next/headers";

import { SchoolPageShell } from "@/components/dashboard/school-page-shell";
import { requireSession } from "@/lib/core/auth";

export default async function ProtectedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireSession();
  const cookieStore = await cookies();
  const hasSessionCache = cookieStore
    .getAll()
    .some(
      (cookie) =>
        (cookie.name.startsWith("better-auth.session_data") ||
          cookie.name.startsWith("__Secure-better-auth.session_data")) &&
        Boolean(cookie.value),
    );

  return (
    <SchoolPageShell hasSessionCache={hasSessionCache}>
      <div className="min-w-0">{children}</div>
    </SchoolPageShell>
  );
}
