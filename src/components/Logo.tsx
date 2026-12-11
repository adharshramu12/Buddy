import clsx from "clsx";

/**
 * Line-art mark in the style of the brand mood board: an open book with a bee taking off.
 * To use the original logo file instead, put it in /public/brand/logo.svg and render
 * <img src="/brand/logo.svg" alt="Book Bee" /> here — every page picks it up.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 40" className={clsx("h-8 w-10", className)} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 15c-4.6-3.6-12-4-19-2v19c7-2 14.4-1.6 19 2 4.6-3.6 12-4 19-2V13c-7-2-14.4-1.6-19 2Z" />
        <path d="M24 15v19" />
        <path d="M24 15c-3-4.6-9-6.4-15-5.6M24 15c3-4.6 9-6.4 15-5.6" opacity=".55" />
        <path d="M9 18.2c4.4-.8 8.6-.2 11.6 1.6M9 22.6c4.4-.8 8.6-.2 11.6 1.6M39 18.2c-4.4-.8-8.6-.2-11.6 1.6M39 22.6c-4.4-.8-8.6-.2-11.6 1.6" opacity=".35" />
        <path d="M28 10c1.6-3 3.6-4.6 6.2-5.4" strokeDasharray="1.4 2.2" opacity=".6" />
      </g>
      <g transform="translate(37.5 4.2) rotate(-18)">
        <ellipse cx="-1.6" cy="-2.2" rx="1.7" ry="1.1" fill="#fff" stroke="currentColor" strokeWidth=".9" />
        <ellipse cx="1.2" cy="-2.3" rx="1.7" ry="1.1" fill="#fff" stroke="currentColor" strokeWidth=".9" />
        <ellipse cx="0" cy="0" rx="3" ry="2" fill="#f2c94c" stroke="currentColor" strokeWidth="1" />
        <path d="M-.6-1.9v3.8M1.1-1.6v3.2" stroke="currentColor" strokeWidth=".9" />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-ink", className)}>
      <LogoMark />
      <span className="font-serif text-[1.22rem] font-semibold tracking-[-0.02em] watch:sr-only">Book Bee</span>
    </span>
  );
}

/** The large line-art bee from the mood board, for decorative moments. */
export function BeeIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 240" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {/* antennae */}
        <path d="M100 36c-6-14-16-22-28-24M120 36c6-14 16-22 28-24" />
        <circle cx="71" cy="12" r="3" />
        <circle cx="149" cy="12" r="3" />
        {/* wings */}
        <path d="M94 76C70 52 30 44 18 62c-12 18 12 42 62 34" fill="#fffdf6" />
        <path d="M84 86C58 92 36 112 44 128c8 16 36 6 48-24" fill="#fffdf6" />
        <path d="M126 76c24-24 64-32 76-14 12 18-12 42-62 34" fill="#fffdf6" />
        <path d="M136 86c26 6 48 26 40 42-8 16-36 6-48-24" fill="#fffdf6" />
        <path d="M40 66c14-4 30-2 44 10M180 66c-14-4-30-2-44 10" opacity=".4" />
        {/* head + thorax */}
        <circle cx="110" cy="48" r="16" fill="#fffdf6" />
        <ellipse cx="110" cy="86" rx="22" ry="20" fill="#fffdf6" />
        {/* abdomen */}
        <path d="M110 104c-26 0-40 22-40 52 0 34 20 58 40 70 20-12 40-36 40-70 0-30-14-52-40-52Z" fill="#fffdf6" />
        <path d="M74 132c22 8 50 8 72 0M71 158c24 8 54 8 78 0M76 184c20 8 48 8 68 0M88 208c14 6 30 6 44 0" />
        <path d="M110 226v10" />
        {/* legs */}
        <path d="M90 96 72 112l-4 14M130 96l18 16 4 14M92 102l-12 22M128 102l12 22" opacity=".7" />
      </g>
      <path d="M73 134c22 8 52 8 74 0l2 24c-24 8-54 8-78 0Zm4 50c20 8 48 8 66 0l-6 18c-14 6-40 6-54 0Z" fill="#f2c94c" opacity=".55" />
    </svg>
  );
}
