import { seedProducts, seedServices, seedSettings, seedStaff } from "./seed";
import { sb } from "./supabase";
import { windowDays } from "./bookingWindow";
import { lostConnection } from "./network";
import type { Busy, BookingRequest, BookingResult, CartLine, Product, SalonSettings, Service, Staff } from "./types";

// Without a database (local development) every reader uses the built-in demo content.
// With one, a failed read uses the last good answer this server had. If there is none,
// visitors must never see invented staff or free times: the team is empty and online
// booking reads as fully booked, with the phone number, until the database answers.
// Writes are different: fake "demo" bookings, reservations and cancellations
// only happen in local development. A live build without a database fails
// closed, so a client never sees a booking that does not exist.
const demoWrites = process.env.NODE_ENV !== "production";

const lastGood = new Map<string, unknown>();
function remember<T>(key: string, value: T): T { lastGood.set(key, value); return value; }
function recall<T>(key: string, fallback: T): T {
  console.warn(`[data] couldn't read ${key}; using ${lastGood.has(key) ? "the last good copy" : "the fallback"}`);
  return lastGood.has(key) ? (lastGood.get(key) as T) : fallback;
}

// One page asks for the same thing several times (title, layout, page). Those share one database read.
const underway = new Map<string, { at: number; answer: Promise<unknown> }>();
function shared<T>(key: string, read: () => Promise<T>): Promise<T> {
  if (typeof window !== "undefined") return read();
  const now = Date.now(), last = underway.get(key);
  if (last && now - last.at < 1000) return last.answer as Promise<T>;
  const answer = read();
  underway.set(key, { at: now, answer });
  answer.catch(() => underway.delete(key));
  return answer;
}

export const getSettings = () => shared("settings", readSettings);
export const getServices = () => shared("services", readServices);
export const getStaff = () => shared("staff", readStaff);

async function readSettings(): Promise<SalonSettings> {
  const c = sb();
  if (!c) return seedSettings;
  const { data, error } = await c.from("site_settings").select("data").eq("id", 1).maybeSingle();
  if (error || !data?.data) return recall("settings", { ...seedSettings, fully_booked: true, open_days: [] });
  const stored = Object.fromEntries(Object.entries(data.data as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined));
  const merged = { ...seedSettings, ...stored } as SalonSettings;
  if (!(merged.slot_step_minutes > 0)) merged.slot_step_minutes = seedSettings.slot_step_minutes;
  merged.booking_window_days = windowDays(merged);
  return remember("settings", merged);
}

async function readServices(): Promise<Service[]> {
  const c = sb();
  if (!c) return seedServices;
  const { data, error } = await c.from("site_services").select("*").eq("active", true).order("sort");
  if (error || !data) return recall("services", seedServices);
  return remember("services", data as Service[]);
}

async function readStaff(): Promise<Staff[]> {
  const c = sb();
  if (!c) return seedStaff;
  const { data, error } = await c
    .from("site_staff_public")
    .select("*")
    .order("sort");
  if (error || !data) return recall<Staff[]>("staff", []);
  return remember("staff", data as Staff[]);
}

export async function getStaffBySlug(slug: string) {
  // Only people shown on the website have a page. The shared admin login is not a person.
  return (await getStaff()).find((s) => s.slug === slug) ?? null;
}

export async function getProducts(): Promise<Product[]> {
  const c = sb();
  if (!c) return seedProducts;
  const { data, error } = await c.from("site_products").select("*").eq("active", true).order("sort");
  if (error) return [];
  return (data ?? []) as Product[];
}

export async function getProduct(id: string) {
  return (await getProducts()).find((p) => p.id === id) ?? null;
}

export type ReserveResult = { ok: true; id: string; total: number; demo?: boolean } | { ok: false; error: string };

export async function reserveProducts(items: CartLine[], d: { name: string; phone: string; email: string; notes: string }): Promise<ReserveResult> {
  const c = sb();
  if (!c) {
    if (!demoWrites) return { ok: false, error: "generic" };
    const total = items.reduce((a, l) => a + (seedProducts.find((p) => p.id === l.id)?.price ?? 0) * l.qty, 0);
    return { ok: true, demo: true, id: "demo-" + Math.random().toString(36).slice(2, 8), total };
  }
  const { data, error } = await c.rpc("site_reserve", { p_items: items, p_name: d.name, p_phone: d.phone, p_email: d.email, p_notes: d.notes });
  if (error) return { ok: false, error: friendly(error.message) };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.id) return { ok: false, error: friendly("") };
  return { ok: true, id: row.id, total: Number(row.total) };
}

export async function getBusy(fromISO: string, toISO: string): Promise<Busy[] | null> {
  const c = sb();
  if (!c) return demoBusy();
  const { data, error } = await c.rpc("site_busy", { range_start: fromISO, range_end: toISO });
  if (error) return null; // caller shows "couldn't load times"
  return (data ?? []) as Busy[];
}

type BookingRow = { id: string; staff_id: string; staff_name: string; starts_at: string; ends_at: string; token?: string };
export async function createBooking(req: BookingRequest): Promise<BookingResult> {
  const c = sb();
  if (!c) {
    if (!demoWrites) return { ok: false, error: "generic" };
    const staff = req.staff_id === "any" ? seedStaff[0] : seedStaff.find((s) => s.id === req.staff_id) ?? seedStaff[0];
    const dur = seedServices.filter((s) => req.service_ids.includes(s.id)).reduce((a, s) => a + s.duration, 0);
    return {
      ok: true, demo: true, id: "demo-" + Math.random().toString(36).slice(2, 8),
      staff_id: staff.id, staff_name: staff.name, starts_at: req.starts_at,
      ends_at: new Date(new Date(req.starts_at).getTime() + dur * 60000).toISOString(),
    };
  }
  const staff_id = req.staff_id === "any" ? null : req.staff_id;
  // In the browser the booking goes through this site, which adds the quiet human check.
  // If the site answers that it can't take it, the booking goes straight to the database as before.
  let viaSite: { ok: boolean; row?: BookingRow | null; error?: string } | null = null;
  if (typeof window !== "undefined") {
    try {
      const token = (await c.auth.getSession()).data.session?.access_token;
      const r = await fetch("/api/book", {
        method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ service_ids: req.service_ids, staff_id, starts_at: req.starts_at, name: req.name, phone: req.phone, email: req.email, notes: req.notes }),
      });
      if (r.ok) viaSite = await r.json();
    } catch {
      // No answer: the booking may or may not have gone through, so it is not sent a second time.
      return { ok: false, error: "unsure" };
    }
  }
  let row: BookingRow | null | undefined;
  if (viaSite && typeof viaSite.ok === "boolean") {
    if (!viaSite.ok) return { ok: false, error: viaSite.error === "unsure" ? "unsure" : friendly(viaSite.error ?? "") };
    row = viaSite.row;
  } else {
    const { data, error } = await c.rpc("site_book", {
      p_service_ids: req.service_ids, p_staff_id: staff_id, p_starts_at: req.starts_at,
      p_name: req.name, p_phone: req.phone, p_email: req.email, p_notes: req.notes,
    });
    if (error) return { ok: false, error: lostConnection(error) ? "unsure" : friendly(error.message) };
    row = Array.isArray(data) ? data[0] : data;
  }
  if (!row?.id || !row?.starts_at) return { ok: false, error: friendly("") };
  return { ok: true, ...row };
}

export type BookingInfo = { id: string; starts_at: string; status: string; staff_id: string; staff_name: string; services: string; service_ids: string[] };

/** null: there is no such booking. "offline": it couldn't be read, so say that and not that it's gone. */
export async function lookupBooking(id: string, token: string): Promise<BookingInfo | null | "offline"> {
  const c = sb(); if (!c) return null;
  const { data, error } = await c.rpc("site_lookup_full", { p_id: id, p_token: token });
  if (error && lostConnection(error)) return "offline";
  return ((Array.isArray(data) ? data[0] : data) as BookingInfo) ?? null;
}

// Moves a booking to a new time (same services). The old slot is freed only if the new one works.
export async function rescheduleBooking(id: string, token: string, staffId: string | null, startsAt: string): Promise<BookingResult> {
  const c = sb(); if (!c) return { ok: false, error: "generic" };
  const { data, error } = await c.rpc("site_reschedule", { p_id: id, p_token: token, p_staff_id: staffId, p_starts_at: startsAt });
  if (error) return { ok: false, error: lostConnection(error) ? "offline" : friendly(error.message) };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.id) return { ok: false, error: "generic" };
  return { ok: true, ...row };
}

export async function cancelBooking(id: string, token: string) {
  const c = sb();
  if (!c) return demoWrites ? { ok: true } : { ok: false, error: "generic" };
  const { error } = await c.rpc("site_cancel", { p_id: id, p_token: token });
  return error ? { ok: false, error: lostConnection(error) ? "offline" : friendly(error.message) } : { ok: true };
}

// Returns an error code; the UI shows it in the visitor's language (t.errors[code]).
function friendly(msg: string) {
  if (msg.includes("slot_taken")) return "slot";
  if (msg.includes("outside_hours")) return "hours";
  if (msg.includes("past")) return "past";
  if (msg.includes("not_found")) return "notFound";
  if (msg.includes("no_items")) return "gone";
  if (msg.includes("bad_phone")) return "bad_phone";
  if (msg.includes("too_many")) return "too_many";
  if (msg.includes("booking_rate_limited")) return "rate_limited";
  if (msg.includes("need_code")) return "need_code";
  if (msg.includes("fully_booked")) return "full";
  if (msg.includes("too_far")) return "far";
  return "generic";
}

// A few fake busy blocks so the demo calendar looks realistic.
function demoBusy(): Busy[] {
  const out: Busy[] = [];
  const now = new Date();
  for (let d = 0; d < 14; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    seedStaff.forEach((s, i) => {
      const h = 10 + ((d * 3 + i * 2) % 8);
      const start = new Date(day); start.setHours(h, 0, 0, 0);
      const end = new Date(start.getTime() + (60 + ((d + i) % 3) * 30) * 60000);
      out.push({ staff_id: s.id, starts_at: start.toISOString(), ends_at: end.toISOString() });
    });
  }
  return out;
}
