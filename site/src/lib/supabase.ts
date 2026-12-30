import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasBackend = Boolean(url && key);

// Older phones don't have AbortSignal.timeout.
const timeout = (ms: number) => (typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: SupabaseClient<any, "salon", any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sb(): SupabaseClient<any, "salon", any> | null {
  if (!hasBackend) return null;
  // On the server every read goes to the database: Next would otherwise keep the first answer
  // (even one from build time) and the layout would never see what the admin saved.
  // The time limit keeps a stuck database from leaving visitors on a page that never loads.
  if (!client) client = createClient(url!, key!, {
    db: { schema: "salon" }, auth: { persistSession: typeof window !== "undefined" },
    global: { fetch: typeof window === "undefined"
      ? (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(8000) })
      // In the browser, reads and bookings give up after 20 seconds, so nobody watches a spinner forever.
      // Photo and video uploads may take as long as they need.
      : (input, init) => fetch(input, /\/rest\/v1\//.test(String(input instanceof Request ? input.url : input)) && !init?.signal ? { ...init, signal: timeout(20_000) } : init) },
  });
  return client;
}
