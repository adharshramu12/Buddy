import type { MetadataRoute } from "next";
import { getListings } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages = ["", "/explore", "/explore?mode=rent", "/sell", "/how-it-works", "/about", "/legal/privacy", "/legal/terms", "/legal/refunds", "/contact"];
  const books = await getListings({}, 5000).catch(() => []);
  return [
    ...staticPages.map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "daily" as const, priority: p === "" ? 1 : 0.7 })),
    ...books.map((b) => ({ url: `${SITE_URL}/books/${b.id}`, lastModified: new Date(b.createdAt), changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
