/** Line-art honey bee in the Book Bee style; the wings flutter on hover (and while thinking). */
export function BeeGlyph({ className, busy }: { className?: string; busy?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" data-busy={busy ? "" : undefined}>
      <g className="bee-wings" fill="#fffef9" stroke="#2f2e2b" strokeWidth="1.6" strokeLinejoin="round">
        <ellipse cx="18" cy="13" rx="6.5" ry="9" transform="rotate(-28 18 13)" />
        <ellipse cx="29" cy="12" rx="6.5" ry="9" transform="rotate(24 29 12)" />
      </g>
      <ellipse cx="24" cy="28" rx="12.5" ry="10.5" fill="#f2c94c" stroke="#2f2e2b" strokeWidth="1.8" />
      <path d="M17.5 19.6c-1.6 5.4-1.6 11.4 0 16.8M24.5 17.6c-1.4 6.4-1.4 14.2 0 20.6" fill="none" stroke="#2f2e2b" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="31" cy="26.5" r="1.6" fill="#2f2e2b" />
      <path d="M30 31.2c1.2.9 2.6.9 3.8 0" fill="none" stroke="#2f2e2b" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M33 18.6c1.4-3 3.6-4.6 6-4.8M30.2 18c.2-3.2 1.4-5.6 3.4-7" fill="none" stroke="#2f2e2b" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M11.6 28.5l-3.6 1.2" stroke="#2f2e2b" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
