import { isoDay } from "./bookingWindow";
import { tzParts } from "./slots";
import type { WeekHours } from "./types";

export type DayBooking = { id: string; starts_at: string; customer_name: string; customer_phone: string; service_names: string; staff_id: string };

/** Upcoming bookings by salon day (Athens), "YYYY-MM-DD". */
export function bookingsByDay<T extends { starts_at: string }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) { const k = isoDay(new Date(r.starts_at)); out.set(k, [...(out.get(k) ?? []), r]); }
  return out;
}

/** Days clients can't book online that still have bookings. Closing a day never touches its bookings. */
export function closedDaysWithBookings<T extends { starts_at: string }>(rows: T[], cfg: { fully_booked: boolean; open_days: string[] }, hours: WeekHours | null): [string, T[]][] {
  return Array.from(bookingsByDay(rows)).filter(([day, list]) => {
    const salonClosed = !!hours && !hours[tzParts(new Date(list[0].starts_at)).dow];
    return salonClosed || (cfg.fully_booked && !cfg.open_days.includes(day));
  }).sort(([x], [y]) => x.localeCompare(y));
}
