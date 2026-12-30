import { waitUntil } from "@vercel/functions";
import { sb } from "@/lib/supabase";

// Tells the database how a real call to a paid service went. It decides what is worth a warning
// (supabase/migrations/20261230200000_site_service_warnings.sql). Never slows or breaks the call itself.
export type Service = "claude" | "openrouter" | "voice" | "whatsapp";
export type Why = "money" | "key" | "other";
const SECRET = process.env.TRYON_SECRET || "";

const MONEY = /credit balance|insufficient (credit|fund|quota)|more credits|billing|payment/i;
export const whyOf = (status: number | undefined, message: string): Why => (status === 402 || MONEY.test(message) ? "money" : status === 401 ? "key" : "other");

async function send(id: Service, ok: boolean, why: Why = "other", value: number | null = null) {
  const db = SECRET ? sb() : null;
  if (!db) return;
  const { error } = await db.rpc("site_service_report", { p_secret: SECRET, p_id: id, p_ok: ok, p_why: why, p_value: value });
  if (error) console.error("[services]", id, error.message);
}
export function report(id: Service, ok: boolean, why: Why = "other") {
  waitUntil(send(id, ok, why).catch((e) => console.error("[services]", id, String(e).slice(0, 200))));
}

/** What is left at OpenRouter, in dollars: the account's credit or this key's own limit, whichever is less. Null if it won't say. */
export async function openRouterLeft(): Promise<{ left: number | null; status: number }> {
  const base = `${process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api"}/v1`;
  const get = async (p: string) => {
    const r = await fetch(base + p, { headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return { status: r.status, data: r.ok ? ((await r.json().catch(() => ({}))) as { data?: Record<string, unknown> }).data ?? {} : {} };
  };
  const [c, k] = await Promise.all([get("/credits"), get("/key")]);
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bought = n(c.data.total_credits), used = n(c.data.total_usage);
  const known = [bought !== null && used !== null ? bought - used + (n(c.data.grant_credits) ?? 0) - (n(c.data.grant_usage) ?? 0) : null, n(k.data.limit_remaining)].filter((v): v is number => v !== null);
  return { left: known.length ? Math.min(...known) : null, status: k.status };
}
export async function checkOpenRouter() {
  if (!process.env.OPENROUTER_API_KEY) return;
  const { left, status } = await openRouterLeft();
  if (left !== null) return send("openrouter", true, "other", Math.max(0, Math.round(left * 100) / 100));
  console.warn("[services] openrouter: no balance", status);
  if (status === 401) return send("openrouter", false, "key");
}
