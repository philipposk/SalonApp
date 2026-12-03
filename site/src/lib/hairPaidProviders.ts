// Server-only: the provider keys must never be exposed to the client or logged.
import { boundedJson, isHairImage } from "./hairGateway";

const OUTPUT_LIMIT = 4_000_000;
const LIMIT = OUTPUT_LIMIT + 20_000;
export const OPENAI_HAIR_MODEL = "gpt-image-2.6-sunburst";
export const OPENROUTER_HAIR_MODEL = "black-forest-labs/flux-3-image-klein";
type Failed = { ok: false; kind: "refused" | "unavailable" | "not_routed"; status?: number };
export type PaidEditUsage = { imageInput: number; textInput: number; output: number };
export type PaidEditResult = { ok: true; image: string; usage?: PaidEditUsage } | Failed;

function openAiUsage(data: unknown): PaidEditUsage | undefined {
  const usage = (data as { usage?: {
    total_tokens?: unknown; input_tokens?: unknown; output_tokens?: unknown;
    input_tokens_details?: { image_tokens?: unknown; text_tokens?: unknown };
  } } | null)?.usage;
  const imageInput = usage?.input_tokens_details?.image_tokens;
  const textInput = usage?.input_tokens_details?.text_tokens;
  const output = usage?.output_tokens;
  const count = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 1_000_000;
  if (!count(imageInput) || !count(textInput) || !count(output) || usage?.input_tokens !== imageInput + textInput
      || usage?.total_tokens !== imageInput + textInput + output) return undefined;
  return { imageInput, textInput, output };
}

function imageResult(data: unknown, original: string): PaidEditResult {
  const img = (data as { data?: { b64_json?: unknown; media_type?: unknown }[] } | null)?.data?.[0];
  const b64 = img?.b64_json;
  if (typeof b64 !== "string" || b64.length > OUTPUT_LIMIT) return { ok: false, kind: "refused" };
  const declared = img?.media_type;
  const mime = declared === "image/png" || declared === "image/webp" || declared === "image/jpeg"
    ? declared : (b64.startsWith("iVBOR") ? "image/png" : b64.startsWith("UklGR") ? "image/webp" : "image/jpeg");
  const url = `data:${mime};base64,${b64}`;
  if (!isHairImage(url, OUTPUT_LIMIT) || url === original) return { ok: false, kind: "refused" };
  return { ok: true, image: url };
}

// The UI re-encodes photos to JPEG with a 768px longest edge. Enforce the
// size on the server too: a small compressed file can still be a huge image.
export function isPaidHairPhoto(image: string): boolean {
  const prefix = "data:image/jpeg;base64,";
  if (!image.startsWith(prefix)) return false;
  const jpeg = Buffer.from(image.slice(prefix.length), "base64");
  if (jpeg.length < 10 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return false;
  let at = 2;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff) {
    while (at < jpeg.length && jpeg[at] === 0xff) at++;
    if (at + 2 >= jpeg.length) return false;
    const marker = jpeg[at++];
    if (marker === 0xda || marker === 0xd9) return false;
    const length = jpeg.readUInt16BE(at);
    if (length < 2 || at + length > jpeg.length) return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (length < 8) return false;
      const h = jpeg.readUInt16BE(at + 3);
      const w = jpeg.readUInt16BE(at + 5);
      return w >= 64 && h >= 64 && w <= 768 && h <= 768;
    }
    at += length;
  }
  return false;
}

export async function viaOpenAi(key: string, image: string, prompt: string, request: typeof fetch = fetch): Promise<PaidEditResult> {
  const base64 = image.slice("data:image/jpeg;base64,".length);
  const form = new FormData();
  form.set("image[]", new Blob([Buffer.from(base64, "base64")], { type: "image/jpeg" }), "selfie.jpg");
  form.set("model", OPENAI_HAIR_MODEL);
  form.set("prompt", prompt);
  form.set("quality", "medium");
  form.set("complexity", "low");
  form.set("size", "1024x1024");
  form.set("n", "1");
  form.set("output_format", "jpeg");
  try {
    const response = await request("https://api.openai.com/v1/images/edits", {
      method: "POST", body: form, headers: { authorization: `Bearer ${key}` },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(38_000),
    });
    if (!response.ok) return { ok: false, kind: "unavailable", status: response.status };
    const data = await boundedJson(response.body, LIMIT);
    const result = imageResult(data, image);
    const usage = result.ok ? openAiUsage(data) : undefined;
    return result.ok && usage ? { ...result, usage } : result;
  } catch { return { ok: false, kind: "unavailable" }; }
}

export async function viaOpenRouter(key: string, image: string, prompt: string, zdr: boolean, request: typeof fetch = fetch): Promise<PaidEditResult> {
  try {
    const response = await request("https://openrouter.ai/api/v1/images", {
      method: "POST",
      body: JSON.stringify({
        model: OPENROUTER_HAIR_MODEL, prompt, n: 1, response_format: "b64_json", aspect_ratio: "1:1", resolution: "1K",
        input_references: [{ type: "image_url", image_url: { url: image } }],
        provider: { only: ["black-forest-labs"], allow_fallbacks: false, data_collection: "deny", ...(zdr ? { zdr: true } : {}) },
      }),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(18_000),
    });
    if (response.status === 404) {
      // Only the documented router filter error, before any upstream call, is
      // eligible for fallback. Never assume a network error/timeout is unbilled.
      const body = await boundedJson(response.body, 12_000) as { error?: { code?: unknown; message?: unknown; metadata?: unknown } } | null;
      const error = body?.error;
      const noUpstream = error?.code === 404 && error.message === `No endpoint found for model "${OPENROUTER_HAIR_MODEL}"` && error.metadata == null;
      return { ok: false, kind: noUpstream ? "not_routed" : "unavailable", status: 404 };
    }
    if (!response.ok) return { ok: false, kind: "unavailable", status: response.status };
    return imageResult(await boundedJson(response.body, LIMIT), image);
  } catch { return { ok: false, kind: "unavailable" }; }
}
