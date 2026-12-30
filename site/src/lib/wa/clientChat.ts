import { sb } from "@/lib/supabase";
import { answerClient, findLink } from "./client";
import { asksForLink, buttons, intro, langOf, linkText, outcomeText, say, yesNo, type ClientHistory, type Outcome, type SalonInfo } from "./clientText";
import { markRead, sendConfirm, sendText, type Inbound } from "./whatsapp";

// One client message, from arrival to answer. The admins' assistant is in the route; nothing is shared
// with it except sending. The database decides whether this phone may chat at all (site_wa_client_ok).
const SECRET = process.env.TRYON_SECRET || "";
const PER_DAY = Number(process.env.WA_CLIENT_DAILY_CAP) || 40; // messages per client per day
const PER_DAY_ALL = Number(process.env.WA_CLIENT_DAILY_CAP_ALL) || 500; // all clients together: a ceiling on the AI bill
const ANSWER_MS = 75_000;
const PHONE = "+30 21 3099 0353"; // only if the salon's own setting can't be read
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type State = { first: boolean; newer: string[]; paused: boolean; pending: string | null; history: ClientHistory[]; salon: SalonInfo };

export async function handleClient(m: Inbound, until: number) {
  const db = sb();
  if (!db || !SECRET) return;
  const who = { p_secret: SECRET, p_phone: m.from };
  const [btn, btnId] = m.kind === "button" ? m.text.split(":") : ["", ""];
  const text = (m.kind === "button" ? (btn === "wa_yes" ? "[Ναι]" : "[Όχι]") : m.kind === "other" ? `[${m.mediaType}]` : m.text).slice(0, 2000);
  const { data: inb, error } = await db.rpc("site_wa_client_inbound", {
    ...who, p_wa_id: m.id, p_name: m.name ?? "", p_kind: m.kind === "other" ? "media" : m.kind, p_body: text, p_per_day: PER_DAY, p_per_day_all: PER_DAY_ALL,
  });
  if (error) { console.error("[wa-client] inbound", error.message); return; }
  const status = inb?.status as string | undefined;
  const send = async (t: string, log = t) => { const ok = await sendText(m.from, t); await db.rpc("site_wa_client_reply", { ...who, p_body: ok ? log : `[not delivered] ${log}` }); return ok; };
  if (status === "capped") { await send(say.capped(langOf(m.text), PHONE)); return; }
  if (status !== "ok") return; // dup, off, silent, or a person from the salon is answering

  let claimed = false;
  for (let i = 0; i < 60 && !claimed && Date.now() < until - 60_000; i++) {
    const { data } = await db.rpc("site_wa_client_claim", who);
    claimed = data === true;
    if (!claimed) await sleep(1500);
  }
  if (!claimed) { await db.rpc("site_wa_client_handoff", { ...who, p_reason: "failed" }); return; }

  try {
    const { data } = await db.rpc("site_wa_client_state", { ...who, p_log_id: inb.log_id });
    const st = data as State | null;
    if (!st || st.paused) return; // closed, or a person took over, while this message waited
    const phone = st.salon?.phone || PHONE;
    const lang = langOf(m.kind === "text" ? m.text : "", [...(st.history ?? [])].reverse().filter((h) => h.role === "user" && !h.body.startsWith("[")).map((h) => h.body));

    // A pressed button answers its own question. A typed yes/no counts only straight after the question.
    const typed = m.kind === "text" && inb.asked ? yesNo(m.text) : null;
    if (m.kind === "button" || typed !== null) {
      markRead(m.id);
      const { data: c, error: e } = await db.rpc("site_wa_client_confirm", { ...who, p_id: (m.kind === "button" ? btnId : inb.asked) || null, p_yes: m.kind === "button" ? btn === "wa_yes" : typed, p_lang: lang });
      await send(outcomeText(e ? { done: false, error: "generic" } : (c as Outcome), lang, phone));
      return;
    }
    // People send a thought in three messages: answer once, at the last one, which sees the others as history.
    if ((st.newer ?? []).some((s) => yesNo(s) === null)) return;
    markRead(m.id);
    const hello = async () => { if (st.first) await send(intro(lang)); };
    if (m.kind === "other") { await hello(); await send(say.media(lang)); return; }

    if (asksForLink(m.text)) { await hello(); const l = linkText(await findLink(m.from), lang, phone); await send(l.text, l.log); return; }

    const deadline = Math.min(Date.now() + ANSWER_MS, until - 15_000);
    await hello();
    try {
      const r = await answerClient({ phone: m.from, salon: st.salon, history: st.history ?? [], message: m.text.slice(0, 2000), waiting: st.pending, deadline });
      // First, so that a question about a booking stays the last thing said: a typed yes counts only straight after it.
      if (r.link) { const l = linkText(r.link, lang, phone); await send(l.text, l.log); if (!r.reply && !r.proposal) return; }
      if (r.proposal) {
        const [yes, no, fallback] = buttons(r.proposal.lang);
        if (await sendConfirm(m.from, r.proposal.id, r.proposal.summary, yes, no, fallback)) await db.rpc("site_wa_client_shown", { ...who, p_id: r.proposal.id });
        else await db.rpc("site_wa_client_handoff", { ...who, p_reason: "failed" });
        return;
      }
      if (!r.reply) throw new Error("no reply");
      await send(r.reply);
    } catch (e) {
      console.error("[wa-client] answer", e);
      await db.rpc("site_wa_client_handoff", { ...who, p_reason: "failed" });
      await send(say.failed(lang, phone));
    }
  } finally {
    await db.rpc("site_wa_client_claim", { ...who, p_release: true });
  }
}
