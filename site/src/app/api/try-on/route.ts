import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import { sb } from "@/lib/supabase";
import { hairPrompt, hairStyles } from "@/lib/tryon";
import { boundedJson, isHairImage, viaHairGateway } from "@/lib/hairGateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function limit(value: string | undefined, defaultValue: number, max: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : defaultValue;
}
const PER_VISITOR = limit(process.env.TRYON_PER_VISITOR_DAY, 2, 4);
const CAP = limit(process.env.TRYON_DAILY_CAP, 8, 20);
const SECRET = process.env.TRYON_SECRET || "";
const MAX_PHOTO = 1_000_000; // base64 characters; resized on the client
const MAX_BODY = MAX_PHOTO + 2048;

function visitorId(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", process.env.TRYON_SALT || SECRET).update(ip).digest("hex").slice(0, 32);
}

type Quota = { ok: boolean; left: number; reason?: string };

async function quota(visitor: string, delta: 0 | 1): Promise<Quota | null> {
  const db = sb();
  if (!db || !SECRET) return null;
  try {
    const { data, error } = await db.rpc("site_tryon_use", {
      p_secret: SECRET, p_visitor: visitor, p_per_day: PER_VISITOR, p_cap: CAP, p_delta: delta,
    }).abortSignal(AbortSignal.timeout(4500));
    if (error || !data || typeof data.ok !== "boolean" || !Number.isInteger(data.left) || data.left < 0 || data.reason === "unauthorized") return null;
    return data as Quota;
  } catch { return null; }
}

const configuredToken = () => process.env.TRYON_HAIR_GATEWAY_ENABLED === "1" && SECRET && sb()
  ? getVercelOidcToken().catch(() => null) : Promise.resolve(null);
const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest) {
  if (!await configuredToken()) return json({ enabled: false, left: 0 });
  const q = await quota(visitorId(req), 0);
  return q ? json({ enabled: true, left: q.ok ? q.left : 0, reason: q.reason }) : json({ enabled: false, left: 0 });
}

export async function POST(req: NextRequest) {
  const oidc = await configuredToken();
  if (!oidc) return json({ error: "unavailable" }, 503);
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return json({ error: "origin" }, 403);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "bad_request" }, 415);
  if (Number(req.headers.get("content-length")) > MAX_BODY) return json({ error: "too_large" }, 413);
  let body: { kind?: string; style?: string; image?: unknown; consent?: boolean } | null;
  try { body = await boundedJson(req.body, MAX_BODY) as typeof body; }
  catch (e) { return e instanceof RangeError ? json({ error: "too_large" }, 413) : json({ error: "bad_request" }, 400); }
  if (!body || body.kind !== "hair") return json({ error: "bad_request" }, 400);
  if (body.consent !== true) return json({ error: "consent_required" }, 400);
  const style = hairStyles.find((s) => s.id === body.style && !["balayage", "copper", "platinum"].includes(s.id));
  if (!style || !isHairImage(body.image, MAX_PHOTO)) return json({ error: "bad_photo_or_style" }, 400);

  const q = await quota(visitorId(req), 1);
  if (!q) return json({ error: "unavailable" }, 503);
  if (!q.ok) return json({ error: "quota", left: 0 }, 429);
  // Count every attempt, including failures/timeouts: failed or lost responses can still cost money.
  const result = await viaHairGateway(oidc, body.image, hairPrompt(style));
  if (result.ok) return json({ image: result.image, left: q.left });
  if (result.kind === "refused") return json({ error: "try_another_photo", left: q.left }, 422);
  if (result.status) console.warn("[hair-try-on] gateway unavailable", result.status);
  return json({ error: "unavailable", left: q.left }, 502);
}
