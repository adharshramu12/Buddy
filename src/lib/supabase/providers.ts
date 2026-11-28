import "server-only";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "./env";

export interface AuthProviders {
  google: boolean;
  apple: boolean;
  phone: boolean;
}

const NONE: AuthProviders = { google: false, apple: false, phone: false };

/**
 * Which sign-in methods are switched on in Supabase (Authentication → Providers).
 * Read from the project's public auth settings so buttons appear the moment a
 * provider is enabled — no code change needed. Cached for 5 minutes.
 */
export async function getAuthProviders(): Promise<AuthProviders> {
  if (!isSupabaseConfigured) return NONE;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_KEY },
      next: { revalidate: 300 },
    });
    if (!res.ok) return NONE;
    const s = (await res.json()) as { external?: Record<string, boolean> };
    return { google: !!s.external?.google, apple: !!s.external?.apple, phone: !!s.external?.phone };
  } catch {
    return NONE;
  }
}
