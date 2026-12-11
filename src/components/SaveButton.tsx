"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { toast } from "sonner";
import { useSaved } from "@/lib/saved";
import { HeartIcon } from "./Icons";

const noop = () => () => {};

export function SaveButton({ id, title, variant = "chip", className }: { id: string; title: string; variant?: "chip" | "icon"; className?: string }) {
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const saved = useSaved((s) => s.ids.includes(id));
  const toggle = useSaved((s) => s.toggle);
  const router = useRouter();
  const on = hydrated && saved;

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from saved` : `Save ${title} for later`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const nowSaved = toggle(id);
        toast(nowSaved ? "Saved for later" : "Removed from saved", nowSaved ? { action: { label: "View", onClick: () => router.push("/saved") } } : undefined);
      }}
      className={clsx(
        "inline-flex items-center justify-center transition-colors",
        variant === "icon"
          ? "h-9 w-9 rounded-full bg-white/90 shadow-sm backdrop-blur hover:bg-white"
          : "h-10 gap-2 rounded-full border border-line bg-white px-4 text-sm hover:border-ink/30",
        on ? "text-rust" : "text-ink-soft",
        className,
      )}
    >
      <HeartIcon width={18} height={18} fill={on ? "currentColor" : "none"} />
      {variant === "chip" && <span>{on ? "Saved" : "Save"}</span>}
    </button>
  );
}