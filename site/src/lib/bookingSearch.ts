import type { SupabaseClient } from "@supabase/supabase-js";
import { athens, dayKey } from "./slots";
import { BOOKING_COLUMNS, withPrices } from "./bookings";

// Admin > All bookings: find bookings by date, technician, name and phone, any one of them or together.
export type BookingSearch = { date: string; staff: string; name: string; phone: string };
export type SearchRow = { id: string; starts_at: string; customer_name: string; customer_phone: string; staff_id: string; kind?: string };
export const EMPTY_SEARCH: BookingSearch = { date: "", staff: "", name: "", phone: "" };
/** The most bookings site_find_client_bookings gives back for one name or phone. */
export const LOOKUP_LIMIT = 40;
/** The most bookings read for a technician searched alone. */
export const STAFF_LIMIT = 300;

/** Same letters whatever the accents, capitals or final sigma: "ΜΑΡΙΑ" finds "Μαρία". */
export const nameKey = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/\s+/g, " ").trim();
/** Digits only, without the Greek country code. Same rule as the database lookup. */
export const phoneKey = (v: string) => v.replace(/\D/g, "").replace(/^(?:0030|30)(\d{10})$/, "$1");

export const cleanSearch = (s: BookingSearch): BookingSearch => ({ date: s.date, staff: s.staff, name: s.name.replace(/\s+/g, " ").trim(), phone: s.phone.trim() });
export const hasSearch = (s: BookingSearch) => !!(s.date || s.staff || s.name.trim() || s.phone.trim());

function dayRange(date: string): [Date, Date] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || +m[1] < 2000) return null;
  const from = athens(+m[1], +m[2], +m[3]);
  return dayKey(from) === `${+m[1]}-${+m[2]}-${+m[3]}` ? [from, athens(+m[1], +m[2], +m[3] + 1)] : null;
}

/** The first field that can't be searched yet, or null when the search is fine. */
export function searchProblem(raw: BookingSearch): keyof BookingSearch | null {
  const s = cleanSearch(raw);
  if (s.date && !dayRange(s.date)) return "date";
  if (s.name && (s.name.length < 3 || s.name.length > 100 || !/\p{L}/u.test(s.name))) return "name";
  if (s.phone && (s.phone.length > 100 || !/^[0-9+(). -]+$/.test(s.phone) || phoneKey(s.phone).length < 4)) return "phone";
  return null;
}

export function matchesSearch(r: SearchRow, s: BookingSearch): boolean {
  if (s.date) {
    const range = dayRange(s.date); const at = Date.parse(r.starts_at);
    if (!range || at < range[0].getTime() || at >= range[1].getTime()) return false;
  }
  if (s.staff && r.staff_id !== s.staff) return false;
  if (s.name) {
    const name = nameKey(r.customer_name);
    if (!nameKey(s.name).split(" ").every((w) => name.includes(w))) return false; // surname first works too
  }
  return !s.phone || phoneKey(r.customer_phone).endsWith(phoneKey(s.phone));
}

/** Throws when a request fails, so a failed search never looks like "nothing found". */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function searchBookings<T extends SearchRow>(c: SupabaseClient<any, "salon", any>, raw: BookingSearch): Promise<{ rows: T[]; limited: boolean }> {
  const s = cleanSearch(raw);
  if (!hasSearch(s) || searchProblem(s)) throw new Error("invalid_search");
  const keep = (rows: T[]) => rows.filter((r) => r.kind !== "block" && matchesSearch(r, s));

  // One day is a short list: read all of it and narrow it down here.
  if (s.date) {
    const [from, to] = dayRange(s.date)!;
    const { data, error } = await c.from("site_bookings").select(BOOKING_COLUMNS).gte("starts_at", from.toISOString()).lt("starts_at", to.toISOString()).order("starts_at");
    if (error) throw error;
    return { rows: await withPrices(c, keep((data as unknown as T[]) ?? [])), limited: false };
  }

  // Next appointment first, then the past ones from the newest back.
  const now = Date.now(); const at = (r: T) => Date.parse(r.starts_at);
  const nextFirst = (rows: T[]) => rows.sort((a, b) => {
    const nextA = at(a) >= now, nextB = at(b) >= now;
    return nextA !== nextB ? (nextA ? -1 : 1) : nextA ? at(a) - at(b) : at(b) - at(a);
  });

  if (!s.name && !s.phone) {
    const { data, error } = await c.from("site_bookings").select(BOOKING_COLUMNS).eq("staff_id", s.staff).order("starts_at", { ascending: false }).limit(STAFF_LIMIT);
    if (error) throw error;
    const all = (data as unknown as T[]) ?? [];
    return { rows: await withPrices(c, nextFirst(keep(all))), limited: all.length >= STAFF_LIMIT };
  }

  // Without a date, the database lookup searches every booking. It takes one term: the phone if there
  // is one, else the name as typed plus its longest word, for names saved the other way round.
  const longest = s.name.split(" ").reduce((a, b) => (b.length > a.length ? b : a), "");
  const terms = s.phone ? [s.phone] : [...new Set([s.name, ...(longest.length >= 3 && /\p{L}/u.test(longest) ? [longest] : [])])];
  const found = await Promise.all(terms.map(async (term) => {
    const { data, error } = await c.rpc("site_find_client_bookings", { p_query: term });
    if (error || !Array.isArray(data)) throw error ?? new Error("lookup");
    return data as SearchRow[];
  }));
  const limited = found.some((f) => f.length >= LOOKUP_LIMIT);
  const ids = [...new Set(found.flat().filter((r) => matchesSearch(r, s)).map((r) => r.id))];
  if (!ids.length) return { rows: [], limited };
  const { data, error } = await c.from("site_bookings").select(BOOKING_COLUMNS).in("id", ids);
  if (error) throw error;
  return { rows: await withPrices(c, nextFirst(keep((data as unknown as T[]) ?? []))), limited };
}
