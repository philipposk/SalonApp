import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasBackend = Boolean(url && key);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: SupabaseClient<any, "salon", any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sb(): SupabaseClient<any, "salon", any> | null {
  if (!hasBackend) return null;
  if (!client) client = createClient(url!, key!, { db: { schema: "salon" }, auth: { persistSession: typeof window !== "undefined" } });
  return client;
}
