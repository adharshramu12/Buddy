"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin";
import { forgetAiKeys, readStoredKeys, registerKeyReader, testKey } from "@/lib/ai/providers";
import { aiSecretReady, decryptKey, encryptKey, isAiProvider, keyHint, keyProof, AI_PROVIDERS } from "@/lib/ai/keys";

export type KeyResult = { ok: true; message?: string } | { ok: false; error: string } | null;

const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

/** AI keys are admin-only: verifiers can't see or change them. */
async function requireAdmin() {
  const s = await requireStaff();
  if (s.profile.role !== "admin") throw new Error("Only admins can manage AI keys.");
  return s;
}

function changed(message?: string): KeyResult {
  forgetAiKeys();
  revalidatePath("/admin", "layout");
  return { ok: true, message };
}

const fail = (error: string): KeyResult => ({ ok: false, error });

function when(d: Date) {
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });
}

export async function addAiKey(_: KeyResult, form: FormData): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  const provider = form.get("provider");
  const key = String(form.get("key") ?? "").trim();
  const label = String(form.get("label") ?? "").trim().slice(0, 60);
  const model = String(form.get("model") ?? "").trim().slice(0, 120) || null;
  const first = form.get("first") === "on";

  if (!isAiProvider(provider)) return fail("Pick a provider.");
  if (!/^[\x21-\x7e]{16,400}$/.test(key)) return fail("That doesn't look like an API key. Paste the whole key, with no spaces.");
  if (model && !/^[\w.:/@-]+$/.test(model)) return fail("Model names only use letters, numbers and . : / @ - _");
  if (!aiSecretReady()) return fail("Set AI_KEYS_SECRET on the server first (see the yellow box above).");

  // Check the key works before saving it, so a typo never takes Bee down.
  const test = await testKey(provider, key, model);
  if (!test.ok && test.status === "invalid") return fail(`${AI_PROVIDERS[provider].name} rejected this key. Check you copied all of it and that it's active.`);
  if (!test.ok && test.status === "error") return fail(`Couldn't reach ${AI_PROVIDERS[provider].name} with this key: ${test.error}`);

  const { data: rows } = await supabase.from("ai_keys").select("priority").order("priority", { ascending: true });
  const ps = (rows ?? []).map((r) => r.priority as number);
  const priority = !ps.length ? 100 : first ? ps[0] - 10 : ps[ps.length - 1] + 10;

  await registerKeyReader(supabase);
  const { error } = await supabase.from("ai_keys").insert({
    provider,
    label: label || `${AI_PROVIDERS[provider].name} key`,
    key_cipher: encryptKey(key),
    key_hash: keyProof(key),
    key_hint: keyHint(key),
    model,
    priority,
    enabled: true,
    status: test.ok ? "ok" : "limited",
    limited_until: !test.ok && test.until ? test.until.toISOString() : null,
    last_error: test.ok ? null : test.error,
    last_checked_at: new Date().toISOString(),
  });
  if (error) return fail(error.code === "23505" ? "That key is already in the list." : error.message);
  return changed(
    test.ok
      ? `Saved. The key works (answered in ${(test.ms / 1000).toFixed(1)} s).`
      : `Saved, but it's at its limit right now${test.until ? ` until ${when(test.until)}` : ""}. Bee will use it after that.`,
  );
}

export async function moveAiKey(id: string, to: "up" | "down" | "top"): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(id)) return fail("Unknown key.");
  const { data, error } = await supabase.from("ai_keys").select("id").order("priority").order("created_at");
  if (error) return fail(error.message);
  const ids = (data ?? []).map((r) => r.id as string);
  const i = ids.indexOf(id);
  if (i < 0) return fail("Unknown key.");
  ids.splice(i, 1);
  ids.splice(to === "top" ? 0 : to === "up" ? Math.max(0, i - 1) : Math.min(ids.length, i + 1), 0, id);
  const results = await Promise.all(ids.map((k, n) => supabase.from("ai_keys").update({ priority: (n + 1) * 10, updated_at: new Date().toISOString() }).eq("id", k)));
  const bad = results.find((r) => r.error);
  return bad?.error ? fail(bad.error.message) : changed(to === "top" ? "Bee will use this key first." : undefined);
}

export async function setAiKeyEnabled(id: string, enabled: boolean): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(id)) return fail("Unknown key.");
  const { error } = await supabase.from("ai_keys").update({ enabled, updated_at: new Date().toISOString() }).eq("id", id);
  return error ? fail(error.message) : changed(enabled ? "Switched on." : "Switched off. Bee won't use it until you switch it back on.");
}

export async function updateAiKey(id: string, label: string, model: string): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(id)) return fail("Unknown key.");
  const l = label.trim().slice(0, 60);
  const m = model.trim().slice(0, 120);
  if (!l) return fail("Give the key a name.");
  if (m && !/^[\w.:/@-]+$/.test(m)) return fail("Model names only use letters, numbers and . : / @ - _");
  const { error } = await supabase.from("ai_keys").update({ label: l, model: m || null, updated_at: new Date().toISOString() }).eq("id", id);
  return error ? fail(error.message) : changed("Saved.");
}

export async function deleteAiKey(id: string): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(id)) return fail("Unknown key.");
  const { error } = await supabase.from("ai_keys").delete().eq("id", id);
  return error ? fail(error.message) : changed("Removed.");
}

export async function testAiKey(id: string): Promise<KeyResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(id)) return fail("Unknown key.");
  await registerKeyReader(supabase);
  const { rows, error } = await readStoredKeys(supabase);
  if (error) return fail(error.message);
  const row = rows.find((r) => r.id === id);
  if (!row || !isAiProvider(row.provider)) return fail("Unknown key.");
  const key = decryptKey(row.key_cipher);
  if (!key) return fail("This server can't open this key: it was saved with a different AI_KEYS_SECRET. Remove it and add it again.");

  const t = await testKey(row.provider, key, row.model);
  const now = new Date().toISOString();
  await supabase
    .from("ai_keys")
    .update(
      t.ok
        ? { status: "ok", limited_until: null, last_error: null, last_checked_at: now, updated_at: now }
        : { status: t.status, limited_until: t.until?.toISOString() ?? null, last_error: t.error, last_checked_at: now, updated_at: now },
    )
    .eq("id", id);
  forgetAiKeys();
  revalidatePath("/admin", "layout");
  if (t.ok) return { ok: true, message: `Works. Answered in ${(t.ms / 1000).toFixed(1)} s.` };
  if (t.status === "limited") return fail(`At its limit${t.until ? ` until ${when(t.until)}` : ""}. Bee is using the next key meanwhile.`);
  if (t.status === "invalid") return fail("Rejected by the provider: the key is wrong, expired or revoked. Bee skips it until it passes a test.");
  return fail(`Didn't answer: ${t.error}`);
}
