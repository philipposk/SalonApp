import { sb } from "./supabase";
import type { SalonSettings } from "./types";

// Emily Club: optional accounts with a stamp card, prepaid credit, gift cards, groups and deals.
// Booking never needs an account.

export type ClubCfg = {
  enabled: boolean; stamp_min: number; stamps_needed: number; stamp_reward: number; referral: number;
  birthday: boolean; prepaid: boolean; gift: boolean; subscription: boolean; online: boolean; circle_max: number;
};
export const clubDefaults: ClubCfg = {
  enabled: true, stamp_min: 15, stamps_needed: 10, stamp_reward: 10, referral: 5,
  birthday: true, prepaid: true, gift: true, subscription: true, online: false, circle_max: 5,
};
export const clubCfg = (s: SalonSettings): ClubCfg => ({ ...clubDefaults, ...(s.club ?? {}) });

export type Deal = {
  id: string; title: string; title_en: string | null; body: string; body_en: string | null; percent: number;
  service_ids: string[]; days: number[]; from_time: string | null; to_time: string | null;
  valid_from: string | null; valid_to: string | null; members_only: boolean;
  group_min: number; active: boolean; sort: number;
  slots?: DealSlot[]; // marked times; when any, the deal applies only inside them
};
export type DealSlot = { d: string; f: string; t: string }; // date YYYY-MM-DD, from HH:MM, to HH:MM (Athens)
export type Plan = { id: string; kind: "topup" | "gift" | "subscription"; name: string; name_en: string | null; price: number; credit: number; active: boolean; sort: number; description?: string | null; description_en?: string | null };
export type GiftExtras = { recipient?: string; style?: string; message?: string };
export type GiftCardView = { code: string; amount: number; style: string; recipient: string | null; message: string | null; from: string | null; title: string | null; used: boolean; expires: string | null };

export type Member = {
  id: string; email: string; name: string; phone: string; birth_day: number | null; birth_month: number | null;
  marketing: boolean; card_code: string; stamps: number; credit: number; birthday_now: boolean | null;
  circle: { name: string; invite_code: string; owner: boolean; members: { name: string; me: boolean }[] } | null;
  sub: { status: string; plan_id: string; period_end: string | null; cancel: boolean } | null;
  gifts: { code: string; amount: number; used: boolean; recipient: string | null; title?: string | null; style?: string | null }[];
  ledger: { kind: "stamp" | "credit"; delta: number; reason: string; created_at: string }[];
};
export type MemberBooking = { id: string; starts_at: string; status: string; services: string; service_ids: string[]; staff_id: string; staff_name: string; token: string; price: number | null; discount: number | null };

export async function getDeals(): Promise<Deal[]> {
  const c = sb(); if (!c) return [];
  const { data, error } = await c.from("site_deals").select("*").eq("active", true).order("sort");
  return error ? [] : ((data ?? []) as Deal[]);
}
export async function getPlans(): Promise<Plan[]> {
  const c = sb(); if (!c) return [];
  const { data, error } = await c.from("site_plans").select("*").eq("active", true).order("sort");
  return error ? [] : ((data ?? []) as Plan[]).map((p) => ({ ...p, price: Number(p.price), credit: Number(p.credit) }));
}

export async function getMe(): Promise<Member | null> {
  const c = sb(); if (!c) return null;
  const { data, error } = await c.rpc("site_club_me");
  if (error || !data) return null;
  const m = data as Member;
  return { ...m, stamps: Number(m.stamps), credit: Number(m.credit) };
}
export async function getMyBookings(): Promise<MemberBooking[]> {
  const c = sb(); if (!c) return [];
  const { data } = await c.rpc("site_club_bookings");
  return (data ?? []) as MemberBooking[];
}

// Returns "" on success, or an error code the page translates (t.club.errors[code]).
const code = (msg?: string) => {
  const m = msg ?? "";
  for (const k of ["bad_phone", "bad_code", "in_circle", "circle_full", "not_found", "not_member", "not_enough", "missing_details"]) if (m.includes(k)) return k;
  return "generic";
};
async function call(fn: string, args?: Record<string, unknown>): Promise<string> {
  const c = sb(); if (!c) return "generic";
  const { error } = await c.rpc(fn, args);
  return error ? code(error.message) : "";
}
export const joinClub = (d: { name: string; phone: string; day: number | null; month: number | null; marketing: boolean; ref?: string }) =>
  call("site_club_join", { p_name: d.name, p_phone: d.phone, p_birth_day: d.day, p_birth_month: d.month, p_marketing: d.marketing, p_ref: d.ref ?? null });
export const createCircle = (name: string) => call("site_circle_create", { p_name: name });
export const joinCircle = (invite: string) => call("site_circle_join", { p_code: invite });
export const leaveCircle = () => call("site_circle_leave");
export const leaveClub = () => call("site_club_leave");
// What a gift link shows. Works without an account: the code in the link is the key.
export async function getGift(giftCode: string): Promise<GiftCardView | null> {
  const c = sb(); if (!c) return null;
  const { data, error } = await c.rpc("site_gift_view", { p_code: giftCode });
  return error || !data ? null : ({ ...data, amount: Number(data.amount) } as GiftCardView);
}
export async function redeemGift(giftCode: string): Promise<{ ok: true; amount: number } | { ok: false; error: string }> {
  const c = sb(); if (!c) return { ok: false, error: "generic" };
  const { data, error } = await c.rpc("site_gift_redeem", { p_code: giftCode });
  return error ? { ok: false, error: code(error.message) } : { ok: true, amount: Number(data) };
}

// Card payments go through the site's server, which asks Stripe for a hosted checkout page.
export async function startCheckout(planId: string, gift?: GiftExtras): Promise<string> {
  const c = sb(); if (!c) return "generic";
  const { data } = await c.auth.getSession();
  const token = data.session?.access_token; if (!token) return "not_member";
  try {
    const r = await fetch("/api/club/checkout", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ plan: planId, ...gift }) });
    const j = await r.json();
    if (j.url) { window.location.href = j.url; return ""; }
    return j.error === "off" ? "off" : "generic";
  } catch { return "generic"; }
}
export async function cancelPlan(): Promise<string> {
  const c = sb(); if (!c) return "generic";
  const { data } = await c.auth.getSession();
  const token = data.session?.access_token; if (!token) return "not_member";
  try {
    const r = await fetch("/api/club/checkout", { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
    return r.ok ? "" : "generic";
  } catch { return "generic"; }
}

// Same rule the database applies when the booking is saved; used only to show the price in advance.
export function dealFor(deals: Deal[], isMember: boolean, start: Date, services: { id: string; price: number }[]): { deal: Deal; discount: number } | null {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(start);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  const date = `${g("year")}-${g("month")}-${g("day")}`; const time = `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}`;
  let best: { deal: Deal; discount: number } | null = null;
  for (const d of deals) {
    if (!d.active || d.group_min > 1 || (d.members_only && !isMember)) continue;
    if ((d.valid_from && date < d.valid_from) || (d.valid_to && date > d.valid_to)) continue;
    if (d.slots?.length) {
      if (!d.slots.some((s) => s.d === date && time >= s.f && time < s.t)) continue;
    } else {
      if (d.days.length && !d.days.includes(dow)) continue;
      if ((d.from_time && time < d.from_time.slice(0, 5)) || (d.to_time && time >= d.to_time.slice(0, 5))) continue;
    }
    const base = services.filter((s) => !d.service_ids.length || d.service_ids.includes(s.id)).reduce((a, s) => a + Number(s.price), 0);
    const discount = Math.round(base * d.percent) / 100;
    if (discount > (best?.discount ?? 0)) best = { deal: d, discount };
  }
  return best;
}
