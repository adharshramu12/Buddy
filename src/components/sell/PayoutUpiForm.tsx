"use client";

import { useActionState } from "react";
import { savePayoutUpi } from "@/app/actions";
import { Button } from "../ui";

export function PayoutUpiForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(savePayoutUpi, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-60 flex-1">
        <span className="label">Your UPI ID for payouts</span>
        <input name="upi" defaultValue={current ?? ""} placeholder="yourname@okaxis" className="field" autoComplete="off" spellCheck={false} />
      </label>
      <Button disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      {state?.ok && <p className="w-full text-sm text-moss">Saved. Only you and the Book Bee team can see it.</p>}
      {state && !state.ok && <p className="w-full text-sm text-rust">{state.error}</p>}
    </form>
  );
}
