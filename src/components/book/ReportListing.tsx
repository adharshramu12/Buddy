"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { reportListing } from "@/app/actions";
import { REPORT_REASONS } from "@/lib/validation";
import { FlagIcon } from "../Icons";

type Reason = keyof typeof REPORT_REASONS;

/** Readers flag a listing to Book Bee staff. The seller never learns who reported it. */
export function ReportListing({ listingId, signedIn }: { listingId: string; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-xs text-mute hover:text-rust">
        <FlagIcon width={14} height={14} /> Report this listing
      </button>
    );

  if (!signedIn)
    return (
      <p className="text-sm text-ink-soft">
        <Link href={`/login?next=${encodeURIComponent(`/books/${listingId}`)}`} className="font-medium underline underline-offset-4">
          Sign in
        </Link>{" "}
        to report a listing, so our team can follow up with you.
      </p>
    );

  return (
    <form
      className="card space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await reportListing({ listingId, reason, note });
          if (!r.ok) return setError(r.error);
          toast.success("Thanks. Our team will review this listing.");
          setOpen(false);
          setReason("");
          setNote("");
        });
      }}
    >
      <fieldset>
        <legend className="label">What&rsquo;s wrong with this listing?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(Object.entries(REPORT_REASONS) as [Reason, string][]).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm has-[:checked]:border-honey-deep has-[:checked]:bg-butter/50">
              <input type="radio" name="reason" value={key} checked={reason === key} onChange={() => setReason(key)} className="accent-[#c89a1f]" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="label">Details (optional)</span>
        <textarea className="field min-h-20" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-rust">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <button disabled={pending || !reason} className="h-10 rounded-full bg-ink px-5 text-sm font-medium text-paper disabled:opacity-40">
          {pending ? "Sending…" : "Send report"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-10 px-3 text-sm text-ink-soft">
          Cancel
        </button>
      </div>
    </form>
  );
}