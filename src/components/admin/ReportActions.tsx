"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { resolveReport } from "@/app/admin/actions";

export function ReportActions({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");

  const run = (action: "dismiss" | "unlist") =>
    start(async () => {
      if (action === "unlist" && !confirm("Take this listing down and close every open report on it? The seller is notified.")) return;
      const r = await resolveReport(id, action, note);
      if (r.ok) toast.success(action === "unlist" ? "Listing taken down." : "Report dismissed.");
      else toast.error(r.error);
    });

  return (
    <div className="flex min-w-56 flex-col gap-2">
      <input
        className="field h-9 text-xs"
        placeholder="Note to seller (optional)"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        aria-label="Note to seller"
      />
      <div className="flex gap-2">
        <button disabled={pending} onClick={() => run("unlist")} className="h-8 rounded-full bg-rust px-3 text-xs font-medium text-white disabled:opacity-50">
          Take down
        </button>
        <button disabled={pending} onClick={() => run("dismiss")} className="h-8 rounded-full border border-line bg-white px-3 text-xs font-medium disabled:opacity-50">
          Dismiss
        </button>
      </div>
    </div>
  );
}
