import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";
import { clientIp, rateLimit } from "@/lib/upstash";

const PROTECTED = ["/checkout", "/sell/new", "/sell/listings", "/sell/earnings", "/library", "/profile", "/orders", "/support", "/dashboard", "/welcome", "/reset-password", "/admin"];

/** Planned downtime switch: set MAINTENANCE_MODE=on. Staff, sign-in and health checks keep working. */
const MAINTENANCE = process.env.MAINTENANCE_MODE === "on";
const MAINTENANCE_OPEN = ["/admin", "/login", "/auth", "/api/health", "/_next", "/manifest.webmanifest", "/icon", "/apple-icon"];

function maintenance() {
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Back soon · Book Bee</title><body style="font-family:system-ui;background:#fffaea;color:#2f2e2b;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><h1 style="font-family:Georgia,serif;font-weight:500">We&rsquo;re tidying the shelves.</h1><p>Book Bee is down for a short upgrade. Your orders and rentals are safe. Please check back in a few minutes.</p></div>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "600", "Cache-Control": "no-store" } },
  );
}

function tooMany(retryAfter: number) {
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Slow down · Book Bee</title><body style="font-family:system-ui;background:#fffaea;color:#2f2e2b;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div><h1 style="font-family:Georgia,serif;font-weight:500">Easy there, busy bee.</h1><p>Too many requests from your network. Please try again in a minute.</p></div>`,
    { status: 429, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": String(retryAfter) } },
  );
}

/**
 * Runs before every page and action:
 *  1. per-IP rate limits (Upstash; no-op when not configured),
 *  2. keeps the Supabase session cookie fresh,
 *  3. sends signed-out visitors to sign in for account pages. Browsing stays open to everyone.
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (MAINTENANCE && !MAINTENANCE_OPEN.some((p) => pathname.startsWith(p))) return maintenance();

  // One id per request, echoed in the response and available to logs, so a user's
  // "reference" can be matched to server log lines.
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  request.headers.set("x-request-id", requestId);

  const ip = clientIp(request.headers);
  const page = await rateLimit("page", ip);
  if (!page.ok) return tooMany(page.retryAfter);
  if (pathname === "/explore" && searchParams.get("q")) {
    const search = await rateLimit("search", ip);
    if (!search.ok) return tooMany(search.retryAfter);
  }

  // Confirmation / OAuth links fall back to the Site URL ("/?code=…") when the exact
  // redirect URL isn't allow-listed in Supabase. Route them to the callback anyway.
  if (pathname === "/" && searchParams.has("code")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });
  response.headers.set("x-request-id", requestId);
  if (!isSupabaseConfigured) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        response.headers.set("x-request-id", requestId);
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims() verifies the JWT locally (ES256 public key) and refreshes the session when needed.
  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  if (!data?.claims?.sub && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health|brand/|.*\\.(?:svg|png|jpg|jpeg|webp|gif)$).*)"],
};
