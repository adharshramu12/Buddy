"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { getBrowserClient } from "@/lib/supabase/client";
import { Button } from "../ui";

export function NewPasswordForm() {
  const router = useRouter();
  const supabase = getBrowserClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      setError(null);
      if (password.length < 8) return setError("Use at least 8 characters.");
      if (password !== confirm) return setError("The two passwords don't match.");
      const { error: e } = await supabase!.auth.updateUser({ password });
      if (e) {
        if (e.code === "same_password") return setError("That's your current password. Choose a new one.");
        if (e.code === "weak_password") return setError("That password is too easy to guess. Try a longer one.");
        return setError(e.message);
      }
      // Sign out every other device, in case someone else knew the old password.
      await supabase!.auth.signOut({ scope: "others" });
      toast("Password changed");
      router.replace("/profile");
      router.refresh();
    });

  if (!supabase) return null;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="block">
        <span className="label">New password</span>
        <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
      </label>
      <label className="block">
        <span className="label">Type it again</span>
        <input className="field" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} required />
      </label>
      {error && <p className="rounded-xl bg-rust/10 px-3 py-2.5 text-sm text-rust">{error}</p>}
      <Button className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
