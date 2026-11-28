import { AdminHeader, Empty, Table, td } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";

export const metadata = { title: "Activity log" };

const fmt = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function describe(action: string, entity: string, detail: unknown) {
  const d = (detail ?? {}) as Record<string, unknown>;
  const bits: string[] = [];
  if (d.decision) bits.push(String(d.decision));
  if (d.condition) bits.push(`condition ${d.condition}/10`);
  if (d.to) bits.push(`→ ${String(d.to).replaceAll("_", " ")}`);
  if (d.total) bits.push(`₹${d.total}`);
  if (d.reason) bits.push(`"${d.reason}"`);
  if (d.role) bits.push(`role ${d.role}`);
  if (entity === "platform_settings") bits.push("commercial settings changed");
  return `${action.replaceAll("_", " ")} ${entity.replaceAll("_", " ")}${bits.length ? ` · ${bits.join(" · ")}` : ""}`;
}

export default async function Activity() {
  const { supabase } = await requireStaff();
  const { data } = await supabase.from("audit_log").select("id, actor, action, entity, entity_id, detail, created_at").order("created_at", { ascending: false }).limit(300);
  const rows = data ?? [];
  const actorIds = [...new Set(rows.map((r) => r.actor).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id, display_name").in("id", actorIds) : { data: [] };
  const name = (id: string | null) => (id ? (actors ?? []).find((a) => a.id === id)?.display_name ?? "User" : "Book Bee ops (SQL)");

  return (
    <>
      <AdminHeader title="Activity log" sub="Every listing decision, order step, cancellation, refund and settings change: who did it and when." />
      {rows.length === 0 ? (
        <Empty>Nothing logged yet.</Empty>
      ) : (
        <Table head={["When", "Who", "What", "Reference"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={`${td} whitespace-nowrap text-xs text-mute`}>{fmt(r.created_at)}</td>
              <td className={td}>{name(r.actor)}</td>
              <td className={`${td} capitalize`}>{describe(r.action, r.entity, r.detail)}</td>
              <td className={`${td} font-mono text-xs text-mute`}>{r.entity_id?.slice(0, 8) ?? "—"}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
