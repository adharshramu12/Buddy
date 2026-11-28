/** The line-art book + bee mark on a butter tile, rendered by next/og for app icons. */
export function BrandIcon({ size, padding }: { size: number; padding: number }) {
  const inner = size - padding * 2;
  return (
    <div style={{ width: size, height: size, background: "#fdf1b4", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={inner} height={inner * (40 / 48)} viewBox="0 0 48 40" fill="none">
        <g stroke="#2f2e2b" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M24 15c-4.6-3.6-12-4-19-2v19c7-2 14.4-1.6 19 2 4.6-3.6 12-4 19-2V13c-7-2-14.4-1.6-19 2Z" fill="#fffef9" />
          <path d="M24 15v19" />
          <path d="M9 18.2c4.4-.8 8.6-.2 11.6 1.6M9 22.6c4.4-.8 8.6-.2 11.6 1.6M39 18.2c-4.4-.8-8.6-.2-11.6 1.6M39 22.6c-4.4-.8-8.6-.2-11.6 1.6" opacity=".4" />
        </g>
        <g transform="translate(37.5 5) rotate(-18)">
          <ellipse cx="-1.6" cy="-2.2" rx="1.7" ry="1.1" fill="#fff" stroke="#2f2e2b" strokeWidth=".9" />
          <ellipse cx="1.2" cy="-2.3" rx="1.7" ry="1.1" fill="#fff" stroke="#2f2e2b" strokeWidth=".9" />
          <ellipse cx="0" cy="0" rx="3" ry="2" fill="#f2c94c" stroke="#2f2e2b" strokeWidth="1" />
          <path d="M-.6-1.9v3.8M1.1-1.6v3.2" stroke="#2f2e2b" strokeWidth=".9" />
        </g>
      </svg>
    </div>
  );
}
