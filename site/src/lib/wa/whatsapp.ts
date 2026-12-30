import { createHmac, timingSafeEqual } from "node:crypto";
import { report } from "@/lib/services";

// Server-only: the WhatsApp Cloud API (Meta). Plain HTTPS, no extra package.
// WHATSAPP_TOKEN            a permanent System User token with whatsapp_business_messaging
// WHATSAPP_PHONE_NUMBER_ID  the salon number's id (WhatsApp Manager > API setup)
// WHATSAPP_APP_SECRET       the Meta app's secret, to check that a webhook call really comes from Meta
// WHATSAPP_VERIFY_TOKEN     any string; typed once in the Meta webhook settings
const TOKEN = (process.env.WHATSAPP_TOKEN || "").trim();
const PHONE_ID = (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
const APP_SECRET = (process.env.WHATSAPP_APP_SECRET || "").trim();
export const VERIFY_TOKEN = (process.env.WHATSAPP_VERIFY_TOKEN || "").trim();
const GRAPH = `${process.env.WHATSAPP_API_BASE || "https://graph.facebook.com"}/${process.env.WHATSAPP_GRAPH_VERSION || "v23.0"}`;

export const waReady = Boolean(TOKEN && PHONE_ID && APP_SECRET);

// Meta signs the raw body with the app secret (header X-Hub-Signature-256: sha256=<hex>).
export function verifySignature(raw: string, header: string | null): boolean {
  if (!APP_SECRET || !header?.startsWith("sha256=")) return false;
  const want = createHmac("sha256", APP_SECRET).update(raw, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

export type Inbound = {
  id: string;
  from: string; // digits with country code
  name?: string;
  kind: "text" | "button" | "other";
  text: string; // the text, or the id of the button pressed
  mediaType?: string;
  media?: { id: string; mime: string }; // a voice message or photo, to fetch with getMedia; a photo's caption is in text
  payload?: string; // set on a template's own button
  at: number; // when it was sent, unix seconds
};

// Pulls the messages out of a webhook body. Delivery reports: parseStatuses, below.
export function parseWebhook(body: unknown): Inbound[] {
  const out: Inbound[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b = body as any;
  if (b?.object !== "whatsapp_business_account") return out;
  for (const entry of b.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      if (v.metadata?.phone_number_id !== PHONE_ID) continue; // another number on the same Meta app
      const names = new Map<string, string>((v.contacts ?? []).map((c: { wa_id: string; profile?: { name?: string } }) => [c.wa_id, c.profile?.name ?? ""]));
      for (const m of v.messages ?? []) {
        if (!m?.id || !m?.from) continue;
        const base = { id: String(m.id), from: String(m.from), name: names.get(m.from), at: Number(m.timestamp) || Math.floor(Date.now() / 1000) };
        if (m.type === "text") out.push({ ...base, kind: "text", text: String(m.text?.body ?? "") });
        else if (m.type === "interactive" && m.interactive?.button_reply) out.push({ ...base, kind: "button", text: String(m.interactive.button_reply.id ?? "") });
        else if (m.type === "button") out.push({ ...base, kind: "text", text: String(m.button?.text ?? ""), ...(m.button?.payload ? { payload: String(m.button.payload) } : {}) });
        else if (["audio", "voice", "image", "video", "document"].includes(m.type)) out.push({ ...base, kind: "other", text: String(m[m.type]?.caption ?? ""), mediaType: String(m.type), ...(["audio", "voice", "image"].includes(m.type) && m[m.type]?.id ? { media: { id: String(m[m.type].id), mime: String(m[m.type].mime_type ?? "") } } : {}) });
        // reactions, stickers, system notices: nothing to answer
      }
    }
  }
  return out;
}

/** A photo or recording a client sent, held in memory only. WhatsApp first gives its address, good for 5 minutes. */
export async function getMedia(id: string, maxBytes: number): Promise<{ data: Buffer; mime: string } | null> {
  if (!/^\d{5,40}$/.test(id)) return null;
  const get = (url: string) => fetch(url, { headers: { authorization: `Bearer ${TOKEN}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  try {
    const info = await get(`${GRAPH}/${id}?phone_number_id=${PHONE_ID}`);
    const j = await info.json() as { url?: string; mime_type?: string; file_size?: number };
    if (!info.ok || !j.url || Number(j.file_size) > maxBytes) { console.error("[whatsapp] media", info.status, j.file_size); return null; }
    const r = await get(j.url);
    if (!r.ok) { console.error("[whatsapp] media file", r.status); return null; }
    const data = Buffer.from(await r.arrayBuffer());
    return data.length && data.length <= maxBytes ? { data, mime: String(j.mime_type ?? "") } : null;
  } catch (e) {
    console.error("[whatsapp] media", String((e as Error)?.message ?? e).slice(0, 200));
    return null;
  }
}

export type Delivery = { id: string; status: "sent" | "delivered" | "read" | "failed"; error?: string };
// Meta's delivery reports for messages this number sent. A failed one says why, e.g. "131026 Message undeliverable".
export function parseStatuses(body: unknown): Delivery[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b = body as any, out: Delivery[] = [];
  if (b?.object !== "whatsapp_business_account") return out;
  for (const entry of b.entry ?? []) for (const change of entry.changes ?? []) {
    const v = change.value ?? {};
    if (v.metadata?.phone_number_id !== PHONE_ID) continue;
    for (const s of v.statuses ?? []) {
      if (!s?.id || !["sent", "delivered", "read", "failed"].includes(s.status)) continue;
      const e = s.errors?.[0];
      out.push({ id: String(s.id), status: s.status, ...(s.status === "failed" ? { error: `${e?.code ?? "?"} ${e?.title ?? e?.message ?? "failed"}` } : {}) });
    }
  }
  return out;
}

// Refusals that concern the salon's account, not one message: 190 token, 131042 payment, 131031 and 368 restricted account.
function accountProblem(code: number) {
  if ([190, 368, 131031, 131042].includes(code)) report("whatsapp", false, code === 131042 ? "money" : "key");
}

export type TemplateButton = { type: "url"; suffix: string } | { type: "quick_reply"; payload: string };
export type Sent = { id: string } | { error: string; retry: boolean };
// Passing faults at Meta: rate limits, "try again later", service down.
const PASSING = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 131057]);
/** A message the salon starts itself. Needs a template approved by Meta (scripts/wa-templates.mjs) and a payment
 *  method on the WhatsApp account. An id means Meta took it; whether it arrived comes later (parseStatuses).
 *  `buttons` are the template's buttons that take a value, by their position in the template. */
export async function sendTemplate(to: string, name: string, language: string, params: string[], buttons: TemplateButton[] = []): Promise<Sent> {
  if (!waReady) return { error: "off", retry: true };
  // Meta refuses empty values, line breaks and long runs of spaces.
  const clean = (s: string) => s.replace(/\s+/g, " ").trim() || "-";
  const components: unknown[] = params.length ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: clean(p) })) }] : [];
  buttons.forEach((b, i) => components.push({ type: "button", sub_type: b.type, index: String(i), parameters: [b.type === "url" ? { type: "text", text: b.suffix } : { type: "payload", payload: b.payload }] }));
  let r: Response;
  try {
    r = await fetch(`${GRAPH}/${PHONE_ID}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name, language: { code: language }, components } }),
    });
  } catch (e) {
    return { error: `no answer: ${e}`, retry: false }; // it may have been sent: better none than two
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  const id = j?.messages?.[0]?.id;
  if (r.ok && id) return { id: String(id) };
  const code = Number(j?.error?.code) || 0;
  accountProblem(code);
  console.error("[whatsapp] template refused", name, r.status, code, String(j?.error?.message ?? "").slice(0, 300));
  return { error: `${code || r.status} ${j?.error?.message ?? "refused"}`, retry: !r.ok && (PASSING.has(code) || (!code && r.status >= 500)) };
}

async function post(payload: Record<string, unknown>) {
  const r = await fetch(`${GRAPH}/${PHONE_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
    cache: "no-store",
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    console.error("[whatsapp] send failed", r.status, t.slice(0, 500));
    accountProblem(Number(/"code"\s*:\s*(\d+)/.exec(t)?.[1]) || 0);
  }
  return r.ok;
}

// WhatsApp takes at most 4096 characters per message; longer answers go in parts, split at line breaks.
export function split(text: string, max = 3900): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Returns true only if every part reached WhatsApp. A refused part (busy, rate limit) is tried once more.
export async function sendText(to: string, text: string): Promise<boolean> {
  for (const part of split(text)) {
    const send = () => post({ to, type: "text", text: { body: part, preview_url: false } }).catch(() => false);
    if (!(await send()) && !(await new Promise((r) => setTimeout(r, 1500)).then(send))) return false;
  }
  return true;
}

// A question with two reply buttons (Yes / No) tied to one waiting change. Button titles: max 20 characters.
// Returns whether it reached WhatsApp.
export async function sendConfirm(to: string, id: string, body: string, yes: string, no: string, fallback: string): Promise<boolean> {
  const ok = await post({
    to, type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: { buttons: [{ type: "reply", reply: { id: `wa_yes:${id}`, title: yes.slice(0, 20) } }, { type: "reply", reply: { id: `wa_no:${id}`, title: no.slice(0, 20) } }] },
    },
  });
  if (ok) return true;
  return post({ to, type: "text", text: { body: `${body}\n\n${fallback}`, preview_url: false } });
}

// Blue ticks plus the "typing…" dots while the answer is being worked out.
export async function markRead(messageId: string) {
  await post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } }).catch(() => false);
}
