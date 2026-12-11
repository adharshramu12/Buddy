import { ImageResponse } from "next/og";
import { BrandIcon } from "@/lib/brand-icon";

export const alt = "Book Bee — buy, rent and sell pre-loved books";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share card for WhatsApp, Instagram, X and LinkedIn link previews. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 60,
          padding: 80,
          background: "#fdf1b4",
          backgroundImage: "repeating-linear-gradient(0deg, rgba(242,201,76,.25) 0 22px, transparent 22px 44px), repeating-linear-gradient(90deg, rgba(242,201,76,.25) 0 22px, transparent 22px 44px)",
        }}
      >
        <div style={{ display: "flex", borderRadius: 48, overflow: "hidden", border: "4px dashed #e2b93b" }}>
          <BrandIcon size={300} padding={40} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", color: "#2f2e2b" }}>
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>Book Bee</div>
          <div style={{ fontSize: 40, marginTop: 12, maxWidth: 640 }}>Pre-loved books, checked by hand and delivered to your door.</div>
          <div style={{ fontSize: 28, marginTop: 28, color: "#4e7b47" }}>Buy · Rent · Sell — Vijayawada</div>
        </div>
      </div>
    ),
    size,
  );
}
