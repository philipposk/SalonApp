import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sb } from "@/lib/supabase";
import { hairPrompt, hairStyles, TRYON_DAILY_CAP, TRYON_PER_VISITOR_DAY } from "@/lib/tryon";

// AI hairstyle preview. The photo is sent to the image model and the result returned;
// nothing is stored. Spend is capped per visitor and per day (see site_tryon_take).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || "";
const MODELS = Array.from(new Set([process.env.TRYON_MODEL, "gemini-2.5-flash-image", "gemini-3.1-flash-image-preview"].filter(Boolean))) as string[];
const PER_VISITOR = Number(process.env.TRYON_PER_VISITOR_DAY) || TRYON_PER_VISITOR_DAY;
const CAP = Number(process.env.TRYON_DAILY_CAP) || TRYON_DAILY_CAP;
const SECRET = process.env.TRYON_SECRET || "";
const MAX_B64 = 2_500_000; // ~1.8 MB photo; the browser sends ~150 KB

// Counter for local development without a database (per process).
const mem = new Map<string, number>();

function visitorId(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  const ua = req.headers.get("user-agent") || "";
  return createHash("sha256").update(`${ip}|${ua}|${process.env.TRYON_SALT || "emily-tryon"}`).digest("hex").slice(0, 32);
}

type Quota = { ok: boolean; left: number; reason?: string };

// delta: 0 = check, 1 = use one preview, -1 = give one back after a failed AI call
async function quota(visitor: string, delta: 0 | 1 | -1): Promise<Quota> {
  const db = sb();
  if (db) {
    // Fail closed: without the server secret or a working counter, no AI spend.
    if (!SECRET) return { ok: false, left: 0, reason: "unavailable" };
    const { data, error } = await db.rpc("site_tryon_use", { p_secret: SECRET, p_visitor: visitor, p_per_day: PER_VISITOR, p_cap: CAP, p_delta: delta });
    if (!error && data) return data as Quota;
    console.error("[try-on] quota check failed", error?.message);
    return { ok: false, left: 0, reason: "unavailable" };
  }
  // Local development without a database: per-process counter.
  const day = new Date().toISOString().slice(0, 10);
  for (const k of Array.from(mem.keys())) if (!k.startsWith(day)) mem.delete(k);
  const mine = mem.get(`${day}:${visitor}`) || 0;
  const total = mem.get(`${day}:*`) || 0;
  if (delta < 0) {
    if (mine > 0) { mem.set(`${day}:${visitor}`, mine - 1); mem.set(`${day}:*`, total - 1); }
    return { ok: true, left: Math.min(PER_VISITOR - mine + 1, CAP - total + 1) };
  }
  if (mine >= PER_VISITOR) return { ok: false, left: 0, reason: "visitor" };
  if (total >= CAP) return { ok: false, left: 0, reason: "cap" };
  if (delta > 0) { mem.set(`${day}:${visitor}`, mine + 1); mem.set(`${day}:*`, total + 1); }
  return { ok: true, left: Math.min(PER_VISITOR - mine, CAP - total) - delta };
}

const enabled = () => Boolean(KEY && (SECRET || !sb()));

export async function GET(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ enabled: false, left: 0 });
  const q = await quota(visitorId(req), 0);
  if (q.reason === "unavailable") return NextResponse.json({ enabled: false, left: 0 });
  return NextResponse.json({ enabled: true, left: q.ok ? q.left : 0, reason: q.reason });
}

type GeminiPart = { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } };

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: "AI previews aren't switched on yet." }, { status: 503 });
  let body: { style?: string; image?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  const style = hairStyles.find((s) => s.id === body.style);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(body.image || "");
  if (!style || !m) return NextResponse.json({ error: "Please choose a photo and a style." }, { status: 400 });
  if (m[2].length > MAX_B64) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });

  const visitor = visitorId(req);
  const q = await quota(visitor, 1);
  if (!q.ok) {
    if (q.reason === "unavailable") return NextResponse.json({ error: "AI previews are taking a break. Please try again later.", left: 0 }, { status: 503 });
    const msg = q.reason === "cap"
      ? "We've hit today's limit for AI previews. Please try again tomorrow, or try nail designs, which are unlimited."
      : "You've used today's AI previews. Come back tomorrow for more!";
    return NextResponse.json({ error: msg, left: 0 }, { status: 429 });
  }

  const payload = {
    contents: [{ role: "user", parts: [{ inline_data: { mime_type: m[1], data: m[2] } }, { text: hairPrompt(style) }] }],
    generationConfig: { responseModalities: ["IMAGE"] },
  };
  let lastErr = "";
  for (const model of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify(payload),
    }).catch((e) => { lastErr = String(e); return null; });
    if (!r) continue;
    if (r.status === 404) { lastErr = `model ${model} not found`; continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("[try-on] model error", r.status, JSON.stringify(j).slice(0, 400));
      const back = await quota(visitor, -1);
      return NextResponse.json({ error: "The preview couldn't be made right now. Please try again in a minute.", left: back.left }, { status: 502 });
    }
    const parts: GeminiPart[] = j?.candidates?.[0]?.content?.parts || [];
    const img = parts.find((p) => p.inlineData || p.inline_data);
    const data = img?.inlineData?.data || img?.inline_data?.data;
    const mime = img?.inlineData?.mimeType || img?.inline_data?.mime_type || "image/png";
    if (!data) {
      console.error("[try-on] no image returned", JSON.stringify(j).slice(0, 400));
      const back = await quota(visitor, -1);
      return NextResponse.json({ error: "We couldn't restyle this photo. Try a clear, front-facing selfie with your hair visible.", left: back.left }, { status: 422 });
    }
    return NextResponse.json({ image: `data:${mime};base64,${data}`, left: q.left });
  }
  console.error("[try-on] all models failed", lastErr);
  const back = await quota(visitor, -1);
  return NextResponse.json({ error: "The preview couldn't be made right now. Please try again later.", left: back.left }, { status: 502 });
}
