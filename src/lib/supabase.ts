import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = (
  url?.trim() && key?.trim()
    ? createClient(url.trim(), key.trim(), {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storage: window.localStorage,
        },
      })
    : null
) as SupabaseClient;

export function getSupabase() {
  if (!supabase) {
    throw new Error("Supabase configuration is missing.");
  }
  return supabase;
}
