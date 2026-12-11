"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateTicket } from "@/app/admin/actions";
import { PRIORITIES, STATUS_LABEL, TICKET_STATUSES } from "@/lib/support";

/** Status, priority, owner and resolution for one help request. */
export function TicketControls({
  ticketId,
  status,
  priority,
  assignedToMe,
  assigned,
  resolution,
}: {
  ticketId: string;
  status: string;
  priority: string;
  assignedToMe: boolean;
  assigned: boolean;
  resolution: string | null;
}) {
  const router = useRouter();
  const [nextStatus, setNextStatus] = useState(status);
  const [nextPriority, setNextPriority] = useState(priority);
  const [note, setNote] = useState(resolution ?? "");
  const [pending, start] = useTransition();

  const run = (input: Parameters<typeof updateTicket>[0], ok: string) =>
    start(async () => {
      const r = await updateTicket(input);
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok);
      router.refresh();
    });

  const resolving = nextStatus === "resolved" || nextStatus === "closed";

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {assignedToMe ? (
          <button disabled={pending} onClick={() => run({ ticketId, assign: "none" }, "Unassigned")} className="h-9 rounded-full border border-line px-4 hover:bg-cream">
            Unassign me
          </button>
        ) : (
          <button disabled={pending} onClick={() => run({ ticketId, assign: "me", status: status === "open" ? "in_progress" : undefined }, "Assigned to you")} className="h-9 rounded-full bg-ink px-4 text-paper">
            {assigned ? "Take over" : "Assign to me"}
          </button>
        )}
      </div>

      <label className="block">
        <span className="label">Status</span>
        <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className="field mt-1 w-full">
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Priority</span>
        <select value={nextPriority} onChange={(e) => setNextPriority(e.target.value)} className="field mt-1 w-full capitalize">
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Resolution {resolving ? "(required, the customer sees this)" : "(shown to the customer)"}</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} className="field mt-1 w-full" placeholder="e.g. Picked up and refunded ₹249 to UPI on 12 Dec." />
      </label>
      <button
        disabled={pending || (nextStatus === status && nextPriority === priority && note === (resolution ?? ""))}
        onClick={() =>
          run(
            {
              ticketId,
              status: nextStatus !== status ? nextStatus : undefined,
              priority: nextPriority !== priority ? nextPriority : undefined,
              resolution: note !== (resolution ?? "") || resolving ? note : undefined,
            },
            "Saved",
          )
        }
        className="h-10 w-full rounded-full bg-honey font-medium disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}
