"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteAccount, deleteAddress, markNotificationsRead, updateProfile } from "@/app/actions";
import { useCart } from "@/lib/cart";
import { AddressForm } from "./AddressForm";
import { Button } from "../ui";
import { PlusIcon } from "../Icons";

export function ProfileForm({ name, phone, city, email }: { name: string; phone: string; city: string; email: string }) {
  const [state, action, pending] = useActionState(updateProfile, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <label>
        <span className="label">Name</span>
        <input className="field" name="display_name" defaultValue={name} />
      </label>
      <label>
        <span className="label">Email</span>
        <input className="field bg-cream/50" value={email} disabled />
      </label>
      <label>
        <span className="label">Phone</span>
        <input className="field" name="phone" defaultValue={phone} inputMode="tel" />
      </label>
      <label>
        <span className="label">City</span>
        <input className="field" name="city" defaultValue={city} />
      </label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
        {state?.ok && <span className="text-sm text-moss">Saved.</span>}
        {state && !state.ok && <span className="text-sm text-rust">{state.error}</span>}
      </div>
    </form>
  );
}

export function AddAddress() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="dashed flex min-h-32 w-full items-center justify-center gap-2 rounded-2xl text-sm text-ink-soft hover:text-ink">
        <PlusIcon width={16} height={16} /> Add an address
      </button>
    );
  return (
    <div className="card p-6 sm:col-span-2">
      <AddressForm
        onSaved={() => {
          setOpen(false);
          router.refresh();
        }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

export function DeleteAddress({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button disabled={pending} onClick={() => start(() => deleteAddress(id))} className="text-xs text-mute hover:text-rust">
      {pending ? "Removing…" : "Remove"}
    </button>
  );
}

export function MarkRead() {
  const [pending, start] = useTransition();
  return (
    <button disabled={pending} onClick={() => start(() => markNotificationsRead())} className="text-sm text-ink-soft underline underline-offset-4 hover:text-ink">
      Mark all read
    </button>
  );
}

/** Right of access + right to erasure (DPDP Act 2023). */
export function PrivacyControls() {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const clearCart = useCart((s) => s.clear);
  const router = useRouter();

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="font-medium">Download your data</p>
          <p className="text-sm text-ink-soft">Your profile, addresses, orders, listings, rentals and reviews as one file.</p>
        </div>
        <a href="/api/account/export" download className="inline-flex h-11 items-center rounded-full border border-honey/70 bg-white px-5 text-sm font-medium hover:border-honey-deep">
          Download (JSON)
        </a>
      </div>

      <div className="rounded-2xl border border-rust/30 bg-white/60 p-6">
        <p className="font-medium">Delete your account</p>
        <p className="mt-1 text-sm text-ink-soft">
          We wipe your name, phone, addresses and payout details, withdraw your listings and switch off sign-in. Past orders stay in our
          records (without your details) because the law requires us to keep them. This can&rsquo;t be undone.
        </p>
        {!confirming ? (
          <button onClick={() => setConfirming(true)} className="mt-4 text-sm font-medium text-rust underline underline-offset-4">
            Delete my account…
          </button>
        ) : (
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              start(async () => {
                const r = await deleteAccount(typed);
                if (!r.ok) return setError(r.error);
                clearCart();
                toast.success("Your account has been deleted.");
                router.replace("/");
                router.refresh();
              });
            }}
          >
            <label className="min-w-48 flex-1">
              <span className="label">Type DELETE to confirm</span>
              <input className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" aria-invalid={!!error} />
            </label>
            <button
              disabled={pending || typed.trim().toUpperCase() !== "DELETE"}
              className="h-11 rounded-full bg-rust px-5 text-sm font-medium text-white disabled:opacity-40"
            >
              {pending ? "Deleting…" : "Delete permanently"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="h-11 px-3 text-sm text-ink-soft">
              Cancel
            </button>
            {error && (
              <p role="alert" className="w-full text-sm text-rust">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
