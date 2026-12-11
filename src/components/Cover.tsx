"use client";

import { useState } from "react";
import clsx from "clsx";
import { coverStyle } from "@/lib/cover-style";

interface Props {
  id: string;
  title: string;
  author: string;
  photo?: string | null;
  isbn?: string | null;
  className?: string;
  size?: "sm" | "md" | "lg";
}

/** Published cover image for an ISBN from Open Library (Internet Archive). 404s when there isn't one. */
export function openLibraryCover(isbn: string | null | undefined, size: "S" | "M" | "L" = "L") {
  const clean = (isbn ?? "").replace(/[^0-9Xx]/g, "");
  return clean.length === 10 || clean.length === 13 ? `https://covers.openlibrary.org/b/isbn/${clean}-${size}.jpg?default=false` : null;
}

/**
 * Seller photo first; else the book's real published cover (by ISBN); always with the
 * typographic house cover underneath, so nothing ever shows broken or jumps while loading.
 */
export function Cover({ id, title, author, photo, isbn, className, size = "md" }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const base = clsx(
    "relative aspect-[2/3] w-full overflow-hidden rounded-[6px] shadow-[0_1px_1px_rgba(0,0,0,.08),0_12px_28px_-14px_rgba(28,28,26,.45)]",
    className,
  );

  if (photo) {
    return (
      <div className={base}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt={`${title}, seller photo`} className="h-full w-full object-cover" loading="lazy" decoding="async" />
      </div>
    );
  }

  const real = failed ? null : openLibraryCover(isbn, size === "sm" ? "M" : "L");
  const { palette, layout } = coverStyle(id);
  const t = size === "lg" ? "text-[clamp(1.6rem,3.2vw,2.6rem)]" : size === "sm" ? "text-[0.95rem]" : "text-[clamp(1.05rem,1.6vw,1.35rem)]";
  const a = size === "lg" ? "text-xs" : "text-[0.6rem]";

  return (
    <div className={base} style={{ background: palette.bg, color: palette.fg }} aria-label={`${title} by ${author}`} role="img">
      {/* spine shading */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r from-black/20 via-black/5 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 left-[7%] w-px bg-white/10" />

      {layout === "classic" && (
        <div className="absolute inset-[8%] flex flex-col items-center justify-between border text-center" style={{ borderColor: palette.accent + "66" }}>
          <span className={clsx("mt-[10%] tracking-[0.22em] uppercase opacity-80", a)}>{author}</span>
          <h3 className={clsx("display px-[8%] leading-[1.05]", t)}>{title}</h3>
          <span className="mb-[8%] block h-[3px] w-[18%] rounded-full" style={{ background: palette.accent }} />
        </div>
      )}

      {layout === "band" && (
        <>
          <div className="absolute inset-x-0 top-[34%] px-[11%] py-[9%]" style={{ background: palette.accent, color: palette.bg }}>
            <h3 className={clsx("display leading-[1.05]", t)}>{title}</h3>
          </div>
          <span className={clsx("absolute bottom-[8%] left-[11%] tracking-[0.2em] uppercase opacity-80", a)}>{author}</span>
        </>
      )}

      {layout === "ink" && (
        <div className="absolute inset-0 flex flex-col justify-end p-[11%]">
          <span className="mb-[10%] block h-[2px] w-[30%]" style={{ background: palette.accent }} />
          <h3 className={clsx("display text-left leading-[1.02]", t)}>{title}</h3>
          <span className={clsx("mt-[6%] tracking-[0.2em] uppercase opacity-70", a)}>{author}</span>
        </div>
      )}

      {real && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={real}
          alt={`Cover of ${title}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            // Open Library returns a 1×1 placeholder for some ISBNs; treat it as missing.
            if (e.currentTarget.naturalWidth < 20) setFailed(true);
            else setLoaded(true);
          }}
          onError={() => setFailed(true)}
          className={clsx("absolute inset-0 h-full w-full object-cover transition-opacity duration-700", loaded ? "opacity-100" : "opacity-0")}
        />
      )}
    </div>
  );
}
