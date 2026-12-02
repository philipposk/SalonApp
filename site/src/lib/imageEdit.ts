// Server-only: edit a photo with an image model, trying providers in order.
// 1. Each Gemini key in GEMINI_API_KEYS (comma-separated, in order), then GEMINI_API_KEY.
//    A key that is out of quota or rejected is skipped for a while and the next one is tried.
// 2. OpenRouter (OPENROUTER_API_KEY) with the same Gemini image model, as the last resort.

const GEMINI_KEYS = Array.from(new Set(
  [...(process.env.GEMINI_API_KEYS || "").split(","), process.env.GEMINI_API_KEY || "", process.env.GOOGLE_AI_API_KEY || ""]
    .map((k) => k.trim()).filter(Boolean),
));
const OPENROUTER_KEY = (process.env.OPENROUTER_API_KEY || "").trim();
const GEMINI_MODEL = process.env.TRYON_MODEL || "gemini-2.5-flash-image";
const OPENROUTER_MODEL = process.env.TRYON_OPENROUTER_MODEL || "google/gemini-2.5-flash-image";

export const imageEditConfigured = GEMINI_KEYS.length > 0 || Boolean(OPENROUTER_KEY);

// key -> time until which it is skipped (per server instance)
const benched = new Map<string, number>();
const bench = (key: string, ms: number) => benched.set(key, Date.now() + ms);
const isBenched = (key: string) => (benched.get(key) || 0) > Date.now();

export type EditResult =
  | { ok: true; image: string; provider: string }
  | { ok: false; kind: "refused" | "unavailable"; detail: string };

type GeminiPart = { inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } };

async function viaGemini(key: string, mime: string, b64: string, prompt: string): Promise<EditResult | "next"> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE"] },
    }),
  }).catch(() => null);
  if (!r) return "next";
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // quota / billing / bad key: rest this key and move on
    if ([400, 401, 403, 429].includes(r.status)) bench(key, r.status === 429 ? 10 * 60_000 : 60 * 60_000);
    console.error("[try-on] gemini", r.status, String(j?.error?.status || "").slice(0, 40));
    return "next";
  }
  const parts: GeminiPart[] = j?.candidates?.[0]?.content?.parts || [];
  const img = parts.find((p) => p.inlineData || p.inline_data);
  const data = img?.inlineData?.data || img?.inline_data?.data;
  if (!data) return { ok: false, kind: "refused", detail: String(j?.candidates?.[0]?.finishReason || "no image") };
  return { ok: true, image: `data:${img?.inlineData?.mimeType || img?.inline_data?.mime_type || "image/png"};base64,${data}`, provider: "gemini" };
}

async function viaOpenRouter(mime: string, b64: string, prompt: string): Promise<EditResult | "next"> {
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${OPENROUTER_KEY}`, "x-title": "Emily Nail Bar try-on" },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      modalities: ["image", "text"],
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } }] }],
    }),
  }).catch(() => null);
  if (!r) return "next";
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("[try-on] openrouter", r.status); return "next"; }
  const url: string | undefined = j?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url?.startsWith("data:image/")) return { ok: false, kind: "refused", detail: "no image" };
  return { ok: true, image: url, provider: "openrouter" };
}

export async function editImage(mime: string, b64: string, prompt: string): Promise<EditResult> {
  const keys = GEMINI_KEYS.filter((k) => !isBenched(k));
  // if every key is resting, still try them all before giving up on Gemini
  for (const key of keys.length ? keys : GEMINI_KEYS) {
    const res = await viaGemini(key, mime, b64, prompt);
    if (res !== "next") return res;
  }
  if (OPENROUTER_KEY) {
    const res = await viaOpenRouter(mime, b64, prompt);
    if (res !== "next") return res;
  }
  return { ok: false, kind: "unavailable", detail: "all providers failed" };
}
