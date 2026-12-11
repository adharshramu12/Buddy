import { getSessionUser } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/upstash";
import { log } from "@/lib/log";

/**
 * "Download my data" (right of access, DPDP Act 2023).
 * Every query runs as the signed-in user, so row-level security limits it to their own rows.
 */
export async function GET() {
  const { supabase, user } = await getSessionUser();
  if (!supabase || !user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const limit = await rateLimit("lookup", `export:${user.id}`);
  if (!limit.ok) return Response.json({ error: "Please wait a little before downloading again." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });

  const [profile, addresses, orders, listings, rentals, reviews, notifications] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("addresses").select("*").eq("user_id", user.id),
    supabase.from("orders").select("*, order_items(*)").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("listings").select("*").eq("seller_id", user.id).order("created_at", { ascending: false }),
    supabase.from("rentals").select("*").eq("user_id", user.id),
    supabase.from("reviews").select("*").eq("reviewer_id", user.id),
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
  ]);

  log.info("data_export", { user: user.id });
  const body = {
    exported_at: new Date().toISOString(),
    service: "Book Bee",
    account: { id: user.id, email: user.email ?? null, phone: user.phone ?? null },
    profile: profile.data,
    addresses: addresses.data ?? [],
    orders: orders.data ?? [],
    listings: listings.data ?? [],
    rentals: rentals.data ?? [],
    reviews_written: reviews.data ?? [],
    notifications: notifications.data ?? [],
  };
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="bookbee-my-data-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
