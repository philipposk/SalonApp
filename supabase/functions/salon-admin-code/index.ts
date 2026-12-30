// Emails a sign-in code for /admin from the salon, not from the shared "6x7" login emails.
// Only people on the team list get one; everyone gets the same answer. Deploy with verify_jwt off:
// it is called before anyone is signed in. The limits are in salon.site_admin_code_start.
declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return answer(405, { error: "method" });
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const post = async (path: string, body: unknown, extra: Record<string, string> = {}) => {
    const r = await fetch(url + path, { method: "POST", headers: { apikey: key!, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return r.status === 204 ? null : await r.json();
  };
  const rpc = (fn: string, body: unknown) => post(`/rest/v1/rpc/${fn}`, body, { "Content-Profile": "salon" });
  const given = (await req.json().catch(() => null))?.email;
  if (typeof given !== "string" || given.length > 200) return answer(400, { error: "email" });
  try {
    const email = await rpc("site_admin_code_start", { p_email: given });
    if (email) {
      const link = await post("/auth/v1/admin/generate_link", { type: "magiclink", email });
      if (!/^\d{6,10}$/.test(link?.email_otp ?? "")) throw new Error("no code");
      await rpc("site_admin_code_mail", { p_email: email, p_code: link.email_otp });
    }
    return answer(200, { ok: true });
  } catch (e) {
    console.error("salon-admin-code", e instanceof Error ? e.message : "failed"); // never the address or the code
    return answer(500, { error: "failed" });
  }
}

if (typeof Deno !== "undefined") Deno.serve(handler);
