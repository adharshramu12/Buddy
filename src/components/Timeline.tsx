import clsx from "clsx";
import { fmtDate } from "@/lib/pricing";

export interface TimelineStep {
  label: string;
  note?: string;
  at?: string | null;
  done: boolean;
}

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-4 pb-7 last:pb-0">
          {i < steps.length - 1 && <span className={clsx("absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-px", s.done ? "bg-moss" : "bg-line")} />}
          <span
            className={clsx(
              "relative mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2",
              s.done ? "border-moss bg-moss" : i === current ? "border-honey bg-butter" : "border-line bg-white",
            )}
          >
            {s.done && <span className="h-2 w-2 rounded-full bg-paper" />}
            {i === current && <span className="absolute inset-0 animate-ping rounded-full bg-honey/30" />}
          </span>
          <div>
            <p className={clsx("text-sm font-medium", !s.done && i !== current && "text-mute")}>{s.label}</p>
            {(s.note || s.at) && (
              <p className="mt-0.5 text-xs text-mute">
                {s.note}
                {s.note && s.at ? " · " : ""}
                {s.at ? fmtDate(s.at) : ""}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
