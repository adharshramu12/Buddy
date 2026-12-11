import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";
import { upstashEnabled } from "@/lib/upstash";
import { log } from "@/lib/log";

const VERSION = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.RENDER_GIT_COMMIT ?? "dev").slice(0, 7);
const headers = { "Cache-Control": "no-store" };

/**
 * Health check for Render (healthCheckPath) and uptime monitors.
 * 200 when the app is up and can reach Supabase; 503 otherwise, so a bad deploy or
 * missing env vars fail loudly. Error details go to the logs, never to the response.
 */
export async function GET() {
  const started = Date.now();
  const base = { service: "bookbee-web", version: VERSION, cache: upstashEnabled ? "upstash" : "memory" };
  if (!isSupabaseConfigured) {
    return Response.json({ ...base, status: "degraded", database: "not_configured" }, { status: 503, headers });
  }
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
    const { error } = await supabase.from("platform_settings").select("id").eq("id", 1).single();
    if (error) throw error;
    return Response.json({ ...base, status: "ok", database: "ok", latencyMs: Date.now() - started }, { headers });
  } catch (e) {
    log.error("health_db_unreachable", { message: e instanceof Error ? e.message : String(e) });
    return Response.json({ ...base, status: "degraded", database: "unreachable" }, { status: 503, headers });
  }
}