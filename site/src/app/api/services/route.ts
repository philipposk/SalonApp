import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { checkOpenRouter } from "@/lib/services";
import { sb } from "@/lib/supabase";
import { sendText } from "@/lib/wa/whatsapp";

// The database calls this when the OpenRouter credit is due to be read (once a day) or a warning has to go by
// WhatsApp because email is down. The call carries nothing and needs no secret: the database hands out each thing once.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SECRET = process.env.TRYON_SECRET || "";

export async function POST() {
  if (!SECRET) return NextResponse.json({ error: "off" }, { status: 503 });
  waitUntil(run().catch((e) => console.error("[services]", e)));
  return NextResponse.json({ ok: true });
}

async function run() {
  const db = sb();
  if (!db) return;
  const { data, error } = await db.rpc("site_service_claim", { p_secret: SECRET });
  if (error) { console.error("[services] claim", error.message); return; }
  const due = data as { openrouter: boolean; notes: { id: number; phone: string; body: string }[] };
  if (due.openrouter) await checkOpenRouter().catch((e) => console.error("[services] openrouter", String(e).slice(0, 200)));
  for (const n of due.notes) if (!(await sendText(n.phone, n.body))) await db.rpc("site_service_unsent", { p_secret: SECRET, p_id: n.id });
}
