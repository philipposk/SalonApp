import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasBackend = Boolean(url && key);

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient | null {
  if (!hasBackend) return null;
  if (!client) client = createClient(url!, key!, { db: { schema: "salon" }, auth: { persistSession: typeof window !== "undefined" } });
  return client;
}
