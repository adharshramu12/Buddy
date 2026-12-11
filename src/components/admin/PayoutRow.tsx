"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { markPayoutsPaid } from "@/app/admin/actions";
import { inr } from "@/lib/pricing";
import { Button } from "../ui";

export function MarkPaid({ itemIds, total, seller }: { itemIds: string[]; total: number; seller: string }) {
  const [ref, setRef] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="field h-10 w-56 py-0 text-sm" placeholder="UPI / bank reference (UTR)" value={ref} onChange={(e) => setRef(e.target.value)} />
      <Button
        className="h-10 px-4 text-sm"
        disabled={pending || !ref.trim()}
        onClick={() =>
          start(async () => {
            const r = await markPayoutsPaid(itemIds, ref);
            if (r.ok) toast(`Recorded ${inr(total)} paid to ${seller}`);
            else toast.error(r.error);
          })
        }
      >
        {pending ? "Saving…" : `Mark ${inr(total)} paid`}
      </Button>
    </div>
  );
}
