"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const authClient = createAuthClient();

export function LogoutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setPending(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError("Gagal keluar. Silakan coba lagi.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setError("Gagal keluar. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        className={className}
        disabled={pending}
        onClick={logout}
        type="button"
      >
        {pending ? "Keluar…" : "Keluar"}
      </button>
      {error ? <p className="mt-1 text-xs text-red-200" role="alert">{error}</p> : null}
    </div>
  );
}
