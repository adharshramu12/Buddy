/** Shared by the admin menu badge and the AI keys page. */
export interface KeyState {
  enabled: boolean;
  status: string;
  limited_until: string | null;
}

export function isKeyUsable(k: KeyState, now = Date.now()) {
  return k.enabled && k.status !== "invalid" && !(k.status === "limited" && !!k.limited_until && Date.parse(k.limited_until) > now);
}

/** Keys that need a person: rejected ones, plus one more when no key at all is usable. */
export function keysNeedingAttention(rows: KeyState[]) {
  const now = Date.now();
  const rejected = rows.filter((k) => k.enabled && k.status === "invalid").length;
  return rejected + (rows.length && !rows.some((k) => isKeyUsable(k, now)) ? 1 : 0);
}
