import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import { sb } from "@/lib/supabase";
import { resolveHaircutColour, hairPrompt, hairStyles } from "@/lib/tryon";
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

async function quota(visitor: string, delta: 0 | 1, perDay = PER_VISITOR, cap = CAP): Promise<Quota | null> {
  const db = sb();
  if (!db || !SECRET) return null;
  try {
    const { data, error } = await db.rpc("site_tryon_use", {
      p_secret: SECRET, p_visitor: visitor, p_per_day: perDay, p_cap: cap, p_delta: delta,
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

const GRID_COOKIE = "emily-hair-visitor";
const NETWORK_DAY = 12;
// Existing transactional RPC retains a 200 event emergency ceiling. Each
// visitor uses two events; admins use neither. No spend/monthly quota.
const VISITOR_EVENT_CEILING = 200;
const digest = (v:string) => createHmac("sha256",SECRET).update("grid-v1:"+v).digest("hex");
function browserId(req: NextRequest) {
  const match = /(?:^|;\s*)emily-hair-visitor=([a-f0-9-]{36})\.([a-f0-9]{64})(?:;|$)/.exec(req.headers.get("cookie") ?? "");
  if (!match) return null;
  return timingSafeEqual(Buffer.from(match[2],"hex"),Buffer.from(digest("cookie:"+match[1]),"hex")) ? match[1] : null;
}
function networkId(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  if (!process.env.VERCEL && process.env.NODE_ENV !== "production") return "local";
  if (!isIP(ip)) return null;
  if (isIP(ip) === 4) return ip;
  // Canonicalize IPv6 and group temporary IPv6 addresses by /64.
  const canonical = new URL("https://["+ip+"]").hostname.slice(1,-1);
  if (canonical.startsWith("::ffff:")) return canonical;
  const [before,after] = canonical.split("::");
  const prefix=before ? before.split(":") : [], tail=after ? after.split(":") : [];
  return [...prefix,...Array(Math.max(0,8-prefix.length-tail.length)).fill("0"),...tail].slice(0,4).join(":");
}
async function verifiedGridAdmin(req: NextRequest): Promise<boolean|null> {
  const auth=req.headers.get("authorization");
  if (!auth) return false;
  if (!/^Bearer [A-Za-z0-9_.-]{16,8192}$/.test(auth)) return false;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const response=await fetch(url+"/rest/v1/rpc/site_is_admin",{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(2500),
      headers:{authorization:auth,apikey:key,"content-profile":"salon","content-type":"application/json"},body:"{}",
    });
    if (response.status===401 || response.status===403) return false;
    return response.ok ? (await response.json()) === true : null;
  } catch { return null; }
}
async function gridQuota(req: NextRequest, browser: string, delta:0|1): Promise<Quota|null> {
  const admin = await verifiedGridAdmin(req);
  if (admin !== false) return admin ? {ok:true,left:1}:null;
  const network=networkId(req);
  if (!network) return null;
  const person=digest("browser:"+browser), addr=digest("network:"+network);
  const mine=await quota(person,0,1,VISITOR_EVENT_CEILING);
  if (!mine?.ok) return mine;
  const throttle=await quota(addr,delta,NETWORK_DAY,VISITOR_EVENT_CEILING);
  if (!throttle?.ok) return throttle;
  // The RPC rechecks and reserves atomically. Concurrent sends can never consume
  // a second attempt for this browser, and never reach the provider twice.
  return delta ? quota(person,1,1,VISITOR_EVENT_CEILING) : {ok:true,left:1};
}

export async function GET(req: NextRequest) {
  if (!canUseCanary(req)) return json({ enabled: false, left: 0 });
  if (new URL(req.url).searchParams.get("view") === "grid") {
    const { gridStageAvailable, gridPolicy } = await import("@/lib/hairGridDispatch");
    if (!gridStageAvailable()) return json({enabled:false,left:0});
    const config = await configured();
    if (config?.provider !== "openai") return json({enabled:false,left:0});
    const { getHairGridSettingsForGeneration } = await import("@/lib/hairGridSettingsServer");
    const cookie=browserId(req), browser=cookie ?? randomUUID();
    const { readyArchivePolicy } = await import("@/lib/hairGridArchiveServer");
    const [settings,q,archivePolicy] = await Promise.all([
      getHairGridSettingsForGeneration(), gridQuota(req,browser,0), readyArchivePolicy(SECRET),
    ]);
    if (!settings || !q) return json({enabled:false,left:0});
    const response=json({enabled:true,left:q.left,policy:gridPolicy(config.retention),settings,...(archivePolicy ? {archivePolicy} : {})});
    if (!cookie) response.headers.append("Set-Cookie",GRID_COOKIE+"="+browser+"."+digest("cookie:"+browser)+"; Path=/api/try-on; Max-Age=86400; HttpOnly; SameSite=Strict"+(req.url.startsWith("https:")?"; Secure":""));
    return response;
  }
  if (process.env.VERCEL_ENV === "production" && process.env.TRYON_HAIR_GRID_PUBLIC_ENABLED === "1") return json({enabled:false,left:0});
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
  let body: { size?: unknown; looks?: unknown; kind?: string; style?: string; colour?: unknown; image?: unknown; consent?: boolean; policy?: string; archiveConsent?: unknown; archivePolicy?: unknown } | null;
  try { body = await boundedJson(req.body, MAX_BODY) as typeof body; }
  catch (e) { return e instanceof RangeError ? json({ error: "too_large" }, 413) : json({ error: "bad_request" }, 400); }
  if (body && body.kind === "hair-grid") {
    if (config.provider !== "openai") return json({error:"unavailable"},503);
    const { gridDispatch } = await import("@/lib/hairGridDispatch");
    const { gridStageAvailable } = await import("@/lib/hairGridDispatch");
    if (!gridStageAvailable()) return json({error:"unavailable"},503);
    if (!origin) return json({error:"origin"},403);
    const browser=browserId(req);
    if (!browser) return json({error:"refresh",left:0},409);
    const { saveHairGrid } = await import("@/lib/hairGridArchiveServer");
    const result = await gridDispatch(body,config,{
      reserveVisitor:() => gridQuota(req,browser,1),
      archive:(validatedJpeg, policy) => saveHairGrid(validatedJpeg, policy, SECRET),
    });
    return json(result.data,result.status);
  }
  if (process.env.VERCEL_ENV === "production" && process.env.TRYON_HAIR_GRID_PUBLIC_ENABLED === "1") return json({error:"unavailable"},410);
  if (!body || body.kind !== "hair") return json({ error: "bad_request" }, 400);
  if (body.consent !== true || body.policy !== config.policy) return json({ error: "consent_required" }, 400);
  const style = hairStyles.find((s) => s.id === body.style && ["long-layers","curtain-bangs","bob","french-bob","pixie","beach-waves","curls","updo"].includes(s.id));
  const colour = resolveHaircutColour(body.colour);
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
