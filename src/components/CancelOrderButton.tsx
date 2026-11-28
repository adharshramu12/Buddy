"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelOrder } from "@/app/actions";
import { Button } from "./ui";

/** Two-step cancel: first tap asks, second tap confirms. */
export function CancelOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  if (!asking)
    return (
      <Button variant="ghost" className="w-full text-ink-soft" onClick={() => setAsking(true)}>
        Cancel order
      </Button>
    );

  return (
    <div className="rounded-2xl border border-dashed border-rust/40 bg-rust/5 p-4 text-sm">
      <p className="font-medium">Cancel this order?</p>
      <p className="mt-1 text-ink-soft">The books go back on the shelf and any deposit is released.</p>
      <div className="mt-3 flex gap-2">
        <Button
          variant="dark"
          className="h-10 flex-1"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await cancelOrder(orderId);
              if (!r.ok) {
                toast.error(r.error);
                setAsking(false);
                return;
              }
              toast("Order cancelled");
              router.refresh();
            })
          }
        >
          {pending ? "Cancelling…" : "Yes, cancel"}
        </Button>
        <Button variant="secondary" className="h-10 flex-1" onClick={() => setAsking(false)}>
          Keep it
        </Button>
      </div>
    </div>
  );
}
