import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sb } from "@/lib/supabase";
import { answer, assistantReady, type HistoryItem } from "@/lib/wa/assistant";
import { handleClient } from "@/lib/wa/clientChat";
import { say as clientSay } from "@/lib/wa/clientText";
import { hearMessage, isPhoto, isVoice, photosFor } from "@/lib/wa/hear";
import { reportPayload, reportText, type Report } from "@/lib/wa/report";
import { noticeReply, type NoticeReply } from "@/lib/wa/bookingMessages";
import { markRead, parseStatuses, parseWebhook, sendConfirm, sendText, verifySignature, VERIFY_TOKEN, waReady, type Inbound } from "@/lib/wa/whatsapp";

// WhatsApp webhook (Meta WhatsApp Cloud API), for two separate assistants on one number.
// Numbers linked in Admin > WhatsApp get the admins' assistant, below. Everyone else gets the clients'
// one (lib/wa/clientChat), which has no admin tools, or silence while it is switched off.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SECRET = process.env.TRYON_SECRET || "";
const DAILY_CAP = Number(process.env.WA_DAILY_CAP) || 150; // questions per admin per day
const DAILY_CAP_ALL = Number(process.env.WA_DAILY_CAP_ALL) || 400; // all admins together: a ceiling on the AI bill
const ANSWER_MS = 180_000; // one answer should be out by then
const RUN_MS = 270_000; // everything in one webhook call must be done by then (the function may run 300 s)

// Typed answers to a Yes/No question. Only plain words: "ok" or a thumbs-up to an earlier answer must not confirm anything.
const YES = /^\s*(yes|yes,? do it|ναι|ναί|ναι,? κάν'? ?το)\s*[.!]*\s*$/i;
const NO = /^\s*(no|όχι|οχι)\s*[.!]*\s*$/i;
const greek = (s: string) => /[Ͱ-Ͽ]/.test(s);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Pending = { id: string; summary: string; shown_at: string | null } | null;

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
  const msgs = parseWebhook(body).sort((a, b) => a.at - b.at);
  const reports = parseStatuses(body);
  // Saved before the answer: if that fails, Meta is asked to send the reports again (saving one twice does no harm).
  if (reports.length && SECRET) {
    const saved = await Promise.all(reports.map(async (d) => {
      const { error } = (await sb()?.rpc("site_wa_delivery_set", { p_secret: SECRET, p_wa_id: d.id, p_status: d.status, p_error: d.error ?? null })) ?? {};
      if (error) console.error("[wa] delivery", error.message);
      return !error;
    }));
    if (!msgs.length && saved.includes(false)) return NextResponse.json({ error: "try_again" }, { status: 503 });
  }
  // Meta wants a quick 200, or it sends the same message again. The answer is worked out after, in order.
  // One deadline for the whole batch: waitUntil does not give the function more time.
  const until = Date.now() + RUN_MS;
  if (msgs.length) waitUntil((async () => { for (const m of msgs) await handle(m, until).catch((e) => console.error("[wa] handle", e)); })());
  return NextResponse.json({ ok: true });
}

// Somebody the assistants don't answer. If the salon wrote to them about a booking, say where to change it.
async function replyToNotice(phone: string) {
  const { data } = (await sb()?.rpc("site_wa_notify_reply", { p_secret: SECRET, p_phone: phone })) ?? {};
  if (data) await sendText(phone, noticeReply(data as NoticeReply));
}

async function handle(m: Inbound, until: number) {
  const db = sb();
  if (!db || !SECRET) return;
  if (Date.now() / 1000 - m.at > 30 * 60) return; // a late retry from Meta is not acted on
  const [btn, btnId] = m.kind === "button" ? m.text.split(":") : ["", ""];
  let text = m.kind === "button" ? (btn === "wa_yes" ? "yes" : "no") : m.text;
  const { data: inb, error } = await db.rpc("site_wa_inbound", { p_secret: SECRET, p_phone: m.from, p_wa_id: m.id, p_body: m.kind === "other" ? `[${m.mediaType}] ${m.text}`.trim() : text });
  if (error) { console.error("[wa] inbound", error.message); return; }
  const status = inb?.status as string | undefined;
  if (status === "unknown") return replyToNotice(m.from);
  if (status === "dup" || status === "unauthorized" || !status) return; // no reply at all
  // The button under a brief (only linked phones get them): the whole brief, as saved, without the AI.
  const wanted = reportPayload(m.payload);
  if (wanted && (status === "ok" || status === "client")) {
    const { data: r } = await db.rpc("site_report_read", { p_secret: SECRET, p_phone: m.from, p_kind: wanted.kind, p_day: wanted.day });
    if (r?.report || status === "ok") {
      const t = r?.report ? reportText(r.report as Report, r.hide ?? []) : "Δεν βρήκα αυτή την αναφορά. Οι αναφορές είναι στη Διαχείριση: https://emilynailbar.gr/admin#reports";
      const ok = await sendText(m.from, t);
      await db.rpc("site_wa_reply", { p_secret: SECRET, p_phone: m.from, p_body: ok ? t : `[not delivered] ${t}` });
      return;
    }
  }
  if (status === "client") return handleClient(m, until);
  if (status === "off") {
    await sendText(m.from, greek(text) || !/[a-z]{3}/i.test(text) ? "Ο βοηθός της ομάδας είναι κλειστός. Ανοίγει από τη Διαχείριση, στην καρτέλα WhatsApp." : "The team's assistant is switched off. Turn it on in the admin, under WhatsApp.");
    return;
  }

  // A voice message becomes its words first; from here on it is the same as a typed one, except that a spoken yes confirms nothing.
  const voice = status === "ok" && isVoice(m), photo = isPhoto(m);
  const over = Number(inb.used_today) >= DAILY_CAP || Number(inb.used_today_all) >= DAILY_CAP_ALL;
  let unheard = "";
  if (voice && !over) {
    markRead(m.id);
    const h = await hearMessage(m);
    if ("text" in h) { text = h.text; await db.rpc("site_wa_heard", { p_secret: SECRET, p_phone: m.from, p_wa_id: m.id, p_body: `🎤 ${text}` }); }
    else unheard = h.error;
  }

  // Answer in the admin's language: this message, or (for a button or a yes/no) the last thing they wrote.
  const history = (inb.history ?? []) as HistoryItem[];
  const lastWords = [...history].reverse().find((h) => h.role === "user" && !h.body.startsWith("[") && !YES.test(h.body) && !NO.test(h.body))?.body ?? "";
  const el = m.kind !== "button" && !YES.test(text) && !NO.test(text) && /\p{L}{3,}/u.test(text) ? greek(text) : greek(text) || greek(lastWords);
  const log = async (t: string) => { await db.rpc("site_wa_reply", { p_secret: SECRET, p_phone: m.from, p_body: t }); };
  // Logged as sent only when WhatsApp took it, so the conversation history stays true.
  const say = async (t: string) => { const ok = await sendText(m.from, t); await log(ok ? t : `[not delivered] ${t}`); return ok; };

  if (status === "linked") {
    await say(`Γεια σου ${inb.staff_name}! Ο αριθμός σου συνδέθηκε. Ρώτα με ό,τι θες για το σαλόνι, π.χ. «ποια ραντεβού έχουμε αύριο;», «πόσα βγάλαμε τον Νοέμβριο;» ή «ποιες πελάτισσες έχουμε να δούμε 2 μήνες;».\n\nHi! Your number is linked. You can also ask in English.`);
    return;
  }

  // One answer at a time per admin: wait for the previous one to finish.
  let claimed = false;
  for (let i = 0; i < 40 && !claimed && Date.now() < until - 90_000; i++) {
    const { data } = await db.rpc("site_wa_claim", { p_secret: SECRET, p_phone: m.from });
    claimed = data === true;
    if (!claimed) await sleep(2000);
  }
  if (!claimed) { await say(el ? "Είμαι ακόμα στο προηγούμενο, ρώτα ξανά σε λίγο." : "Still busy with your last question, ask again in a moment."); return; }

  try {
    markRead(m.id);
    // The waiting change as of now: a previous answer may have shown one while this message waited.
    const { data: st } = await db.rpc("site_wa_state", { p_secret: SECRET, p_phone: m.from });
    const pending = (st?.pending ?? null) as Pending;
    // The question that was on screen when this message arrived: a typed yes/no answers that one only,
    // never one shown later while this message waited its turn.
    const seen = (inb.pending ?? null) as Pending;

    // A Yes/No button, or a typed yes/no to the question shown at the time, answers that question and nothing else.
    const typed = !!seen?.shown_at && (YES.test(text) || NO.test(text));
    if (voice && typed && YES.test(text) && pending?.id === seen!.id) {
      const shown = await sendConfirm(m.from, seen!.id, `${el ? "Άκουσα «ναι». Για σιγουριά, πάτησε το κουμπί:" : "I heard a yes. To be sure, please press the button:"}\n\n${seen!.summary}`, el ? "Ναι, κάν' το" : "Yes, do it", el ? "Όχι" : "No", el ? "Απάντησε ΝΑΙ ή ΟΧΙ." : "Reply YES or NO.");
      if (shown) await db.rpc("site_wa_shown", { p_secret: SECRET, p_phone: m.from, p_id: seen!.id });
      return;
    }
    if (m.kind === "button" || typed) {
      const id = m.kind === "button" ? btnId : seen!.id;
      const yes = m.kind === "button" ? btn === "wa_yes" : YES.test(text);
      const { data: c } = await db.rpc("site_wa_confirm", { p_secret: SECRET, p_phone: m.from, p_id: id || null, p_yes: yes });
      if (!c || c.error === "nothing_waiting") await say(el ? "Αυτή η ερώτηση έληξε ή αντικαταστάθηκε. Πες μου ξανά τι να κάνω." : "That question has expired or was replaced. Tell me again what to change.");
      else if (c.done) await sendText(m.from, (el ? "Έγινε ✓ " : "Done ✓ ") + c.summary);
      else if (c.ok) await say(el ? "Εντάξει, δεν άλλαξε τίποτα." : "OK, nothing was changed.");
      else await sendText(m.from, (el ? "Δεν έγινε η αλλαγή: " : "That change didn't go through: ") + (c.error ?? "unknown error") + (el ? ". Δοκίμασε από τη σελίδα διαχείρισης." : ". Please try it on the admin page."));
      return;
    }
    // Anything else drops a waiting change: a later "yes" must never confirm something old.
    if (pending?.shown_at) await db.rpc("site_wa_confirm", { p_secret: SECRET, p_phone: m.from, p_id: pending.id, p_yes: null });

    if (unheard) { await say(clientSay.unheard(el ? "el" : "en", unheard)); return; }
    if (m.kind === "other" && !voice && !photo) { await say(clientSay.media(el ? "el" : "en")); return; }
    if (!assistantReady) { await say(el ? "Ο βοηθός δεν είναι ακόμα ενεργός (λείπει το κλειδί AI)." : "The assistant isn't switched on yet (the AI key is missing)."); return; }
    if (over) {
      await say(el ? "Φτάσαμε το σημερινό όριο ερωτήσεων. Τα λέμε αύριο!" : "That's today's question limit reached. Talk tomorrow!");
      return;
    }

    // This answer's deadline, inside what is left of the webhook call.
    const deadline = Math.min(Date.now() + ANSWER_MS, until - 30_000);
    if (deadline - Date.now() < 30_000) { await say(el ? "Είμαι ακόμα στο προηγούμενο, ρώτα ξανά σε λίγο." : "Still busy with your last question, ask again in a moment."); return; }
    // If the model is still working near the function's limit, say so instead of going silent.
    let sent = false;
    const watchdog = setTimeout(() => {
      if (sent) return;
      sent = true;
      say(el ? "Αυτό μου πήρε πολύ, δοκίμασε να το ρωτήσεις πιο συγκεκριμένα." : "This is taking too long. Try asking something narrower.").catch(() => {});
    }, Math.min(deadline + 20_000, until - 5_000) - Date.now());
    try {
      const photos = photo ? await photosFor([m.media!.id]) : [];
      const r = await answer(m.from, String(inb.staff_name ?? ""), history, text, null, deadline, { voice, photos, photoFailed: photo && !photos.length });
      if (sent) return;
      sent = true;
      if (r.proposal) {
        // Only the database-built question is shown next to the Yes button, never model text.
        const shown = await sendConfirm(m.from, r.proposal.id, r.proposal.summary, el ? "Ναι, κάν' το" : "Yes, do it", el ? "Όχι" : "No",
          el ? "Απάντησε ΝΑΙ ή ΟΧΙ." : "Reply YES or NO.");
        if (shown) {
          await db.rpc("site_wa_shown", { p_secret: SECRET, p_phone: m.from, p_id: r.proposal.id });
          await log(`[asked to confirm, Yes/No] ${r.proposal.summary}`);
        }
      } else {
        await say(r.reply);
      }
    } catch (e) {
      console.error("[wa] answer", e);
      if (!sent) { sent = true; await say(el ? "Κάτι πήγε στραβά, δοκίμασε ξανά σε λίγο." : "Something went wrong on my side. Please try again in a minute."); }
    } finally {
      clearTimeout(watchdog);
    }
  } finally {
    await db.rpc("site_wa_claim", { p_secret: SECRET, p_phone: m.from, p_release: true });
  }
}
