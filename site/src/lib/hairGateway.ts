// Server-only adapter, called exclusively by the Node.js try-on route.
export const HAIR_GATEWAY_MODEL = "google/gemini-3.1-flash-lite-image";
const ENDPOINT = "https://ai-gateway.vercel.sh/v1/chat/completions";
const MAX_OUTPUT = 4_000_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

type EditResult =
  | { ok: true; image: string }
  | { ok: false; kind: "refused" | "unavailable"; status?: number };

export function isHairImage(url: unknown, limit: number): url is string {
  if (typeof url !== "string" || url.length > limit) return false;
  const match = DATA_URL.exec(url);
  if (!match) return false;
  const [_, mime, base64] = match;
  if (base64.length % 4 === 1) return false;
  const header = Buffer.from(base64.slice(0, 20), "base64");
  if (mime === "image/jpeg") return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  if (mime === "image/png") return header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
}

// Bound response/body memory even if there is no reliable Content-Length.
export async function boundedJson(stream: ReadableStream<Uint8Array> | null, max: number): Promise<unknown> {
  if (!stream) throw new Error("Missing body");
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw new RangeError("Body too large");
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (e) {
    await reader.cancel().catch(() => undefined);
    throw e;
  } finally { reader.releaseLock(); }
}

export async function viaHairGateway(oidc: string, image: string, prompt: string, request: typeof fetch = fetch): Promise<EditResult> {
  try {
    const response = await request(ENDPOINT, {
      method: "POST",
      body: JSON.stringify({
        model: HAIR_GATEWAY_MODEL,
        stream: false,
        modalities: ["text", "image"],
        messages: [{ role: "user", content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: image } },
        ] }],
        providerOptions: {
          gateway: { only: ["google", "vertex"], zeroDataRetention: true, disallowPromptTraining: true },
          google: { responseModalities: ["TEXT", "IMAGE"] },
        },
      }),
      headers: { authorization: `Bearer ${oidc}`, "content-type": "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(35_000),
    });
    if (!response.ok) return { ok: false, kind: "unavailable", status: response.status };
    // Only the documented image data URL is accepted; never fetch URLs returned by the model.
    const data = await boundedJson(response.body, MAX_OUTPUT + 20_000) as {
      choices?: { message?: { images?: { image_url?: { url?: unknown } }[] } }[];
    };
    const result = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!isHairImage(result, MAX_OUTPUT) || result === image) return { ok: false, kind: "refused" };
    return { ok: true, image: result };
  } catch { return { ok: false, kind: "unavailable" }; }
}
