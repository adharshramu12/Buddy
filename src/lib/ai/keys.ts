import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

/**
 * AI keys added in /admin/ai-keys are encrypted here, with AES-256-GCM, before they reach
 * the database. AI_KEYS_SECRET (server-only, at least 32 characters) is the only thing
 * that can open them, so a database dump or a leaked admin session never reveals a key.
 */

export type AiProviderId = "nvidia" | "groq" | "openrouter";
export const AI_PROVIDERS: Record<AiProviderId, { name: string; url: string; getKey: string; envKey: string; envModel: string }> = {
  nvidia: {
    name: "NVIDIA NIM",
    url: "https://integrate.api.nvidia.com/v1/chat/completions",
    getKey: "https://build.nvidia.com",
    envKey: "NVIDIA_API_KEY",
    envModel: "NVIDIA_MODEL",
  },
  groq: {
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    getKey: "https://console.groq.com/keys",
    envKey: "GROQ_API_KEY",
    envModel: "GROQ_MODEL",
  },
  openrouter: {
    name: "OpenRouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    getKey: "https://openrouter.ai/settings/keys",
    envKey: "OPENROUTER_API_KEY",
    envModel: "OPENROUTER_MODEL",
  },
};
export const isAiProvider = (s: unknown): s is AiProviderId => typeof s === "string" && s in AI_PROVIDERS;

// gpt-oss-120b is served by all three and handles tool calls well.
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

const PREFIX = "v1:";

function secret(): Buffer | null {
  const s = process.env.AI_KEYS_SECRET ?? "";
  return s.length >= 32 ? createHash("sha256").update(s, "utf8").digest() : null;
}

export const aiSecretReady = () => secret() !== null;

export function encryptKey(plain: string): string {
  const k = secret();
  if (!k) throw new Error("AI_KEYS_SECRET is not set");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** Null when the secret is missing or different from the one the key was saved with. */
export function decryptKey(cipher: string): string | null {
  const k = secret();
  if (!k || !cipher.startsWith(PREFIX)) return null;
  try {
    const raw = Buffer.from(cipher.slice(PREFIX.length), "base64");
    const d = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Proves to the database which key the server used, without sending the key itself. */
export const keyProof = (plain: string) => createHash("sha256").update(plain, "utf8").digest("hex");

export const keyHint = (plain: string) => plain.slice(-4);

/**
 * Proves to the database that the caller is Book Bee's server, so nobody else can even
 * download the encrypted keys. Derived from AI_KEYS_SECRET, which never leaves the server;
 * the database only stores readerHash(), a one-way hash of it.
 */
export function readerProof(): string | null {
  const k = secret();
  return k ? createHmac("sha256", k).update("bookbee-ai-key-reader-v1").digest("hex") : null;
}

export const readerHash = (proof: string) => createHash("sha256").update(proof, "utf8").digest("hex");

/** What a provider's error means for the key: wait, fix it, or just try the next one. */
export function classifyFailure(status: number, retryAfter: string | null): { status: "limited" | "invalid" | "error"; until?: Date } {
  if (status === 401 || status === 403) return { status: "invalid" };
  if (status === 402) return { status: "limited", until: new Date(Date.now() + 24 * 3600_000) };
  if (status === 429) {
    const secs = Number(retryAfter);
    const ms = Number.isFinite(secs) && secs > 0 ? Math.min(secs * 1000, 48 * 3600_000) : 3600_000;
    return { status: "limited", until: new Date(Date.now() + Math.max(ms, 60_000)) };
  }
  return { status: "error" };
}
