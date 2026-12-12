import { AdminHeader, Panel } from "@/components/admin/ui";
import { AddAiKeyForm, AiKeyRow, type AiKeyView } from "@/components/admin/AiKeys";
import { requireStaff } from "@/lib/admin";
import { isKeyUsable } from "@/lib/ai/key-status";
import { registerKeyReader } from "@/lib/ai/providers";
import { AI_PROVIDERS, DEFAULT_MODEL, aiSecretReady, type AiProviderId } from "@/lib/ai/keys";

export const metadata = { title: "AI keys" };

export default async function AdminAiKeys() {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "admin") {
    return (
      <>
        <AdminHeader title="AI keys" />
        <p className="text-sm text-ink-soft">Only admins can see and change the assistant&rsquo;s keys.</p>
      </>
    );
  }

  const { data, error } = await supabase
    .from("ai_keys")
    .select("id, provider, label, key_hint, model, priority, enabled, status, limited_until, last_error, last_used_at, last_checked_at")
    .order("priority")
    .order("created_at");
  const missingTable = !!error && (error.code === "42P01" || error.code === "PGRST205");
  const keys = (data ?? []) as AiKeyView[];
  const secretReady = aiSecretReady();
  // Lets this server (and only this server) read the saved keys. Admin-only, so it lives here.
  if (secretReady && !missingTable) await registerKeyReader(supabase);

  const usable = (k: AiKeyView) => isKeyUsable(k);
  const answering = keys.find(usable);
  const envBackups = (Object.keys(AI_PROVIDERS) as AiProviderId[]).filter((p) => !!process.env[AI_PROVIDERS[p].envKey]);
  const nothing = !answering && !envBackups.length;

  return (
    <>
      <AdminHeader
        title="AI keys"
        sub="Bee tries these keys from the top. When one runs out, it moves to the next on its own. The team gets a Telegram alert when a key is rejected or its limit lasts 15 minutes or more (short per-minute pauses are handled quietly). Add, reorder or switch keys here, no redeploy needed."
      />

      {missingTable && (
        <div className="mb-6 rounded-2xl border border-rust/40 bg-rust/10 p-5 text-sm">
          <p className="font-medium">One database step first</p>
          <p className="mt-1 text-ink-soft">
            Run <code className="rounded bg-white/70 px-1.5 py-0.5">supabase/migrations/20261211000900_ai_keys.sql</code> in Supabase → SQL Editor, then reload this page.
          </p>
        </div>
      )}

      {!secretReady && (
        <div className="mb-6 rounded-2xl border border-honey/70 bg-butter/70 p-5 text-sm">
          <p className="font-medium">Set AI_KEYS_SECRET on the server</p>
          <p className="mt-1 max-w-3xl leading-relaxed text-ink-soft">
            Keys are encrypted before they&rsquo;re saved, so add a server environment variable named <code className="rounded bg-white/70 px-1.5 py-0.5">AI_KEYS_SECRET</code> (on
            Vercel or Render, and in <code className="rounded bg-white/70 px-1.5 py-0.5">.env.local</code> for local use): any random text of at least 32 characters. Keep it the
            same from then on; changing it makes saved keys unreadable. Redeploy once after adding it.
          </p>
        </div>
      )}

      {!missingTable && (
        <div
          className={`mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border p-5 text-sm ${nothing ? "border-rust/40 bg-rust/10" : "border-sage/40 bg-mint"}`}
          role="status"
        >
          <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${nothing ? "bg-rust" : "bg-moss"}`} />
          {answering ? (
            <span>
              Bee is answering with <b>{AI_PROVIDERS[answering.provider].name} · {answering.label}</b>
              {keys.filter(usable).length > 1 && <span className="text-ink-soft"> · {keys.filter(usable).length - 1} more ready behind it</span>}
            </span>
          ) : envBackups.length ? (
            <span>
              No key in this list is ready, so Bee is using the backup keys from the server settings ({envBackups.map((p) => AI_PROVIDERS[p].name).join(", ")}).
            </span>
          ) : (
            <span>
              <b>No working key.</b> Bee is offering readers a call-back instead of answering. Add a key below.
            </span>
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title={`Keys, in the order Bee tries them (${keys.length})`}>
          {keys.length ? (
            <ol className="-my-2 divide-y divide-dashed divide-line">
              {keys.map((k, i) => (
                <AiKeyRow key={k.id} k={k} index={i} last={i === keys.length - 1} defaultModel={DEFAULT_MODEL} />
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-soft">No keys added here yet.{envBackups.length ? " Bee is using the backup keys from the server settings." : ""}</p>
          )}
          {envBackups.length > 0 && (
            <p className="mt-5 border-t border-dashed border-line pt-4 text-xs leading-relaxed text-mute">
              Backup, used after every key above: {envBackups.map((p) => AI_PROVIDERS[p].name).join(", ")} from the server&rsquo;s environment variables. Change those on your host.
            </p>
          )}
        </Panel>

        <Panel title="Add a key">
          <AddAiKeyForm disabled={!secretReady || missingTable} defaultModel={DEFAULT_MODEL} providers={(Object.keys(AI_PROVIDERS) as AiProviderId[]).map((p) => ({ id: p, name: AI_PROVIDERS[p].name, getKey: AI_PROVIDERS[p].getKey }))} />
        </Panel>
      </div>
    </>
  );
}
