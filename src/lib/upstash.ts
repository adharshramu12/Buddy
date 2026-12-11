import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { log } from "./log";

/*
 * Upstash Redis: edge-friendly rate limiting, a shared catalogue cache and view
 * counts. Optional — set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
 * (server-only) to turn it on. Every helper fails OPEN: if Redis is missing or
 * down, the shop keeps working and the database's own limits still apply.
 */

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
export const redis = url && token ? new Redis({ url, token }) : null;
export const upstashEnabled = Boolean(redis);

// --------------------------------------------------------------- rate limiting
type Window = `${number} ${"s" | "m" | "h" | "d"}`;
const blocked = new Map<string, number>(); // in-process memory of identifiers already over the limit

function make(name: string, tokens: number, window: Window) {
  return redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(tokens, window), prefix: `bb:rl:${name}`, ephemeralCache: blocked, analytics: false })
    : null;
}

const limiters = {
  /** Any page view, per IP. Stops scrapers; generous for people. */
  page: make("page", 150, "1 m"),
  /** Search queries, per IP. */
  search: make("search", 40, "1 m"),
  /** Writes (orders, listings, addresses, reviews), per IP + user. */
  write: make("write", 30, "10 m"),
  /** ISBN look-ups while listing, per user. */
  lookup: make("lookup", 60, "10 m"),
  /** Chat-assistant messages, per IP + user. Each one costs an AI call. */
  assistant: make("assistant", 12, "1 m"),
  /** Chat-assistant messages per day, per IP + user. */
  assistantDay: make("assistant-day", 150, "1 d"),
};
export type LimitKind = keyof typeof limiters;

export async function rateLimit(kind: LimitKind, identifier: string): Promise<{ ok: boolean; retryAfter: number }> {
  const l = limiters[kind];
  if (!l) return { ok: true, retryAfter: 0 };
  try {
    const r = await l.limit(identifier);
    return { ok: r.success, retryAfter: Math.max(1, Math.ceil((r.reset - Date.now()) / 1000)) };
  } catch (e) {
    log.warn("ratelimit_unavailable", { kind, message: e instanceof Error ? e.message : String(e) });
    return { ok: true, retryAfter: 0 };
  }
}

/** Best-effort client IP behind Vercel / Render proxies. */
export function clientIp(headers: Headers) {
  return headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

// --------------------------------------------------------------- catalogue cache
const VERSION_KEY = "bb:catalog:version";
let versionMemo: { v: number; at: number } | null = null;

async function catalogVersion() {
  if (versionMemo && Date.now() - versionMemo.at < 5_000) return versionMemo.v;
  const v = Number((await redis!.get<number>(VERSION_KEY)) ?? 0);
  versionMemo = { v, at: Date.now() };
  return v;
}

/**
 * Cache a PUBLIC read (same result for every visitor) for `ttl` seconds.
 * Never use for per-user data. Any write that changes the shop calls bustCatalog().
 */
export async function cached<T>(key: string, ttl: number, load: () => Promise<T>, shouldStore: (v: T) => boolean = () => true): Promise<T> {
  if (!redis) return memoryCached(key, ttl, load, shouldStore);
  let k = "";
  try {
    k = `bb:c:${await catalogVersion()}:${key}`;
    const hit = await redis.get<T>(k);
    if (hit !== null && hit !== undefined) return hit;
  } catch (e) {
    log.warn("cache_unavailable", { key, message: e instanceof Error ? e.message : String(e) });
    return load();
  }
  const value = await load();
  if (shouldStore(value)) redis.set(k, value, { ex: ttl }).catch(() => {});
  return value;
}

// In-process fallback when Upstash isn't configured: same semantics, per server instance.
// Also de-duplicates concurrent loads of the same key (one database trip for a burst of visitors).
const memory = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();
const MEMORY_MAX = 500;

async function memoryCached<T>(key: string, ttl: number, load: () => Promise<T>, shouldStore: (v: T) => boolean): Promise<T> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < hit.ttl * 1000) return hit.value as Promise<T>;
  const value = load();
  memory.set(key, { at: Date.now(), ttl, value });
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value!);
  try {
    const v = await value;
    if (!shouldStore(v)) memory.delete(key);
    return v;
  } catch (e) {
    memory.delete(key);
    throw e;
  }
}

/** Invalidate every cached catalogue read at once (versioned keys simply expire). */
export async function bustCatalog() {
  memory.clear();
  versionMemo = null;
  if (redis) await redis.incr(VERSION_KEY).catch(() => {});
}

// --------------------------------------------------------------- trending
const day = (offset = 0) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

/** Count one view of a listing (call after the response is sent). */
export async function recordView(listingId: string) {
  if (!redis) return;
  const key = `bb:views:${day()}`;
  try {
    await redis.pipeline().zincrby(key, 1, listingId).expire(key, 8 * 86_400).exec();
  } catch {
    /* views are best-effort */
  }
}

/** Most-viewed listing ids over the last `days` days. */
export async function trendingIds(limit = 8, days = 7): Promise<string[]> {
  if (!redis) return [];
  try {
    const p = redis.pipeline();
    for (let i = 0; i < days; i++) p.zrange(`bb:views:${day(i)}`, 0, 49, { rev: true, withScores: true });
    const results = (await p.exec()) as (string | number)[][];
    const totals = new Map<string, number>();
    for (const flat of results) {
      for (let i = 0; i < (flat?.length ?? 0); i += 2) totals.set(String(flat[i]), (totals.get(String(flat[i])) ?? 0) + Number(flat[i + 1]));
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
  } catch {
    return [];
  }
}
