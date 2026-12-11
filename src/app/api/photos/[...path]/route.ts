import { createClient as createAnonClient } from "@supabase/supabase-js";
import { getSessionUser } from "@/lib/supabase/server";
import { PHOTO_BUCKET, SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";
import { PHOTO_PATH } from "@/lib/validation";

/*
 * Serves listing photos from the PRIVATE bucket. The bucket's own row-level security decides
 * who gets each file, so this route can't widen access:
 *   1. As a guest: succeeds only for photos of approved books → cached publicly.
 *   2. As the signed-in user: their own uploads, or any photo for Book Bee staff → never cached
 *      by shared caches.
 * Everyone else gets a 404, so the route doesn't even confirm a hidden photo exists.
 */

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

let anon: ReturnType<typeof createAnonClient> | null = null;
const guest = () => (anon ??= createAnonClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));

export async function GET(_req: Request, ctx: RouteContext<"/api/photos/[...path]">) {
  const { path: parts } = await ctx.params;
  const path = parts.join("/");
  if (!isSupabaseConfigured || !PHOTO_PATH.test(path)) return notFound();
  const type = TYPES[path.split(".").pop()!];
  const headers = { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };

  const pub = await guest().storage.from(PHOTO_BUCKET).download(path);
  if (pub.data) {
    // A day, not forever: if Book Bee unlists a book its photos stop being served soon after.
    return new Response(pub.data, { headers: { ...headers, "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" } });
  }

  const { supabase, user } = await getSessionUser();
  if (!supabase || !user) return notFound();
  const own = await supabase.storage.from(PHOTO_BUCKET).download(path);
  if (!own.data) return notFound();
  return new Response(own.data, { headers: { ...headers, "Cache-Control": "private, max-age=600", Vary: "Cookie" } });
}
