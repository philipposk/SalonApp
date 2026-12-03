import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sb } from "@/lib/supabase";
import { hairPrompt, hairStyles, nailDesigns, nailLengths, nailPrompt, nailShapes, TRYON_DAILY_CAP, TRYON_PER_VISITOR_DAY } from "@/lib/tryon";
import { editImage, imageEditConfigured } from "@/lib/imageEdit";

// AI nail and hairstyle previews. The photo is sent to the image model and the result returned;
// nothing is stored. Spend is capped per visitor and per day (see site_tryon_take).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

const enabled = () => Boolean(imageEditConfigured && (sb() ? SECRET : process.env.NODE_ENV === "development"));

export async function GET(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ enabled: false, left: 0 });
  const q = await quota(visitorId(req), 0);
  if (q.reason === "unavailable" || q.reason === "unauthorized") return NextResponse.json({ enabled: false, left: 0 });
  return NextResponse.json({ enabled: true, left: q.ok ? q.left : 0, reason: q.reason });
}

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: "AI previews aren't switched on yet." }, { status: 503 });
  let body: { kind?: string; style?: string; design?: string; shape?: string; length?: string; image?: string; consent?: boolean };
  if (Number(req.headers.get("content-length")) > MAX_B64 + 1024) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const nails = body.kind === "nails";
  if (!nails && body.kind !== "hair") return NextResponse.json({ error: "Bad request." }, { status: 400 });
  if (!nails && body.consent !== true) return NextResponse.json({ error: "Consent is required for AI photo processing." }, { status: 400 });
  // The prompt is always built here from known ids; no visitor text reaches the model.
  let prompt = "";
  if (nails) {
    const design = nailDesigns.find((d) => d.id === body.design);
    // omitted options mean "keep my own"; anything else must be a known id
    const shape = nailShapes.find((s) => s.id === (body.shape === undefined ? "natural" : body.shape));
    const length = nailLengths.find((l) => l.id === (body.length === undefined ? "natural" : body.length));
    if (design && shape && length) prompt = nailPrompt(design, shape.id, length.id);
  } else {
    const style = hairStyles.find((s) => s.id === body.style);
    if (style) prompt = hairPrompt(style);
  }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof body.image === "string" ? body.image : "");
  if (!prompt || !m) return NextResponse.json({ error: nails ? "Please choose a photo and a design." : "Please choose a photo and a style." }, { status: 400 });
  if (m[2].length > MAX_B64) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });

  const visitor = visitorId(req);
  const q = await quota(visitor, 1);
  if (!q.ok) {
    if (q.reason === "unavailable" || q.reason === "unauthorized") return NextResponse.json({ error: "AI previews are taking a break. Please try again later.", left: 0 }, { status: 503 });
    const msg = q.reason === "cap"
      ? "We've hit today's limit for previews. Please try again tomorrow."
      : "You've used today's previews. Come back tomorrow for more!";
    return NextResponse.json({ error: msg, left: 0 }, { status: 429 });
  }

  const res = await editImage(m[1], m[2], prompt);
  if (res.ok) return NextResponse.json({ image: res.image, left: q.left }, { headers: { "Cache-Control": "private, no-store" } });
  console.error("[try-on] failed", res.kind, res.detail);
  const back = await quota(visitor, -1);
  return res.kind === "refused"
    ? NextResponse.json({ error: nails ? "We couldn't paint the nails in this photo. Try the back of your hand in good light, with all your nails showing." : "We couldn't restyle this photo. Try a clear, front-facing selfie with your hair visible.", left: back.left }, { status: 422 })
    : NextResponse.json({ error: "The preview couldn't be made right now. Please try again later.", left: back.left }, { status: 502 });
}
