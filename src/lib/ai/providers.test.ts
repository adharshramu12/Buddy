import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Plays out what happens when AI keys hit their limits, with fake providers and a fake
 * database: which key answers, what gets recorded for /admin/ai-keys, and which Telegram
 * alerts go out. No real key or network is used.
 */

const SECRET = "test-secret-that-is-at-least-32-characters-long";

// Work scheduled with after() is collected so each test can wait for it.
const pending: Promise<unknown>[] = [];
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void pending.push(fn()) }));
vi.mock("@/lib/log", () => ({ log: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const telegram = vi.fn(async (html: string) => html.length > 0);
vi.mock("@/lib/telegram", () => ({ sendTelegram: (html: string) => telegram(html) }));

interface Row { id: string; provider: string; label: string; secret: string; cipher?: string; enabled?: boolean; status?: string; limited_until?: string | null }
let rows: Row[] = [];
const reports: { id: string; status: string; until: string | null }[] = [];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "ai_keys_for_server") {
        const { encryptKey } = await import("./keys");
        return {
          data: rows.map((r) => ({
            id: r.id, provider: r.provider, label: r.label, model: null, key_cipher: r.cipher ?? encryptKey(r.secret),
            enabled: r.enabled ?? true, status: r.status ?? "ok", limited_until: r.limited_until ?? null,
          })),
          error: null,
        };
      }
      if (fn === "ai_key_report") {
        const row = rows.find((r) => r.id === args.p_id)!;
        const changed = row.status !== args.p_status;
        row.status = String(args.p_status);
        reports.push({ id: String(args.p_id), status: String(args.p_status), until: (args.p_limited_until as string) ?? null });
        return { data: changed, error: null };
      }
      return { data: null, error: { code: "PGRST202" } };
    },
  }),
}));

/** How each fake key answers: a status code (and optional Retry-After), or "ok". */
let behaviour: Record<string, { status: number; retryAfter?: string } | "ok"> = {};
const calls: string[] = [];
function fakeFetch(_url: string, init: RequestInit) {
  const key = String((init.headers as Record<string, string>).Authorization).replace("Bearer ", "");
  calls.push(key);
  const b = behaviour[key] ?? "ok";
  if (b === "ok") return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: `hi from ${key}` } }] })));
  return Promise.resolve(new Response("limit", { status: b.status, headers: b.retryAfter ? { "retry-after": b.retryAfter } : {} }));
}

async function load() {
  vi.resetModules();
  return import("./providers");
}
const ask = async (m: Awaited<ReturnType<typeof load>>) => m.complete([{ role: "user", content: "hello" }]);
const settle = async () => {
  while (pending.length) await Promise.all(pending.splice(0));
};

beforeEach(() => {
  vi.stubEnv("AI_KEYS_SECRET", SECRET);
  for (const v of ["NVIDIA_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"]) vi.stubEnv(v, "");
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  rows = [
    { id: "k1", provider: "nvidia", label: "Main", secret: "key-one" },
    { id: "k2", provider: "groq", label: "Backup", secret: "key-two" },
  ];
  behaviour = {};
  calls.length = 0;
  reports.length = 0;
  telegram.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AI key rotation", () => {
  it("uses the top key while it works", async () => {
    const m = await load();
    const r = await ask(m);
    expect(r.message.content).toBe("hi from key-one");
    expect(calls).toEqual(["key-one"]);
  });

  it("moves to the next key when one hits its daily limit, records it and alerts once", async () => {
    behaviour["key-one"] = { status: 429, retryAfter: String(6 * 3600) };
    const m = await load();
    const r = await ask(m);
    await settle();
    expect(r.message.content).toBe("hi from key-two");
    expect(reports.find((x) => x.id === "k1")?.status).toBe("limited");
    const until = Date.parse(reports.find((x) => x.id === "k1")!.until!);
    expect(until - Date.now()).toBeGreaterThan(5.9 * 3600_000);
    expect(telegram).toHaveBeenCalledTimes(1);
    expect(String(telegram.mock.calls[0][0])).toMatch(/hit its <b>limit<\/b>/);

    // The next messages skip the limited key entirely: no wasted call, no second alert.
    calls.length = 0;
    await ask(m);
    await ask(m);
    await settle();
    expect(calls).toEqual(["key-two", "key-two"]);
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  it("a short per-minute limit switches keys quietly, without a Telegram alert", async () => {
    behaviour["key-one"] = { status: 429, retryAfter: "2" };
    const m = await load();
    expect((await ask(m)).message.content).toBe("hi from key-two");
    await settle();
    expect(reports.find((x) => x.id === "k1")?.status).toBe("limited");
    expect(telegram).not.toHaveBeenCalled();
  });

  it("out of credits (402) rests the key for a day", async () => {
    behaviour["key-one"] = { status: 402 };
    const m = await load();
    await ask(m);
    await settle();
    const until = Date.parse(reports.find((x) => x.id === "k1")!.until!);
    expect(until - Date.now()).toBeGreaterThan(23 * 3600_000);
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  it("a revoked or wrong key (401) is marked rejected and the admin is told", async () => {
    behaviour["key-one"] = { status: 401 };
    const m = await load();
    expect((await ask(m)).message.content).toBe("hi from key-two");
    await settle();
    expect(reports.find((x) => x.id === "k1")?.status).toBe("invalid");
    expect(String(telegram.mock.calls[0][0])).toMatch(/rejected/);
  });

  it("skips keys that are switched off or already rejected in the admin page", async () => {
    rows[0].enabled = false;
    rows.push({ id: "k3", provider: "openrouter", label: "Old", secret: "key-three", status: "invalid" });
    const m = await load();
    await ask(m);
    expect(calls).toEqual(["key-two"]);
  });

  it("falls back to the env keys after every admin key", async () => {
    vi.stubEnv("GROQ_API_KEY", "env-key");
    behaviour["key-one"] = { status: 500 };
    behaviour["key-two"] = { status: 500 };
    const m = await load();
    expect((await ask(m)).message.content).toBe("hi from env-key");
    expect(calls).toEqual(["key-one", "key-two", "env-key"]);
  });

  it("a limited key is still tried last when nothing else answers, and is marked working again", async () => {
    rows[0].status = "limited";
    rows[0].limited_until = new Date(Date.now() + 3600_000).toISOString();
    behaviour["key-two"] = { status: 503 };
    const m = await load();
    const r = await ask(m);
    await settle();
    expect(calls).toEqual(["key-two", "key-one"]);
    expect(r.message.content).toBe("hi from key-one");
    expect(reports.find((x) => x.id === "k1")?.status).toBe("ok");
  });

  it("when every key fails it raises one 'every key failed' alert, not one per message", async () => {
    behaviour["key-one"] = { status: 503 };
    behaviour["key-two"] = { status: 503 };
    const m = await load();
    await expect(ask(m)).rejects.toBeInstanceOf(m.AllProvidersFailed);
    await expect(ask(m)).rejects.toBeInstanceOf(m.AllProvidersFailed);
    await settle();
    const allFailed = telegram.mock.calls.filter((c) => /Every AI key failed/.test(String(c[0])));
    expect(allFailed).toHaveLength(1);
  });

  it("keys saved with a different AI_KEYS_SECRET are skipped, and the env backup still answers", async () => {
    const { encryptKey } = await import("./keys");
    for (const r of rows) r.cipher = encryptKey(r.secret); // saved under SECRET
    vi.stubEnv("AI_KEYS_SECRET", "a-different-secret-that-is-also-32-characters");
    vi.stubEnv("GROQ_API_KEY", "env-key");
    const m = await load();
    expect((await ask(m)).message.content).toBe("hi from env-key");
    expect(calls).toEqual(["env-key"]);
  });
});

describe("reading saved keys", () => {
  it("sends the server's reader proof, and falls back on databases from before migration 1100", async () => {
    const m = await load();
    const seen: unknown[] = [];
    const db = {
      rpc: async (_fn: string, args?: Record<string, unknown>) => {
        seen.push(args);
        return args ? { data: null, error: { code: "PGRST202", message: "no such function" } } : { data: [{ id: "k1" }], error: null };
      },
    };
    const { rows: got, error } = await m.readStoredKeys(db);
    expect(error).toBeNull();
    expect(got.map((r) => r.id)).toEqual(["k1"]);
    expect((seen[0] as { p_proof: string }).p_proof).toMatch(/^[0-9a-f]{64}$/);
    expect(seen[1]).toBeUndefined();
  });
});
