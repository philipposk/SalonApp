import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import { sb } from "@/lib/supabase";
import { haircutColours, hairPrompt, hairStyles } from "@/lib/tryon";
import { boundedJson, isHairImage, viaHairGateway } from "@/lib/hairGateway";
import { isPaidHairPhoto, viaOpenAi, viaOpenRouter } from "@/lib/hairPaidProviders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 70;

function limit(value: string | undefined, defaultValue: number, max: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : defaultValue;
}
const PER_VISITOR = limit(process.env.TRYON_PER_VISITOR_DAY, 2, 4);
const CAP = limit(process.env.TRYON_DAILY_CAP, 8, 60);
const MONTH_CAP = limit(process.env.TRYON_PAID_MONTHLY_ATTEMPTS, 4, 16);
const PAID_CAP = {
  openai: limit(process.env.TRYON_OPENAI_MONTHLY_ATTEMPTS, 4, 16),
  openrouter: limit(process.env.TRYON_OPENROUTER_MONTHLY_ATTEMPTS, 4, 16),
};
const SECRET = process.env.TRYON_SECRET || "";
const MAX_PHOTO = 1_000_000; // base64 characters; resized on the client
const MAX_BODY = MAX_PHOTO + 2048;

function visitorId(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", process.env.TRYON_SALT || SECRET).update(ip).digest("hex").slice(0, 32);
}

type Quota = { ok: boolean; left: number; reason?: string };
type PaidProvider = "openai" | "openrouter";
type Retention = "zdr" | "standard";
type OpenAi = { provider: "openai"; key: string; retention: Retention };
type OpenRouter = { provider: "openrouter"; key: string; retention: Retention };
type Config =
  | { provider: "gateway"; oidc: string; policy: "gateway-v1" }
  | (OpenAi & { policy: string })
  | (OpenRouter & { policy: string; fallback: OpenAi | null });

function validatedQuota(data: Quota | null | undefined): Quota | null {
  return data && typeof data.ok === "boolean" && Number.isInteger(data.left) && data.left >= 0
    && (!data.reason || ["visitor", "cap", "month_cap"].includes(data.reason)) ? data : null;
}

async function quota(visitor: string, delta: 0 | 1): Promise<Quota | null> {
  const db = sb();
  if (!db || !SECRET) return null;
  try {
    const { data, error } = await db.rpc("site_tryon_use", {
      p_secret: SECRET, p_visitor: visitor, p_per_day: PER_VISITOR, p_cap: CAP, p_delta: delta,
    }).abortSignal(AbortSignal.timeout(2500));
    return error ? null : validatedQuota(data);
  } catch { return null; }
}

async function paid(provider: PaidProvider, consume: boolean): Promise<Quota | null> {
  const db = sb();
  if (!db || !SECRET) return null;
  try {
    const { data, error } = await db.rpc("site_tryon_paid_use", {
      p_secret: SECRET, p_provider: provider, p_provider_cap: PAID_CAP[provider],
      p_month_cap: MONTH_CAP, p_consume: consume,
    }).abortSignal(AbortSignal.timeout(2500));
    return error ? null : validatedQuota(data);
  } catch { return null; }
}

async function configured(): Promise<Config | null> {
  if (!SECRET || !sb()) return null;
  const provider = process.env.TRYON_HAIR_PROVIDER ?? "gateway";
  if (provider === "gateway") {
    if (process.env.TRYON_HAIR_GATEWAY_ENABLED !== "1") return null;
    const oidc = await getVercelOidcToken().catch(() => null);
    return oidc ? { provider, oidc, policy: "gateway-v1" } : null;
  }
  // Operator attestation: provider key + billing safeguards + retention verified per runbook.
  if (process.env.TRYON_HAIR_PAID_CONFIG_VERIFIED !== "1") return null;
  const openAiKey = process.env.TRYON_HAIR_OPENAI_API_KEY;
  const openAiRetention = process.env.TRYON_HAIR_OPENAI_RETENTION;
  const openai: OpenAi | null = process.env.TRYON_HAIR_OPENAI_ENABLED === "1" && openAiKey
    && (openAiRetention === "zdr" || openAiRetention === "standard")
    ? { provider: "openai", key: openAiKey, retention: openAiRetention } : null;
  if (provider === "openai") return openai ? { ...openai, policy: `openai-${openai.retention}-v1` } : null;
  if (provider !== "openrouter" || process.env.TRYON_HAIR_OPENROUTER_ENABLED !== "1") return null;
  const key = process.env.TRYON_HAIR_OPENROUTER_API_KEY;
  const retention = process.env.TRYON_HAIR_OPENROUTER_RETENTION;
  if (!key || (retention !== "zdr" && retention !== "standard")) return null;
  const wantsFallback = process.env.TRYON_HAIR_OPENAI_FALLBACK_ENABLED === "1";
  // A missing requested fallback is a configuration error, not permission to change the consent.
  if (wantsFallback && !openai) return null;
  const fallback = wantsFallback ? openai : null;
  return { provider, key, retention, fallback, policy: `openrouter-${retention}${fallback ? `+openai-${fallback.retention}` : ""}-v1` };
}

async function availablePaid(config: Exclude<Config, { provider: "gateway" }>): Promise<number | null> {
  const primary = paid(config.provider, false);
  const fallback = config.provider === "openrouter" && config.fallback
    ? paid("openai", false) : Promise.resolve({ ok: true, left: 0 });
  const [a, b] = await Promise.all([primary, fallback]);
  return a && b ? Math.max(a.left, b.left) : null;
}

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// An operator can exercise the production database and exact deployment without
// opening the public form. No token is ever sent to the browser or written to logs.
function canUseCanary(req: NextRequest) {
  if ((process.env.TRYON_HAIR_PROVIDER ?? "gateway") === "gateway") return true;
  if (process.env.TRYON_HAIR_PUBLIC_ENABLED === "1") return true;
  const expected = process.env.TRYON_HAIR_CANARY_TOKEN;
  if (!expected || expected.length < 32) return false;
  const offered = req.headers.get("x-emily-hair-canary") ?? "";
  const digest = (value: string) => createHmac("sha256", expected).update(value).digest();
  return timingSafeEqual(digest(offered), digest(expected));
}

export async function GET(req: NextRequest) {
  if (!canUseCanary(req)) return json({ enabled: false, left: 0 });
  const config = await configured();
  if (!config) return json({ enabled: false, left: 0 });
  const [q, monthly] = await Promise.all([
    quota(visitorId(req), 0), config.provider === "gateway" ? Number.POSITIVE_INFINITY : availablePaid(config),
  ]);
  if (!q || monthly === null) return json({ enabled: false, left: 0 });
  return json({ enabled: true, left: Math.min(q.left, monthly), reason: !monthly ? "month_cap" : q.reason, policy: config.policy });
}

export async function POST(req: NextRequest) {
  if (!canUseCanary(req)) return json({ error: "unavailable" }, 503);
  const config = await configured();
  if (!config) return json({ error: "unavailable" }, 503);
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return json({ error: "origin" }, 403);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "bad_request" }, 415);
  if (Number(req.headers.get("content-length")) > MAX_BODY) return json({ error: "too_large" }, 413);
  let body: { kind?: string; style?: string; colour?: unknown; image?: unknown; consent?: boolean; policy?: string } | null;
  try { body = await boundedJson(req.body, MAX_BODY) as typeof body; }
  catch (e) { return e instanceof RangeError ? json({ error: "too_large" }, 413) : json({ error: "bad_request" }, 400); }
  if (!body || body.kind !== "hair") return json({ error: "bad_request" }, 400);
  if (body.consent !== true || body.policy !== config.policy) return json({ error: "consent_required" }, 400);
  const style = hairStyles.find((s) => s.id === body.style && !["balayage", "copper", "platinum"].includes(s.id));
  const colour = body.colour === undefined ? undefined : haircutColours.find((preset) => preset.id === body.colour);
  if (body.colour !== undefined && !colour) return json({ error: "bad_colour" }, 400);
  const image = body.image;
  if (!style || !isHairImage(image, MAX_PHOTO) || (config.provider !== "gateway" && !isPaidHairPhoto(image))) return json({ error: "bad_photo_or_style" }, 400);

  const q = await quota(visitorId(req), 1);
  if (!q) return json({ error: "unavailable" }, 503);
  if (!q.ok) return json({ error: "quota", left: 0 }, 429);
  const prompt = hairPrompt(style, colour);
  let left = q.left;

  const providerResult = async () => {
    if (config.provider === "gateway") return viaHairGateway(config.oidc, image, prompt);
    const primary = await paid(config.provider, true);
    if (!primary) return null; // No paid call when the monthly reservation RPC is unavailable.
    left = Math.min(q.left, primary.left);
    if (config.provider === "openai") return primary.ok ? viaOpenAi(config.key, image, prompt) : "quota";
    if (!primary.ok && !config.fallback) return "quota";
    if (primary.ok) {
      const result = await viaOpenRouter(config.key, image, prompt, config.retention === "zdr");
      if (result.ok || result.kind !== "not_routed" || !config.fallback) return result;
    }
    // Router had no reservation or explicitly filtered out every upstream.
    // The fallback still requires a separate reservation before dispatch.
    if (!config.fallback) return "quota";
    const fallback = await paid("openai", true);
    if (!fallback) return null;
    if (!fallback.ok) return "quota";
    left = Math.min(q.left, Math.max(left, fallback.left));
    return viaOpenAi(config.fallback.key, image, prompt);
  };

  // Count every attempt, including failures/timeouts: failed or lost responses can still cost money.
  const result = await providerResult();
  if (!result) return json({ error: "unavailable" }, 503);
  if (result === "quota") return json({ error: "quota", left: 0 }, 429);
  if (result.ok) return json({ image: result.image, left });
  if (result.kind === "refused") return json({ error: "try_another_photo", left }, 422);
  if (result.status) console.warn("[hair-try-on] provider unavailable", config.provider, result.status);
  return json({ error: "unavailable", left }, 502);
}
