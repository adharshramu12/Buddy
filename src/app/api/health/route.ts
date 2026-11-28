import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Health check for Render (healthCheckPath) and uptime monitors.
 * 200 when the app is up and can reach Supabase; 503 otherwise, so a bad
 * deploy or missing env vars fail loudly instead of serving a broken shop.
 */
export async function GET() {
  const started = Date.now();
  if (!isSupabaseConfigured) {
    return Response.json({ status: "degraded", service: "bookbee-web", database: "not_configured" }, { status: 503 });
  }
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
    const { error } = await supabase.from("platform_settings").select("id").eq("id", 1).single();
    if (error) throw error;
    return Response.json(
      { status: "ok", service: "bookbee-web", database: "ok", latencyMs: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      { status: "degraded", service: "bookbee-web", database: "unreachable", error: e instanceof Error ? e.message : "unknown" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
