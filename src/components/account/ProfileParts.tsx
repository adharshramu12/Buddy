"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteAddress, markNotificationsRead, updateProfile } from "@/app/actions";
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
