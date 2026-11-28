"use client";

import { useActionState, useEffect } from "react";
import { addAddress } from "@/app/actions";
import { Button } from "../ui";

export function AddressForm({ onSaved, onCancel }: { onSaved?: (id: string) => void; onCancel?: () => void }) {
  const [state, action, pending] = useActionState(addAddress, null);

  useEffect(() => {
    if (state?.ok && state.data) onSaved?.(state.data);
  }, [state, onSaved]);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field name="recipient" label="Full name" autoComplete="name" required />
      <Field name="phone" label="Mobile number" autoComplete="tel" inputMode="tel" placeholder="98xxxxxxxx" required />
      <Field name="line1" label="House, street" autoComplete="address-line1" required className="sm:col-span-2" />
      <Field name="line2" label="Area, locality" autoComplete="address-line2" />
      <Field name="landmark" label="Landmark (optional)" />
      <Field name="city" label="City" defaultValue="Vijayawada" autoComplete="address-level2" />
      <Field name="pincode" label="PIN code" inputMode="numeric" maxLength={6} placeholder="520010" autoComplete="postal-code" required />
      <Field name="label" label="Save as" placeholder="Home, Hostel, Work" />
      <label className="flex items-center gap-2 self-end pb-3 text-sm">
        <input type="checkbox" name="is_default" className="h-4 w-4 accent-[#3e5a44]" /> Make default
      </label>
      {state && !state.ok && <p className="text-sm text-rust sm:col-span-2">{state.error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <Button disabled={pending}>{pending ? "Saving…" : "Save address"}</Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function Field({ label, className, ...p }: React.ComponentProps<"input"> & { label: string }) {
  return (
    <label className={className}>
      <span className="label">{label}</span>
      <input className="field" {...p} />
    </label>
  );
}
