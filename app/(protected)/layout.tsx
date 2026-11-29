import { requireSession } from "@/lib/auth";

export default async function ProtectedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireSession();

  return <div className="min-w-0">{children}</div>;
}
