"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BeeGlyph } from "./BeeGlyph";

// The chat panel (and its code) only downloads the first time someone opens it.
const BeeChat = dynamic(() => import("./BeeChat").then((m) => m.BeeChat), { ssr: false });

const HIDDEN_ON = ["/admin", "/login", "/auth", "/welcome", "/checkout", "/reset-password"];

/** Floating honey-bee button, bottom right, that opens the Bee assistant. */
export function BeeLauncher() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Other parts of the site can open the assistant: window.dispatchEvent(new Event("bee:open")).
  useEffect(() => {
    const onOpen = () => {
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener("bee:open", onOpen);
    return () => window.removeEventListener("bee:open", onOpen);
  }, []);

  if (HIDDEN_ON.some((p) => path.startsWith(p))) return null;

  return (
    <>
      {loaded && <BeeChat open={open} onClose={() => setOpen(false)} />}
      <button
        type="button"
        onClick={() => {
          setLoaded(true);
          setOpen((o) => !o);
        }}
        onPointerEnter={() => import("./BeeChat")} // warm the code on hover
        aria-label={open ? "Close Bee, the Book Bee assistant" : "Chat with Bee, the Book Bee assistant"}
        aria-expanded={open}
        aria-controls="bee-chat"
        className="bee-launcher group fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] grid h-14 w-14 place-items-center rounded-full border-2 border-dashed border-honey-deep/60 bg-honey shadow-[var(--shadow-lift)] transition-transform hover:scale-105 active:scale-95 md:right-6 md:bottom-6 watch:hidden print:hidden"
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        ) : (
          <BeeGlyph className="h-9 w-9" />
        )}
        {!open && <span className="pointer-events-none absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-paper bg-sage" aria-hidden="true" />}
      </button>
    </>
  );
}
