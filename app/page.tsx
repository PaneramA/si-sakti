import { redirect } from "next/navigation";

import { requireSession } from "@/lib/core/auth";

export default async function Home() {
  await requireSession();
  redirect("/dashboard");
}
