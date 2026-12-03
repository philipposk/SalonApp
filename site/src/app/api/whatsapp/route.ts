import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sb } from "@/lib/supabase";
import { answer, assistantReady, type HistoryItem } from "@/lib/wa/assistant";
import { markRead, parseWebhook, sendConfirm, sendText, verifySignature, VERIFY_TOKEN, waReady, type Inbound } from "@/lib/wa/whatsapp";

// WhatsApp webhook for the admins' assistant (Meta WhatsApp Cloud API).
// Only numbers linked in Admin > WhatsApp get an answer; everyone else gets silence.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SECRET = process.env.TRYON_SECRET || "";
const DAILY_CAP = Number(process.env.WA_DAILY_CAP) || 150; // questions per admin per day, a ceiling on the AI bill

const YES = /^\s*(y|yes|yeah|yep|ok|okay|sure|do it|confirm|ναι|ναί|νάι|οκ|οκει|οκέι|εντάξει|ενταξει|σωστά|σωστα|επιβεβαίωση|👍|✅)\s*[.!]*\s*$/i;
const NO = /^\s*(n|no|nope|cancel|stop|don'?t|όχι|οχι|ακύρωση|ακυρωση|άκυρο|ακυρο|μην|👎|❌)\s*[.!]*\s*$/i;
const greek = (s: string) => /[Ͱ-Ͽ]/.test(s);

// Meta checks the webhook URL once with a GET.
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (VERIFY_TOKEN && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === VERIFY_TOKEN) {
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return new NextResponse("forbidden", { status: 403 });
}

export async function POST(req: Request) {
  if (!waReady) return NextResponse.json({ error: "off" }, { status: 503 });
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"))) return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  const msgs = parseWebhook(body);
  // Meta wants a quick 200, or it sends the same message again. The answer is worked out after.
  if (msgs.length) waitUntil(Promise.all(msgs.map((m) => handle(m).catch((e) => console.error("[wa] handle", e)))));
  return NextResponse.json({ ok: true });
}

async function handle(m: Inbound) {
  const db = sb();
  if (!db || !SECRET) return;
  const text = m.kind === "button" ? (m.text === "wa_yes" ? "yes" : m.text === "wa_no" ? "no" : m.text) : m.text;
  const { data: inb, error } = await db.rpc("site_wa_inbound", { p_secret: SECRET, p_phone: m.from, p_wa_id: m.id, p_body: m.kind === "other" ? `[${m.mediaType}]` : text });
  if (error) { console.error("[wa] inbound", error.message); return; }
  const status = inb?.status as string | undefined;
  if (status === "dup" || status === "unknown" || status === "unauthorized" || !status) return; // strangers get no reply at all

  // Answer in the admin's language: this message, or (for "ok" or a button) the last thing they wrote.
  const lastWords = [...((inb?.history ?? []) as HistoryItem[])].reverse().find((h) => h.role === "user" && !h.body.startsWith("["))?.body ?? "";
  const el = m.kind === "text" && /\p{L}{3,}/u.test(text) && !YES.test(text) && !NO.test(text) ? greek(text) : greek(text) || greek(lastWords);
  const say = async (t: string) => {
    await sendText(m.from, t);
    await db.rpc("site_wa_reply", { p_secret: SECRET, p_phone: m.from, p_body: t });
  };

  if (status === "linked") {
    await say(el
      ? `Γεια σου ${inb.staff_name}! Ο αριθμός σου συνδέθηκε. Ρώτα με ό,τι θες για το σαλόνι, π.χ. «ποια ραντεβού έχουμε αύριο;», «πόσα βγάλαμε τον Νοέμβριο;» ή «ποιες πελάτισσες έχουμε να δούμε 2 μήνες;».`
      : `Hi ${inb.staff_name}! Your number is linked. Ask me anything about the salon, e.g. "what's booked tomorrow?", "how much did we make in November?" or "which clients haven't been in for 2 months?".`);
    return;
  }

  markRead(m.id);

  // A YES/NO to a waiting change is handled here, without the model.
  if (inb.pending && (m.kind === "button" || YES.test(text) || NO.test(text))) {
    const yes = m.kind === "button" ? m.text === "wa_yes" : YES.test(text);
    const { data: c } = await db.rpc("site_wa_confirm", { p_secret: SECRET, p_phone: m.from, p_yes: yes });
    if (c?.error === "nothing_waiting") await sendText(m.from, el ? "Δεν περιμένει κάποια αλλαγή (ίσως έληξε). Πες μου ξανά τι να κάνω." : "Nothing is waiting any more (it may have expired). Tell me again what to change.");
    else if (c?.done) await sendText(m.from, (el ? "Έγινε ✓ " : "Done ✓ ") + c.summary);
    else if (c?.ok) await say(el ? "Εντάξει, δεν άλλαξε τίποτα." : "OK, nothing was changed.");
    else await say((el ? "Δεν έγινε η αλλαγή: " : "That change didn't go through: ") + (c?.error ?? "unknown error") + (el ? ". Δοκίμασε από τη σελίδα διαχείρισης." : ". Please try it on the admin page."));
    return;
  }
  if (m.kind === "button") {
    await sendText(m.from, el ? "Αυτή η ερώτηση έληξε. Πες μου ξανά τι να κάνω." : "That question has expired. Tell me again what to change.");
    return;
  }
  if (m.kind === "other") {
    await say(el ? "Για την ώρα διαβάζω μόνο γραπτά μηνύματα." : "For now I can only read text messages.");
    return;
  }
  if (!assistantReady) {
    await say(el ? "Ο βοηθός δεν είναι ακόμα ενεργός (λείπει το κλειδί AI)." : "The assistant isn't switched on yet (the AI key is missing).");
    return;
  }
  if (Number(inb.used_today) >= DAILY_CAP) {
    await say(el ? "Φτάσαμε το σημερινό όριο ερωτήσεων. Τα λέμε αύριο!" : "That's today's question limit reached. Talk tomorrow!");
    return;
  }

  try {
    const history = (inb.history ?? []) as HistoryItem[];
    const r = await answer(m.from, String(inb.staff_name ?? ""), history, text, inb.pending?.summary ?? null);
    await say(r.reply);
    if (r.proposal) {
      await sendConfirm(m.from, r.proposal, el ? "Ναι, κάν' το" : "Yes, do it", el ? "Όχι" : "No");
      await db.rpc("site_wa_reply", { p_secret: SECRET, p_phone: m.from, p_body: `[asked to confirm, Yes/No] ${r.proposal}` });
    }
  } catch (e) {
    console.error("[wa] answer", e);
    await say(el ? "Κάτι πήγε στραβά, δοκίμασε ξανά σε λίγο." : "Something went wrong on my side. Please try again in a minute.");
  }
}
