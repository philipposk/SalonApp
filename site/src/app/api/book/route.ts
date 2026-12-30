import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkBotId } from "botid/server";
import { APP_MARK } from "@/lib/app";
import { lostConnection } from "@/lib/network";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SECRET = process.env.TRYON_SECRET || "";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: {
  "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" } });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * The booking form sends the booking here, so the database learns two things it can't see for itself:
 * the visitor's own address (for the limits per connection) and whether a real browser sent it.
 * The database decides what to do with that. A request that fails the check is never refused here:
 * the database asks for the emailed code instead, the same step it already knows.
 */
export async function POST(req: NextRequest) {
  if (!url || !key || !SECRET) return reply({ ok: false }, 503);
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("sec-fetch-site") === "cross-site" ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ ok: false }, 403);
  if (Number(req.headers.get("content-length")) > 8192) return reply({ ok: false }, 413);
  let b;
  try { const raw = await req.text(); if (raw.length > 8192) return reply({ ok: false }, 413); b = JSON.parse(raw); } catch { return reply({ ok: false }, 400); }
  if (!b || typeof b !== "object" || Array.isArray(b)) return reply({ ok: false }, 400);
  const ids = Array.isArray(b.service_ids) ? b.service_ids.filter((x: unknown) => typeof x === "string").slice(0, 20).map((x: string) => x.slice(0, 80)) : [];
  if (!ids.length || typeof b.starts_at !== "string" || Number.isNaN(Date.parse(b.starts_at))) return reply({ ok: false }, 400);

  let human = false, verdict = "error";
  try {
    const v = await checkBotId();
    // An AI assistant that books for its client (and says who it is, verified) counts as a welcome visitor.
    const assistant = v.isVerifiedBot && v.verifiedBotCategory === "ai_assistant";
    human = !v.isBot || assistant;
    verdict = assistant ? "assistant" : v.isBot ? (v.isVerifiedBot ? "known_bot" : "bot") : "human";
  } catch { /* the check itself failed: the database treats it as not passed */ }

  const ip = (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "").trim().slice(0, 64);
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  const c = createClient(url, key, {
    db: { schema: "salon" }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: jwt.test(bearer) && bearer.length < 4096 ? { Authorization: `Bearer ${bearer}` } : {},
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(12000) }),
    },
  });
  const { data, error, status } = await c.rpc("site_book_web", {
    p_secret: SECRET, p_ip: ip, p_human: human, p_verdict: verdict, p_app: (req.headers.get("user-agent") || "").includes(APP_MARK),
    p_service_ids: ids, p_staff_id: typeof b.staff_id === "string" ? b.staff_id.slice(0, 80) : null, p_starts_at: b.starts_at,
    p_name: text(b.name, 200), p_phone: text(b.phone, 40), p_email: text(b.email, 200), p_notes: text(b.notes, 2000),
  });
  if (error) {
    // The database's own answers (time taken, limits, emailed code) go to the form. Anything else lets the form try the direct way.
    if (status >= 400 && status < 500 && status !== 404 && status !== 401) return reply({ ok: false, error: error.message.slice(0, 200) });
    // No answer from the database: the booking may have gone through, so the form must not send it again.
    if (!status || lostConnection(error)) return reply({ ok: false, error: "unsure" });
    return reply({ ok: false }, 503);
  }
  const row = Array.isArray(data) ? data[0] : data;
  return reply({ ok: true, row: row ?? null });
}
