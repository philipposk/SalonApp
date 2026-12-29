import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sb } from "@/lib/supabase";
import { cleanErrorKind } from "@/lib/errorKind";
import { publicAnalyticsPath, publicAnalyticsReferrer } from "@/lib/analytics-path";

// The site's own visitor counter. No cookies and no IP stored: the visitor id is a hash of
// IP + browser + day + server secret, so nobody can be followed across days.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECRET = process.env.TRYON_SECRET || "";
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp|monitor|curl|wget|python|axios|node-fetch/i;

// Group referrers into names the salon recognises.
const KNOWN: [RegExp, string][] = [
  [/^(gemini\.google\.com|copilot\.microsoft\.com)$/, "AI assistants"],
  [/(^|\.)google\./, "Google"], [/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)(facebook\.com|fb\.me|fb\.com)$/, "Facebook"],
  [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"], [/(^|\.)yahoo\./, "Yahoo"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "ChatGPT"], [/(^|\.)(claude\.ai|perplexity\.ai)$/, "AI assistants"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"], [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "X"], [/(^|\.)pinterest\./, "Pinterest"],
  [/(^|\.)(vrisko\.gr|xo\.gr|skroutz\.gr)$/, "Greek directories"], [/(^|\.)(6x7\.dk|6x7\.gr|emilynailbar\.gr|vercel\.app)$/, "direct"],
];
function sourceOf(utm: string, ref: string) {
  const u = utm.trim().toLowerCase();
  if (u) {
    if (u === "app-ios") return "iPhone app";
    if (u === "app-android") return "Android app";
    if (/^(ig|insta)/.test(u)) return "Instagram";
    if (/^(fb|facebook)/.test(u)) return "Facebook";
    if (/^(qr|poster|card|flyer)/.test(u)) return "QR / poster";
    if (/^(google|gbp|gmb|maps)/.test(u)) return "Google";
    if (/^(chatgpt|openai)/.test(u)) return "ChatGPT";
    if (/^(ai$|claude|perplexity|gemini|copilot)/.test(u)) return "AI assistants";
    if (/^(mail|email|newsletter|resend)/.test(u)) return "Email";
    return u.slice(0, 40);
  }
  const host = ref.trim().toLowerCase().replace(/^www\./, "");
  if (!host) return "direct";
  if (host === "maps.google.com" || host.startsWith("maps.app.goo")) return "Google Maps";
  for (const [re, name] of KNOWN) if (re.test(host)) return name;
  return host.slice(0, 60);
}
function deviceOf(ua: string) {
  // Instagram on Android names Android twice, once after "Mobile", so look for "Mobile" anywhere.
  if (/ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "desktop";
}
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") || "";
  const db = sb();
  if (!db || !SECRET || BOT.test(ua) || !ua || !publicAnalyticsReferrer(req.headers.get("referer"))) return new NextResponse(null, { status: 204 });
  let b: Record<string, unknown> = {};
  try {
    const body = await req.text();
    if (body.length > 4000) return new NextResponse(null, { status: 204 });
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new NextResponse(null, { status: 204 });
    b = parsed as Record<string, unknown>;
  } catch { return new NextResponse(null, { status: 204 }); }
  const path = publicAnalyticsPath(b.path);
  if (!path) return new NextResponse(null, { status: 204 });
  const event = str(b.ev, 10) || "view";
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  const day = new Date().toISOString().slice(0, 10);
  const visitor = createHash("sha256").update(`${ip}|${ua}|${day}|${SECRET}`).digest("hex").slice(0, 32);
  const { error } = await db.rpc("site_hit", {
    p_secret: SECRET, p_visitor: visitor, p_ev: event, p_path: path,
    p_source: sourceOf(str(b.utm, 60), str(b.ref, 120)), p_campaign: str(b.campaign, 80),
    p_country: req.headers.get("x-vercel-ip-country") || "", p_device: deviceOf(ua), p_lang: str(b.lang, 5), p_detail: event === "error" ? cleanErrorKind(b.kind) || "Page error" : "",
  });
  if (error) console.error("[hit]", error.message);
  return new NextResponse(null, { status: 204 });
}
