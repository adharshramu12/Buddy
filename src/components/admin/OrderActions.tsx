"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { advanceOrder, cancelOrderAdmin } from "@/app/admin/actions";
import { Button } from "../ui";

const NEXT: Record<string, { to: "packed" | "out_for_delivery" | "delivered"; label: string }> = {
  confirmed: { to: "packed", label: "Mark packed" },
  packed: { to: "out_for_delivery", label: "Send out for delivery" },
  out_for_delivery: { to: "delivered", label: "Mark delivered" },
};

export function OrderActions({ orderId, status }: { orderId: string; status: string }) {
  const [pending, start] = useTransition();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const next = NEXT[status];

  if (status === "delivered" || status === "cancelled") return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {next && (
        <Button
          className="h-9 px-4 text-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await advanceOrder(orderId, next.to);
              if (r.ok) toast(`Order ${next.label.toLowerCase().replace("mark ", "")}`);
              else toast.error(r.error);
            })
          }
        >
          {pending ? "Saving…" : next.label}
        </Button>
      )}
      {status === "pending_payment" && <span className="text-xs text-mute">Waiting for the payment provider to confirm.</span>}
      {!cancelling ? (
        <Button variant="ghost" className="h-9 px-3 text-sm text-ink-soft" onClick={() => setCancelling(true)}>
          Cancel…
        </Button>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <input className="field h-9 w-56 py-0 text-sm" placeholder="Reason (shown to the reader)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            variant="dark"
            className="h-9 px-4 text-sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await cancelOrderAdmin(orderId, reason);
                if (r.ok) toast("Order cancelled. Books are back on the shelf.");
                else toast.error(r.error);
                setCancelling(false);
              })
            }
          >
            Confirm cancel
          </Button>
          <Button variant="ghost" className="h-9 px-3 text-sm" onClick={() => setCancelling(false)}>
            Keep
          </Button>
        </span>
      )}
    </div>
  );
}
