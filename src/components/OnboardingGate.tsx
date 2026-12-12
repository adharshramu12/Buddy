"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const SKIP = ["/welcome", "/admin", "/auth", "/login", "/reset-password"];

/** Sends a brand-new account to the welcome screen once, then back where they were going. */
export function OnboardingGate() {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (SKIP.some((p) => path.startsWith(p))) return;
    router.replace(`/welcome?next=${encodeURIComponent(path)}`);
  }, [path, router]);
  return null;
}
