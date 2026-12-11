import { describe, expect, it, vi } from "vitest";

// Without UPSTASH_* env vars every helper must fail open, so the shop keeps working.
vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

describe("upstash helpers without Redis", async () => {
  const u = await import("./upstash");

  it("reports itself disabled", () => {
    expect(u.upstashEnabled).toBe(false);
  });

  it("never blocks requests", async () => {
    expect(await u.rateLimit("page", "1.2.3.4")).toEqual({ ok: true, retryAfter: 0 });
  });

  it("cached() falls back to an in-memory cache, and bustCatalog() clears it", async () => {
    const load = vi.fn(async () => 42);
    expect(await u.cached("k", 60, load)).toBe(42);
    expect(await u.cached("k", 60, load)).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
    await u.bustCatalog();
    expect(await u.cached("k", 60, load)).toBe(42);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one load between concurrent requests", async () => {
    let resolve!: (v: number) => void;
    const load = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    const a = u.cached("burst", 60, load);
    const b = u.cached("burst", 60, load);
    resolve(7);
    expect(await Promise.all([a, b])).toEqual([7, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not store values rejected by shouldStore", async () => {
    const load = vi.fn(async () => null);
    await u.cached("none", 60, load, (v) => v !== null);
    await u.cached("none", 60, load, (v) => v !== null);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("trending is empty and views are ignored", async () => {
    await u.recordView("x");
    expect(await u.trendingIds()).toEqual([]);
  });

  it("reads the client IP behind proxies", () => {
    expect(u.clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(u.clientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(u.clientIp(new Headers())).toBe("unknown");
  });
});
