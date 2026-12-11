import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/upstash";
import { log } from "@/lib/log";

const schema = z.object({
  source: z.string().max(40),
  message: z.string().max(500),
  digest: z.string().max(100).optional(),
  stack: z.string().max(2000).optional(),
  path: z.string().max(300),
  viewport: z.string().max(20).optional(),
});

/** Receives browser crash reports (see lib/report-error.ts) and logs them as structured lines. */
export async function POST(request: Request) {
  const ip = clientIp(request.headers);
  const limit = await rateLimit("lookup", `client-error:${ip}`);
  if (!limit.ok) return new Response(null, { status: 429 });

  const raw = await request.text();
  if (raw.length > 4000) return new Response(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 400 });

  log.error("client_error", { ...parsed.data, ua: request.headers.get("user-agent")?.slice(0, 200) });
  return new Response(null, { status: 204 });
}