// What can a stranger (not signed in) read from Book Bee's database?
// Read-only: it never writes. Uses only the public key from .env.local, exactly as a browser would.
//   node scripts/stranger-probe.mjs
// Every line should say "blocked" or "public by design".
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and the publishable key in .env.local");
const db = createClient(url, key, { auth: { persistSession: false } });

const results = [];
const check = (name, ok, detail) => results.push({ name, verdict: ok ? "blocked" : "EXPOSED", detail });
const rows = async (q) => {
  const { data, error } = await q;
  return error ? { n: 0, error: error.message } : { n: data.length, data };
};

// Private tables: a stranger must get zero rows.
for (const t of ["profiles", "addresses", "orders", "order_items", "rentals", "deliveries", "payments", "notifications", "audit_log", "listing_reports", "verification_reviews", "stock_acquisitions", "cart_items"]) {
  const r = await rows(db.from(t).select("*").limit(5));
  check(`table ${t}`, r.n === 0, r.error ?? `${r.n} rows readable`);
}

// Listings: only approved ones should be visible.
const hidden = await rows(db.from("listings").select("id, status").not("status", "in", "(available,reserved,rented)").limit(5));
check("unapproved listings", hidden.n === 0, hidden.error ?? `${hidden.n} pending/rejected listings readable`);
const live = await rows(db.from("listing_cards").select("id").eq("status", "available").limit(5));
results.push({ name: "approved listings", verdict: "public by design", detail: `${live.n} readable` });

// Photos: storage must not list or serve photos of books still under review.
const { data: bucket } = await db.storage.getBucket("listing-photos").catch(() => ({ data: null }));
const list = await db.storage.from("listing-photos").list("", { limit: 5 });
check("list every photo folder", !(list.data?.length), list.error?.message ?? `${list.data?.length ?? 0} folders listed`);
if (bucket) check("bucket is private", bucket.public === false, `public = ${bucket.public}`);

const { data: pendingPhotos } = await db.from("listing_photos").select("url, storage_path, listing_id").limit(50);
const visibleIds = new Set((await rows(db.from("listings").select("id").limit(1000))).data?.map((l) => l.id));
const leaked = (pendingPhotos ?? []).filter((p) => !visibleIds.has(p.listing_id));
check("photo rows of hidden listings", leaked.length === 0, `${leaked.length} rows`);
const publicFetch = await fetch(`${url}/storage/v1/object/public/listing-photos/`).then((r) => r.status).catch(() => "n/a");
results.push({ name: "public bucket URL", verdict: publicFetch === 400 || publicFetch === 404 ? "blocked" : "check", detail: `HTTP ${publicFetch}` });

// Writes: a stranger must not be able to call these (we only ask for the function's error, nothing is created).
const submit = await db.rpc("submit_listing_v2", {});
check("submit a listing (signed out)", !!submit.error, submit.error?.message ?? "accepted!");
const stock = await db.rpc("add_house_stock", {});
check("add stock (signed out)", !!stock.error, stock.error?.message ?? "accepted!");

const width = Math.max(...results.map((r) => r.name.length));
for (const r of results) console.log(`${r.verdict.padEnd(16)} ${r.name.padEnd(width)}  ${r.detail}`);
const exposed = results.filter((r) => r.verdict === "EXPOSED").length;
console.log(exposed ? `\n${exposed} problem(s) found.` : "\nNothing private is readable by a stranger.");
process.exitCode = exposed ? 1 : 0;
