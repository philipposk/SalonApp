import { report, whyOf } from "@/lib/services";
import { getMedia, type Inbound } from "./whatsapp";

// Voice messages: from WhatsApp's recording to words. Used by both assistants. The recording is held in
// memory for this one call and never saved; the words then go the same way as a typed message.
//
// OPENROUTER_API_KEY  the account that pays (the same key as the assistants' backup)
// WA_VOICE_MODEL      default Microsoft's mai-transcribe-2.5 (best for Greek of the 7 in scripts/wa-voice-eval.mjs, Dec 2026)
//                     (the privacy page names Microsoft: change it there too, lib/legal.ts)
export const MAX_VOICE_SECONDS = 120;
export const MAX_VOICE_BYTES = 3_000_000; // for recordings that don't say how long they are (not WhatsApp's own)
const TIMEOUT_MS = 20_000;
// Salon words that a general model may not expect.
export const SALON_WORDS = ["ημιμόνιμο", "μανικιούρ", "πεντικιούρ", "ενισχυμένο ημιμόνιμο", "ακρυλικά", "τεχνητά νύχια", "αφαίρεση", "ραντεβού", "Emily Nail Bar"];

export const MAX_FILE_BYTES = 4_000_000; // 2 minutes of WhatsApp's own recordings are far below this

export type Heard = { text: string } | { error: "off" | "too_long" | "nothing" | "failed" };

/** Length of an Ogg Opus recording in seconds, read from its last page (always 48,000 steps a second). Null if it isn't one. */
export function oggSeconds(b: Buffer): number | null {
  if (b.length < 27 || b.toString("latin1", 0, 4) !== "OggS" || b.indexOf("OpusHead") < 0) return null;
  const at = b.lastIndexOf("OggS");
  if (at < 0 || at + 14 > b.length) return null;
  const steps = Number(b.readBigInt64LE(at + 6));
  return steps > 0 ? steps / 48_000 : null;
}

const FORMATS: [RegExp, string][] = [[/ogg|opus/, "ogg"], [/mpeg|mp3/, "mp3"], [/mp4|m4a/, "m4a"], [/aac/, "aac"], [/wav/, "wav"], [/webm/, "webm"]];
// "(μουσική)", "[laughter]": sounds, not words
const words = (s: string) => s.replace(/[([][^)\]]{0,60}[)\]]/g, " ").replace(/\s+/g, " ").trim();
// What these models tend to write for silence or noise.
const EMPTY = /^(υπότιτλοι|subtitles|thank(s| you) for watching|ευχαριστ(ώ|ούμε) (πολύ )?(που|για την) παρακολούθησ)/i;

export async function hear(audio: Buffer, mime: string): Promise<Heard> {
  const key = process.env.OPENROUTER_API_KEY, format = FORMATS.find(([r]) => r.test(mime))?.[1];
  if (!key) return { error: "off" };
  if (!format) return { error: "failed" };
  const seconds = oggSeconds(audio);
  if (seconds !== null ? seconds > MAX_VOICE_SECONDS + 1 : audio.length > MAX_VOICE_BYTES) return { error: "too_long" };
  try {
    const r = await fetch(`${process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api"}/v1/audio/transcriptions`, {
      method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
      // zdr: only companies that keep nothing of what they are sent
      body: JSON.stringify({
        model: process.env.WA_VOICE_MODEL || "microsoft/mai-transcribe-2.5", input_audio: { data: audio.toString("base64"), format }, temperature: 0,
        provider: { zdr: true, data_collection: "deny" }, ...(process.env.WA_VOICE_KEYTERMS === "off" ? {} : { keyterms: SALON_WORDS }),
      }),
    });
    if (!r.ok) {
      const t = (await r.text().catch(() => "")).slice(0, 200), w = whyOf(r.status, t);
      console.error("[wa] hear", r.status, t);
      report(w === "other" ? "voice" : "openrouter", false, w); // no credit or a refused key is the whole account's problem
      return { error: "failed" };
    }
    report("voice", true); report("openrouter", true);
    const j = await r.json() as { text?: unknown; usage?: { cost?: number } };
    console.log("[wa] hear", JSON.stringify({ seconds: seconds === null ? null : Math.round(seconds), cost: j.usage?.cost }));
    const text = words(String(j.text ?? ""));
    return /\p{L}{2,}/u.test(text) && !EMPTY.test(text) ? { text: text.slice(0, 1900) } : { error: "nothing" };
  } catch (e) {
    console.error("[wa] hear", String((e as Error)?.message ?? e).slice(0, 200));
    report("voice", false);
    return { error: "failed" };
  }
}

/** The words of a voice message that just came in. */
export async function hearMessage(m: Inbound): Promise<Heard> {
  if (!process.env.OPENROUTER_API_KEY) return { error: "off" };
  const f = m.media && await getMedia(m.media.id, MAX_FILE_BYTES);
  return f ? hear(f.data, f.mime || m.media!.mime) : { error: "failed" };
}
export const isVoice = (m: Inbound) => m.kind === "other" && Boolean(m.media) && (m.mediaType === "audio" || m.mediaType === "voice");
export const isPhoto = (m: Inbound) => m.kind === "other" && Boolean(m.media) && m.mediaType === "image";

export type Photo = { type: "image"; source: { type: "base64"; media_type: "image/jpeg" | "image/png" | "image/webp"; data: string } };
/** Photos as the model takes them. One that can't be fetched is left out. */
export async function photosFor(ids: string[]): Promise<Photo[]> {
  const got = await Promise.all(ids.map((id) => getMedia(id, 3_700_000)));
  return got.flatMap((f) => {
    const type = f && (["image/jpeg", "image/png", "image/webp"] as const).find((t) => f.mime.startsWith(t));
    return f && type ? [{ type: "image" as const, source: { type: "base64" as const, media_type: type, data: f.data.toString("base64") } }] : [];
  });
}
/** What the model is told about how the message came. */
export function mediaNote(o: { voice?: boolean; photos?: Photo[]; photoFailed?: boolean }): string[] {
  return [
    ...(o.voice ? ["[This was a voice message, turned into text by a machine: words, names, days and times may be misheard.]"] : []),
    ...(o.photos?.length ? [`[${o.photos.length > 1 ? "Their latest photos are" : "Their latest photo is"} attached.]`] : []),
    ...(o.photoFailed ? ["[They sent a photo that could not be opened: you can't see it.]"] : []),
  ];
}
