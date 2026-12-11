"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/upstash";
import { headers } from "next/headers";
import { NO_SIGNALS, parseSignals, type PriceSignals } from "@/lib/price-guide";

const input = z.object({
  isbn: z.string().trim().max(17).default(""),
  title: z.string().trim().max(300).default(""),
  author: z.string().trim().max(200).default(""),
  category: z.string().trim().max(60).default(""),
  exclude: z.uuid().nullable().default(null),
});

/**
 * Live demand for a book, for the price guide. Aggregate counts only (no personal data),
 * and the guide still works without them, so any failure returns "no signals".
 */
export async function getPriceSignals(raw: z.input<typeof input>): Promise<PriceSignals> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return NO_SIGNALS;
  const i = parsed.data;
  if (!i.isbn && !(i.title && i.author)) return NO_SIGNALS;
  const limit = await rateLimit("lookup", `signals:${clientIp(await headers())}`);
  if (!limit.ok) return NO_SIGNALS;
  const supabase = await createClient();
  if (!supabase) return NO_SIGNALS;
  const { data, error } = await supabase.rpc("price_signals", {
    p_isbn: i.isbn || null,
    p_title: i.title || null,
    p_author: i.author || null,
    p_category: i.category || null,
    p_exclude: i.exclude,
  });
  return error ? NO_SIGNALS : parseSignals(data);
}
