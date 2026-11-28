import type { ReactNode } from "react";
import { inr } from "@/lib/pricing";

export interface Totals {
  purchase: number;
  rentalFees: number;
  deposits: number;
  delivery: number;
  platformFee: number;
  charges: number;
  total: number;
}

/** Order maths, laid out so the deposit is never blended into the charges. */
export function Summary({ t, freeOver, children }: { t: Totals; freeOver: number; children?: ReactNode }) {
  return (
    <div className="card p-6">
      <h2 className="text-lg font-medium">Summary</h2>
      <dl className="mt-5 space-y-3 text-sm">
        {t.purchase > 0 && <Row k="Books you're buying" v={inr(t.purchase)} />}
        {t.rentalFees > 0 && <Row k="Rental fees" v={inr(t.rentalFees)} />}
        <Row k="Delivery" v={t.delivery ? inr(t.delivery) : "Free"} hint={t.delivery ? `Free over ${inr(freeOver)}` : undefined} />
        {t.platformFee > 0 && <Row k="Platform fee" v={inr(t.platformFee)} />}
        <div className="flex justify-between border-t border-line pt-3 font-medium">
          <dt>Charges</dt>
          <dd>{inr(t.charges)}</dd>
        </div>
        {t.deposits > 0 && (
          <div className="flex justify-between rounded-xl bg-sage/15 px-3 py-2.5 text-moss">
            <dt>
              Refundable deposits
              <span className="block text-xs opacity-80">Held, returned after inspection</span>
            </dt>
            <dd className="font-medium">+ {inr(t.deposits)}</dd>
          </div>
        )}
      </dl>
      <div className="mt-5 flex items-baseline justify-between border-t border-line pt-5">
        <span className="font-medium">Total payable</span>
        <span className="display text-3xl">{inr(t.total)}</span>
      </div>
      {children}
    </div>
  );
}

function Row({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink-soft">
        {k}
        {hint && <span className="block text-xs text-mute">{hint}</span>}
      </dt>
      <dd>{v}</dd>
    </div>
  );
}
