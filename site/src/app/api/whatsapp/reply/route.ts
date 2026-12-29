import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendText, waReady } from "@/lib/wa/whatsapp";

// Admin > WhatsApp: a person from the salon answers a client. The admin's own sign-in is what the
// database checks (site_wa_chat, site_wa_chat_sent), so this route needs no list of who may use it.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "fra1";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!waReady || !url || !key) return NextResponse.json({ error: "off" }, { status: 503 });
  if (!/^Bearer .{20,}/.test(auth)) return NextResponse.json({ error: "not_admin" }, { status: 401 });
  let body: { phone?: unknown; text?: unknown } = {};
  try { body = await req.json(); } catch {}
  const phone = String(body.phone ?? ""), text = String(body.text ?? "").trim().slice(0, 3900);
  if (!/^\d{8,15}$/.test(phone) || !text) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = createClient(url, key, { db: { schema: "salon" }, auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { authorization: auth }, fetch: (i, o) => fetch(i, { ...o, cache: "no-store" }) } });
  const { data: chat, error } = await db.rpc("site_wa_chat", { p_phone: phone });
  if (error) return NextResponse.json({ error: "not_admin" }, { status: 403 });
  if (!chat) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!chat.can_reply) return NextResponse.json({ error: "too_late" }, { status: 409 }); // WhatsApp allows free text for 24 hours after the client's last message
  if (!(await sendText(phone, text))) return NextResponse.json({ error: "not_sent" }, { status: 502 });
  const { error: e } = await db.rpc("site_wa_chat_sent", { p_phone: phone, p_body: text });
  if (e) console.error("[wa] reply not saved", e.message);
  return NextResponse.json({ ok: true });
}
