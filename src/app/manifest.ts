import type { MetadataRoute } from "next";

/** Makes Book Bee installable ("Add to Home Screen") with an app-like, full-screen launch. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Book Bee — Buy, rent and sell books",
    short_name: "Book Bee",
    description: "Pre-loved books in Vijayawada, verified by hand and delivered by Book Bee.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fffaea",
    theme_color: "#fffaea",
    categories: ["books", "shopping", "education"],
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
    shortcuts: [
      { name: "Explore books", url: "/explore" },
      { name: "Rent a book", url: "/explore?mode=rent" },
      { name: "Sell a book", url: "/sell/new" },
      { name: "My library", url: "/library" },
    ],
  };
}
