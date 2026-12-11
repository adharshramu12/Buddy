"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useSyncExternalStore, useTransition } from "react";
import clsx from "clsx";
import { useCart } from "@/lib/cart";
import { computeTotals } from "@/lib/pricing";
import type { PlatformSettings } from "@/lib/types";
import { placeOrder } from "@/app/actions";
import { AddressForm } from "../account/AddressForm";
import { Button, ButtonLink } from "../ui";
import { PlusIcon, TruckIcon } from "../Icons";
import { Summary } from "./Summary";

export interface AddressRow {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  pincode: string;
  is_default: boolean;
}

type Method = "upi" | "card" | "netbanking" | "cod";

// Online methods are modelled end-to-end in the database (payments table + confirm_payment webhook RPC)
// but stay switched off until a payment provider (e.g. Razorpay) is connected.
const ONLINE_ENABLED = process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === "on";

const METHODS: { id: Method; label: string; note: string; online: boolean }[] = [
  { id: "cod", label: "Pay on delivery", note: "Cash or UPI to the Book Bee courier at your door.", online: false },
  { id: "upi", label: "UPI", note: "GPay, PhonePe, Paytm and any UPI app.", online: true },
  { id: "card", label: "Debit or credit card", note: "Visa, Mastercard, RuPay.", online: true },
  { id: "netbanking", label: "Net banking", note: "All major Indian banks.", online: true },
];

const noop = () => () => {};

export function CheckoutForm({ addresses, settings }: { addresses: AddressRow[]; settings: PlatformSettings }) {
  const router = useRouter();
  const { lines, clear } = useCart();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const [addressId, setAddressId] = useState(addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id ?? "");
  const [adding, setAdding] = useState(addresses.length === 0);
  const [method, setMethod] = useState<Method>("cod");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const onSaved = useCallback(
    (id: string) => {
      setAddressId(id);
      setAdding(false);
      router.refresh();
    },
    [router],
  );

  if (!hydrated) return <div className="h-64" />;
  if (!lines.length)
    return (
      <div className="dashed rounded-3xl py-24 text-center">
        <p className="display text-3xl">Nothing to check out.</p>
        <ButtonLink href="/explore" className="mt-8">
          Explore books
        </ButtonLink>
      </div>
    );

  const t = computeTotals(lines, settings);
  const hasRental = lines.some((l) => l.kind === "rent");

  const submit = () => {
    setError(null);
    start(async () => {
      const res = await placeOrder({ lines: lines.map((l) => ({ listingId: l.listingId, kind: l.kind })), addressId, method });
      if (!res.ok) return setError(res.error);
      clear();
      router.push(`/orders/${res.data}?placed=1`);
    });
  };

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
      <div className="space-y-14">
        <section>
          <Step n={1} title="Where should we deliver?" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {addresses.map((a) => (
              <button
                key={a.id}
                onClick={() => setAddressId(a.id)}
                className={clsx(
                  "rounded-2xl border bg-white p-5 text-left text-sm transition",
                  addressId === a.id ? "border-ink ring-4 ring-honey/20" : "border-line hover:border-ink/30",
                )}
              >
                <p className="font-medium">
                  {a.label} <span className="font-normal text-mute">· {a.recipient}</span>
                </p>
                <p className="mt-1.5 leading-relaxed text-ink-soft">
                  {a.line1}
                  {a.line2 ? `, ${a.line2}` : ""}, {a.city} {a.pincode}
                </p>
                <p className="mt-1 text-mute">{a.phone}</p>
              </button>
            ))}
            {!adding && (
              <button onClick={() => setAdding(true)} className="dashed grid min-h-28 place-items-center rounded-2xl text-sm text-ink-soft hover:text-ink">
                <span className="flex items-center gap-2">
                  <PlusIcon width={16} height={16} /> New address
                </span>
              </button>
            )}
          </div>
          {adding && (
            <div className="card mt-4 p-6">
              <AddressForm onSaved={onSaved} onCancel={addresses.length ? () => setAdding(false) : undefined} />
            </div>
          )}
          <p className="mt-4 flex items-center gap-2 text-sm text-mute">
            <TruckIcon width={16} height={16} /> Book Bee delivers across Vijayawada in 2–3 days.
          </p>
        </section>

        <section>
          <Step n={2} title="How would you like to pay?" />
          <div className="mt-6 grid gap-3">
            {METHODS.map((m) => {
              const disabled = m.online && !ONLINE_ENABLED;
              return (
                <label
                  key={m.id}
                  className={clsx(
                    "flex items-start gap-4 rounded-2xl border bg-white p-5 transition",
                    disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                    method === m.id ? "border-ink ring-4 ring-honey/20" : "border-line",
                  )}
                >
                  <input type="radio" name="method" disabled={disabled} checked={method === m.id} onChange={() => setMethod(m.id)} className="mt-1 h-4 w-4 accent-[#1c1c1a]" />
                  <span className="flex-1">
                    <span className="flex items-center gap-2 font-medium">
                      {m.label}
                      {disabled && <span className="rounded-full bg-cream px-2 py-0.5 text-[0.65rem] font-medium text-ink-soft">Coming soon</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-mute">{m.note}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        {hasRental && (
          <section className="rounded-3xl bg-cream/70 p-6 text-sm leading-relaxed text-ink-soft">
            <p className="font-medium text-ink">About your rental</p>
            <p className="mt-2">
              The rental period starts on the day the book is delivered. Before the due date, request a return from your Library and we&rsquo;ll collect it.
              Your deposit is refunded once we&rsquo;ve inspected the book against the condition it left with. Any deduction for damage is itemised.
            </p>
          </section>
        )}
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Summary t={t} freeOver={settings.freeDeliveryOver}>
          {error && <p className="mt-4 rounded-xl bg-rust/10 px-3 py-2.5 text-sm text-rust">{error}</p>}
          <Button className="mt-6 w-full" disabled={pending || !addressId} onClick={submit}>
            {pending ? "Placing order…" : method === "cod" ? "Place order" : "Pay and place order"}
          </Button>
          <p className="mt-3 text-center text-xs leading-relaxed text-mute">
            Final amounts are recalculated by Book Bee when you place the order. By placing it you agree to our{" "}
            <a href="/legal/terms" target="_blank" className="underline underline-offset-2">Terms</a> and{" "}
            <a href="/legal/refunds" target="_blank" className="underline underline-offset-2">Refunds &amp; rentals policy</a>.
          </p>
        </Summary>
      </div>
    </div>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sm font-medium text-paper">{n}</span>
      <h2 className="text-xl font-medium">{title}</h2>
    </div>
  );
}
