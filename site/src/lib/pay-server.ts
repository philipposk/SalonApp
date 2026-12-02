import { createHmac, timingSafeEqual } from "crypto";
import { createClient } from "@supabase/supabase-js";

// Server-only helpers for card payments. Stripe is called over plain HTTPS, so no extra package is needed.
const KEY = process.env.STRIPE_SECRET_KEY || "";
const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPA_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
// The same server secret the try-on counters use; its sha256 is stored in salon.site_tryon_config.
export const SERVER_SECRET = process.env.TRYON_SECRET || "";
export const payReady = Boolean(KEY && SUPA_URL && SUPA_ANON && SERVER_SECRET);

export const db = () => createClient(SUPA_URL, SUPA_ANON, { db: { schema: "salon" }, auth: { persistSession: false } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

function flatten(obj: Json, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") flatten(v, key, out); else out.append(key, String(v));
  }
  return out;
}

export async function stripe(method: "GET" | "POST", path: string, params?: Json, idempotencyKey?: string): Promise<Json> {
  const body = params && method === "POST" ? flatten(params).toString() : undefined;
  const qs = params && method === "GET" ? `?${flatten(params)}` : "";
  const r = await fetch(`https://api.stripe.com/v1/${path}${qs}`, {
    method, body, cache: "no-store",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/x-www-form-urlencoded", ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
  });
  const j = (await r.json()) as Json;
  if (!r.ok) throw new Error(j?.error?.message || `stripe ${r.status}`);
  return j;
}

// Checks the Stripe-Signature header (t=...,v1=...) against the raw request body.
export function verifyStripeSignature(raw: string, header: string | null, secret: string, toleranceSec = 300): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex"));
  return sigs.some((s) => { const b = Buffer.from(s); return b.length === expected.length && timingSafeEqual(b, expected); });
}

// Who is calling: checks the visitor's sign-in token with Supabase and returns their user id.
export async function userFromRequest(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db().auth.getUser(token);
  return error ? null : data.user?.id ?? null;
}
