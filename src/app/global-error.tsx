"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Last line of defence: replaces the root layout when it crashes, so it carries its own styles. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportClientError(error, "global-error"), [error]);
  const digest = (error as { digest?: string } | null)?.digest;

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#fffaea", color: "#2f2e2b", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
        <title>Something went wrong · Book Bee</title>
        <main>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, fontSize: "2.4rem", margin: 0 }}>Something went buzz.</h1>
          <p style={{ maxWidth: 360, margin: "16px auto 28px", lineHeight: 1.6, color: "#5b5850" }}>
            Book Bee hit a snag loading this page. Your bag is safe. Please try again.
          </p>
          <button onClick={() => retry()} style={{ height: 48, padding: "0 24px", borderRadius: 999, border: 0, background: "#f2c94c", color: "#2f2e2b", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
          {digest && <p style={{ marginTop: 24, fontSize: 12, color: "#8a857a" }}>Reference {digest}</p>}
        </main>
      </body>
    </html>
  );
}