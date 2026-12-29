import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sb } from "@/lib/supabase";
import { templateArgs, type BookingMsg } from "@/lib/wa/bookingMessages";
import { reportTemplate, reportText, type Report } from "@/lib/wa/report";
import { sendTemplate, sendText, waReady } from "@/lib/wa/whatsapp";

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
  waitUntil(reports().catch((e) => console.error("[wa-notify] reports", e)));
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

// The team's briefs. Within 24 hours of the person's last message WhatsApp takes the whole text;
// otherwise only the approved template goes, and its button brings the rest.
async function reports() {
  const db = sb();
  if (!db) return;
  const { data, error } = await db.rpc("site_report_due", { p_secret: SECRET });
  if (error) { console.error("[wa-notify] report claim", error.message); return; }
  const due = (data ?? []) as { send: string; phone: string; report: Report; hide: string[]; free: boolean; first: boolean }[];
  await Promise.all(due.map(async (d) => {
    const done = async (status: "sent" | "retry" | "failed", via: string, id: string | null, problem: string | null) => {
      const { error: e } = await db.rpc("site_report_sent", { p_secret: SECRET, p_id: d.send, p_status: status, p_via: via, p_wa_id: id, p_error: problem });
      if (e) console.error("[wa-notify] report result", d.send, e.message);
    };
    let said: string;
    if (d.free) {
      said = reportText(d.report, d.hide, d.first);
      if (!(await sendText(d.phone, said))) return done("retry", "text", null, "not taken by WhatsApp");
      await done("sent", "text", null, null);
    } else {
      const t = reportTemplate(d.report, d.hide);
      const r = await sendTemplate(d.phone, "salon_report", "el", t.params, [{ type: "quick_reply", payload: t.payload }]);
      if ("error" in r) return done(r.retry ? "retry" : "failed", "template", null, r.error);
      await done("sent", "template", r.id, null);
      said = `[brief] ${t.params.join(" | ")}`;
    }
    await db.rpc("site_wa_reply", { p_secret: SECRET, p_phone: d.phone, p_body: said }); // so a question about it makes sense to the assistant
  }));
}
