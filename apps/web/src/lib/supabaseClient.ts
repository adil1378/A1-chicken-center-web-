import { createClient, SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_URLS = new Set(["", "https://your-project.supabase.co"]);
const PLACEHOLDER_KEYS = new Set([
  "",
  "your-supabase-anon-key-placeholder",
  "sb_publishable_placeholder_key",
]);

function getPublicSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (PLACEHOLDER_URLS.has(url) || PLACEHOLDER_KEYS.has(anonKey)) {
    return null;
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getPublicSupabaseConfig() !== null;
}

let browserClient: SupabaseClient | null = null;

/**
 * Returns the browser Supabase Auth client configured exclusively with public
 * NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / ANON_KEY.
 * Returns null if Supabase is unconfigured (never falls back to demo auth).
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }
  const config = getPublicSupabaseConfig();
  if (!config) {
    return null;
  }
  if (!browserClient) {
    browserClient = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return browserClient;
}
