"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SignOutButton({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const [working, setWorking] = useState(false);
  const router = useRouter();

  async function signOut() {
    setWorking(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      router.push("/auth/sign-in");
      router.refresh();
    } finally {
      setWorking(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void signOut()}
      disabled={working}
      title={compact ? (working ? "Signing out…" : "Sign out") : undefined}
      aria-label={compact ? (working ? "Signing out" : "Sign out") : undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 border-2 border-[#D02020] bg-[#FFFFFF] text-xs font-bold uppercase tracking-[0.06em] text-[#D02020] shadow-[2px_2px_0_#121212] transition hover:bg-[#D02020] hover:text-[#FFFFFF] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020] ${compact ? "w-full px-0 py-2" : "w-full px-3 py-2"} ${className}`.trim()}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
        className="h-4 w-4 shrink-0"
      >
        <path d="M6 2H2v12h4" />
        <path d="M10.5 4.5 14 8l-3.5 3.5" />
        <path d="M13.5 8H6" />
      </svg>
      {compact ? null : <span className="truncate">{working ? "Signing out…" : "Sign out"}</span>}
    </button>
  );
}
