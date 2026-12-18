import { athens, tzParts } from "./slots";

// How far ahead clients can book online, and the "fully booked" switch.
// The database checks the same rules (salon.site_bookings_guard), so a
// booking can't sneak past them by calling the API directly.

export const DEFAULT_WINDOW_DAYS = 60;
export const MAX_WINDOW_DAYS = 365;
/** The choices offered in Admin > Online booking. */
export const WINDOW_CHOICES = [14, 30, 60, 90, 180, 365] as const;

export type BookingCfg = { booking_window_days?: number; fully_booked?: boolean; open_days?: string[] };

/** Days shown on the booking page, today included. */
export function windowDays(s: BookingCfg): number {
  const n = Math.round(Number(s.booking_window_days));
  return Number.isFinite(n) && n >= 1 ? Math.min(MAX_WINDOW_DAYS, n) : DEFAULT_WINDOW_DAYS;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The Athens calendar date of an instant, as YYYY-MM-DD (the form stored in open_days). */
export const isoDay = (d: Date) => { const p = tzParts(d); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
/** Noon Athens time on a YYYY-MM-DD day. */
export const fromIsoDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return athens(y, m, d, 12); };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** True when the "fully booked" switch is on and the admin hasn't opened this day. */
export function isClosedDay(s: BookingCfg, day: Date): boolean {
  if (!s.fully_booked) return false;
  return !(Array.isArray(s.open_days) && s.open_days.includes(isoDay(day)));
}

/** Valid, unique, sorted days from today on; past days are dropped so the list stays short. */
export function cleanOpenDays(list: unknown, now = new Date()): string[] {
  const today = isoDay(now);
  const ok = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && ISO.test(x) && x >= today) : [];
  return [...new Set(ok)].sort();
}

/** Opens a day when it is closed, closes it when it is open. */
export function toggleOpenDay(list: unknown, day: string, now = new Date()): string[] {
  const days = cleanOpenDays(list, now);
  return days.includes(day) ? days.filter((d) => d !== day) : cleanOpenDays([...days, day], now);
}
