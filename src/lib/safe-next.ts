/**
 * Where to send someone after sign-in. Only paths on this site are allowed, so a crafted
 * link like /login?next=//evil.example can't bounce a signed-in user to another website.
 */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  try {
    // Browsers ignore tabs and newlines inside URLs, so "/\t/evil.example" would become "//evil.example".
    const u = new URL(next, "http://bookbee.local");
    if (u.origin !== "http://bookbee.local") return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
