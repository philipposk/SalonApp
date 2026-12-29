import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sb } from "@/lib/supabase";
import { templateArgs, type BookingMsg } from "@/lib/wa/bookingMessages";
import { sendTemplate, waReady } from "@/lib/wa/whatsapp";

// The database calls this when WhatsApp messages are due (it can't send them: the keys are here).
// The call carries nothing and needs no secret: what to send, and to whom, comes only from the
// database's own list, and each message is handed out once. Calling it twice does no harm.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "fra1";
export const maxDuration = 60;

const SECRET = process.env.TRYON_SECRET || "";

export async function POST() {
  if (!waReady || !SECRET) return NextResponse.json({ error: "off" }, { status: 503 });
  waitUntil(bookings().catch((e) => console.error("[wa-notify] bookings", e)));
  return NextResponse.json({ ok: true });
}

async function bookings() {
  const db = sb();
  if (!db) return;
  const { data, error } = await db.rpc("site_wa_notify_claim", { p_secret: SECRET });
  if (error) { console.error("[wa-notify] claim", error.message); return; }
  // All together (20 at most): slow answers one after the other would not fit in the function's minute.
  const due = (data ?? []) as { id: number; phone: string; msg: BookingMsg }[];
  await Promise.all(due.map(async (d) => {
    const r = await sendTemplate(d.phone, ...templateArgs(d.msg));
    // Without its id saved, a message can't be matched with its delivery report: try the save again, never the message.
    for (let n = 1; n <= 3; n++) {
      const { error: e } = await db.rpc("site_wa_notify_result", { p_secret: SECRET, p_id: d.id, p_wa_id: "id" in r ? r.id : null, p_error: "error" in r ? r.error : null, p_retry: "retry" in r && r.retry });
      if (!e) break;
      console.error("[wa-notify] result", d.id, n, e.message);
    }
  }));
}
