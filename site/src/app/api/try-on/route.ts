import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import { createClient } from "@supabase/supabase-js";
import { sb } from "@/lib/supabase";
import { haircutColours, hairPrompt, hairStyles } from "@/lib/tryon";
import { boundedJson, isHairImage, viaHairGateway } from "@/lib/hairGateway";
import { isPaidHairPhoto, OPENAI_HAIR_MODEL, viaOpenAi, viaOpenRouter, type PaidEditResult, type PaidEditUsage } from "@/lib/hairPaidProviders";
import { resolveHairTryOnIdentity, type HairTryOnIdentity } from "@/lib/hairTryOnIdentity";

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
// Off only for legacy deployments during the supervised pricing/ledger cutover.
const LIFETIME_REQUIRED = process.env.TRYON_HAIR_LIFETIME_BUDGET_REQUIRED === "1";
const IDENTITY_SECRET = process.env.TRYON_HAIR_IDENTITY_SECRET || "";
const LIFETIME_PROFILE = `openai:${OPENAI_HAIR_MODEL}:edit:medium:low:1024x1024:n1:jpeg768:v1`;
const UUID4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const MAX_PHOTO = 1_000_000; // base64 characters; resized on the client
const MAX_BODY = MAX_PHOTO + 2048;

function visitorId(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", process.env.TRYON_SALT || SECRET).update(ip).digest("hex").slice(0, 32);
}

type Quota = { ok: boolean; left: number; reason?: string; resetAt?: string; adminMode?: true; estimatedAttemptCents?: number | null };
type HairIdentity = Extract<HairTryOnIdentity, { ok: true }>;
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

const lifetimeReasons = new Set(["email_needed","daily_user_cap","daily_budget","daily_attempts","lifetime_cap","duplicate"]);
function lifetimeDb(bearer: string | null) {
  if (!bearer) return sb();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  // Never set the bearer on the app's shared client; Supabase and the database
  // must see the verified identity for this particular request only.
  return createClient(url, key, {
    db: { schema: "salon" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${bearer}` },
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

async function lifetime(identity: HairIdentity, bearer: string | null, requestId: string | null): Promise<Quota | null> {
  try {
    const db = lifetimeDb(bearer);
    if (!db || !SECRET) return null;
    const { data, error } = await db.rpc("site_tryon_lifetime_gate", {
      p_secret: SECRET, p_profile: LIFETIME_PROFILE, p_request_id: requestId,
      p_browser_bucket: identity.browserBucket, p_account_bucket: identity.verifiedBucket ?? null,
    }).abortSignal(AbortSignal.timeout(2500));
    const verified = !!bearer && identity.tier === "verified";
    const confirmedAdmin = verified && data?.admin_mode === true;
    if (error || !data || typeof data.ok !== "boolean" || !Number.isInteger(data.left) ||
      data.left < 0 || data.left > (confirmedAdmin ? 60 : 6)) return null;
    // This private log signal follows the durable alert row, not a balance
    // estimate supplied by the browser. The public response never includes it.
    if (!requestId && process.env.VERCEL_ENV === "production") {
      if (data.alert_threshold_crossed === true) console.info("emily-hair-budget-alert-v1");
      if (Array.isArray(data.quota_six_events)) for (const id of data.quota_six_events.slice(0,20)) {
        if (typeof id === "string" && UUID4.test(id)) console.info(`emily-hair-quota-six-v1 ${id}`);
      }
    }
    const adminMode = !requestId && confirmedAdmin;
    const adminCost = Number.isSafeInteger(data.estimated_attempt_cents) && data.estimated_attempt_cents > 0
      ? data.estimated_attempt_cents as number : null;
    // A validated admin can see that the estimate is unknown if the approved
    // pricing or gate is unavailable, but still cannot authorize a preview.
    if (data.reason === "unavailable" && adminMode && !data.ok && data.left === 0)
      return { ok:false, left:0, reason:"unavailable", adminMode:true, estimatedAttemptCents:null };
    if ((data.reason !== undefined && !lifetimeReasons.has(data.reason)) || (!data.ok && (data.left !== 0 || !data.reason))
      || (data.ok && data.reason === "duplicate")) return null;
    const resetAt = typeof data.reset_at === "string" && Number.isFinite(Date.parse(data.reset_at))
      ? new Date(data.reset_at).toISOString() : undefined;
    return { ok: data.ok, left: data.left, reason: data.reason, resetAt,
      ...(adminMode ? { adminMode:true as const, estimatedAttemptCents:adminCost } : {}) };
  } catch { return null; }
}

async function observeLifetime(requestId: string, usage: PaidEditUsage) {
  const db = sb();
  if (!db || !SECRET) return;
  try {
    await db.rpc("site_tryon_lifetime_observe", {
      p_secret: SECRET, p_request_id: requestId, p_image_input: usage.imageInput, p_text_input: usage.textInput, p_output: usage.output,
    }).abortSignal(AbortSignal.timeout(1500));
  } catch { /* The full conservative hold remains in the ledger. */ }
}

async function configured(): Promise<Config | null> {
  if (!SECRET || !sb()) return null;
  const provider = process.env.TRYON_HAIR_PROVIDER ?? "gateway";
  if (LIFETIME_REQUIRED && provider !== "openai") return null; // No alternate billable path may bypass this ledger.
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

async function lifetimeIdentity(req: NextRequest) {
  const db = sb();
  let bearer: string | null = null;
  const identity = await resolveHairTryOnIdentity(req, {
    secret: IDENTITY_SECRET,
    getUser: db ? async (jwt) => {
      const verified = await db.auth.getUser(jwt);
      if (!verified.error && verified.data.user) bearer = jwt;
      return verified;
    } : undefined,
  });
  return { identity, bearer: identity.ok && identity.tier === "verified" ? bearer : null };
}

function quotaJson(body: object, status: number, identity: HairIdentity) {
  const result = json({ ...body, quotaMode: "browser_email" }, status);
  if (identity.cookie) result.cookies.set(identity.cookie.name, identity.cookie.value, identity.cookie.options);
  return result;
}

function identityFailure(reason: Extract<HairTryOnIdentity, { ok: false }>["reason"]) {
  return reason === "invalid_authorization" ? 401 : reason === "email_unverified" ? 403 : 503;
}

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
  if (LIFETIME_REQUIRED) {
    const { identity, bearer } = await lifetimeIdentity(req);
    if (!identity.ok) return json({ enabled: false, left: 0 }, identityFailure(identity.reason));
    if (identity.tier === "verified" && !bearer) return quotaJson({ enabled: false, left: 0 }, 503, identity);
    const q = await lifetime(identity, bearer, null);
    if (!q) return quotaJson({ enabled: false, left: 0 }, 200, identity);
    const optIn = new URL(req.url).searchParams.getAll("quota");
    const disclose = optIn.length === 1 && optIn[0] === "v2" && q.adminMode === true;
    return quotaJson({ enabled: q.reason !== "unavailable", left: q.left,
      reason: q.reason === "unavailable" ? undefined : q.reason, resetAt: q.resetAt, policy: config.policy,
      ...(disclose ? { adminMode: true, estimatedAttemptCents: q.estimatedAttemptCents ?? null } : {}) }, 200, identity);
  }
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
  if ((origin || LIFETIME_REQUIRED) && origin !== req.nextUrl.origin) return json({ error: "origin" }, 403);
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

  const requestId = req.headers.get("idempotency-key");
  if (LIFETIME_REQUIRED && !UUID4.test(requestId ?? "")) return json({ error: "bad_request" }, 400);
  let identity: HairIdentity | undefined;
  let bearer: string | null = null;
  if (LIFETIME_REQUIRED) {
    const resolved = await lifetimeIdentity(req);
    const verified = resolved.identity;
    if (!verified.ok) return json({ error: verified.reason }, identityFailure(verified.reason));
    if (!verified.hadValidCookie) return quotaJson({ error: "browser_required" }, 428, verified);
    if (verified.tier === "verified" && !resolved.bearer) return quotaJson({ error: "identity_unavailable" }, 503, verified);
    identity = verified;
    bearer = resolved.bearer;
  }
  const q = identity ? await lifetime(identity, bearer, requestId) : await quota(visitorId(req), 1);
  if (!q) return json({ error: "unavailable" }, 503);
  if (LIFETIME_REQUIRED && q.reason === "duplicate") return json({ error: "duplicate" }, 409);
  if (!q.ok) return identity ? quotaJson({ error: "quota", left: 0, reason: q.reason, resetAt: q.resetAt }, 429, identity)
    : json({ error: "quota", left: 0 }, 429);
  const prompt = hairPrompt(style, colour);
  let left = q.left;

  const providerResult = async (): Promise<PaidEditResult | "quota" | null> => {
    if (LIFETIME_REQUIRED) return config.provider === "openai" ? viaOpenAi(config.key, image, prompt) : null;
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
  const finish = (body: object, status: number) => identity
    ? quotaJson({ ...body, reason: q.reason, resetAt: q.resetAt }, status, identity) : json(body, status);
  if (result.ok) {
    if (LIFETIME_REQUIRED && requestId && result.usage) await observeLifetime(requestId, result.usage);
    return finish({ image: result.image, left }, 200);
  }
  if (result.kind === "refused") return finish({ error: "try_another_photo", left }, 422);
  if (result.status) console.warn("[hair-try-on] provider unavailable", config.provider, result.status);
  return finish({ error: "unavailable", left }, 502);
}
