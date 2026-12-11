import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "./env";

/**
 * Request-scoped Supabase client, created once per request (React `cache`) and shared by
 * the layout, page and data helpers. Returns null when Supabase isn't configured yet.
 */
export const createClient = cache(async () => {
  if (!isSupabaseConfigured) return null;
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component — the proxy refreshes the session instead.
        }
      },
    },
  });
});

export interface SessionUser {
  id: string;
  email?: string;
  phone?: string;
}

/**
 * The signed-in user, verified once per request.
 * `getClaims()` checks the JWT signature locally against the project's cached public
 * signing key (ES256), so this costs no network round trip to Supabase Auth. Row-level
 * security still authorises every query in the database itself.
 */
export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  if (!supabase) return { supabase: null, user: null } as const;
  const { data, error } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (error || !c?.sub) return { supabase, user: null } as const;
  const user: SessionUser = {
    id: c.sub,
    email: typeof c.email === "string" && c.email ? c.email : undefined,
    phone: typeof c.phone === "string" && c.phone ? c.phone : undefined,
  };
  return { supabase, user } as const;
});
