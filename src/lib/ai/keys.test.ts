import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { classifyFailure, decryptKey, encryptKey, keyHint, keyProof, aiSecretReady, readerHash, readerProof } = await import("./keys");

const SECRET = "test-secret-that-is-at-least-32-characters-long";

afterEach(() => vi.unstubAllEnvs());

describe("AI key encryption", () => {
  it("round-trips a key and never stores it readable", () => {
    vi.stubEnv("AI_KEYS_SECRET", SECRET);
    const key = "gsk_live_abcdefghijklmnopqrstuvwxyz0123456789";
    const c = encryptKey(key);
    expect(c.startsWith("v1:")).toBe(true);
    expect(c).not.toContain("abcdefghijklmnop");
    expect(decryptKey(c)).toBe(key);
    // Fresh IV each time
    expect(encryptKey(key)).not.toBe(c);
  });

  it("can't be opened with a different secret or after tampering", () => {
    vi.stubEnv("AI_KEYS_SECRET", SECRET);
    const c = encryptKey("nvapi-0123456789abcdefghij");
    vi.stubEnv("AI_KEYS_SECRET", "a-completely-different-secret-of-32-chars!");
    expect(decryptKey(c)).toBeNull();
    vi.stubEnv("AI_KEYS_SECRET", SECRET);
    const flipped = c.slice(0, -4) + (c.slice(-4) === "AAAA" ? "BBBB" : "AAAA");
    expect(decryptKey(flipped)).toBeNull();
  });

  it("refuses a short or missing secret", () => {
    vi.stubEnv("AI_KEYS_SECRET", "short");
    expect(aiSecretReady()).toBe(false);
    expect(() => encryptKey("sk-or-0123456789abcdef")).toThrow();
    expect(decryptKey("v1:AAAA")).toBeNull();
  });

  it("proof and hint", () => {
    expect(keyProof("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(keyHint("sk-or-v1-12345678")).toBe("5678");
  });
});

describe("classifyFailure", () => {
  it("treats 401/403 as a bad key", () => {
    expect(classifyFailure(401, null).status).toBe("invalid");
    expect(classifyFailure(403, null).status).toBe("invalid");
  });

  it("treats 429 as a limit, honouring Retry-After within bounds", () => {
    const now = Date.now();
    const r = classifyFailure(429, "120");
    expect(r.status).toBe("limited");
    expect(r.until!.getTime() - now).toBeGreaterThanOrEqual(119_000);
    expect(classifyFailure(429, null).until!.getTime() - now).toBeGreaterThanOrEqual(3_599_000);
    expect(classifyFailure(429, "999999").until!.getTime() - now).toBeLessThanOrEqual(48 * 3600_000 + 1000);
  });

  it("treats 402 as out of credit, and 5xx as a one-off error", () => {
    expect(classifyFailure(402, null).status).toBe("limited");
    expect(classifyFailure(503, null).status).toBe("error");
  });
});

describe("AI key reader proof", () => {
  it("exists only with a strong secret, is stable, and changes with the secret", () => {
    vi.stubEnv("AI_KEYS_SECRET", "short");
    expect(readerProof()).toBeNull();
    vi.stubEnv("AI_KEYS_SECRET", SECRET);
    const p = readerProof()!;
    expect(p).toMatch(/^[0-9a-f]{64}$/);
    expect(readerProof()).toBe(p);
    expect(p).not.toContain(SECRET);
    vi.stubEnv("AI_KEYS_SECRET", "a-completely-different-secret-of-32-chars!");
    expect(readerProof()).not.toBe(p);
  });
  it("stores only a one-way hash, which matches what Postgres computes", () => {
    // encode(sha256(convert_to('abc', 'UTF8')), 'hex')
    expect(readerHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
