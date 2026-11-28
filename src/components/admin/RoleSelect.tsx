"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { setUserRole } from "@/app/admin/actions";

export function RoleSelect({ userId, role, disabled }: { userId: string; role: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Role"
      defaultValue={role}
      disabled={disabled || pending}
      onChange={(e) => {
        const next = e.target.value as "customer" | "verifier" | "admin";
        start(async () => {
          const r = await setUserRole(userId, next);
          if (r.ok) toast(`Role changed to ${next}`);
          else {
            toast.error(r.error);
            e.target.value = role;
          }
        });
      }}
      className="h-8 rounded-lg border border-line bg-white px-2 text-sm disabled:opacity-60"
    >
      <option value="customer">Customer</option>
      <option value="verifier">Verifier</option>
      <option value="admin">Admin</option>
    </select>
  );
}
