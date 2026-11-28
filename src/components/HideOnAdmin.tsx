"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The admin area has its own chrome; hide the shop's nav, footer and tab bar there. */
export function HideOnAdmin({ children }: { children: ReactNode }) {
  return usePathname().startsWith("/admin") ? null : <>{children}</>;
}
