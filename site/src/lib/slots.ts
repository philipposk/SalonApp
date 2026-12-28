import type { Busy, DayHours, Staff, WeekHours } from "./types";

// All salon times are Europe/Athens wall-clock times, whatever timezone the
// visitor's browser is in. Helpers below convert between the two.
export const TZ = "Europe/Athens";
const partsFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" });
const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function tzParts(date: Date) {
  const o: Record<string, string> = {};
  for (const p of partsFmt.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, min: +o.minute, dow: DOW[o.weekday] };
}

/** The instant when the Athens wall clock shows y-m-d h:min. */
export function athens(y: number, m: number, d: number, h = 0, min = 0): Date {
  const wall = Date.UTC(y, m - 1, d, h, min);
  let t = wall;
  for (let i = 0; i < 2; i++) {
    const p = tzParts(new Date(t));
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    t += wall - shown;
  }
  return new Date(t);
}

/** Salon calendar days starting today (each as noon Athens time). */
export function salonDays(count: number, now = new Date()): Date[] {
  const t = tzParts(now);
  return Array.from({ length: count }, (_, i) => athens(t.y, t.m, t.d + i, 12));
}
export const dayKey = (d: Date) => { const p = tzParts(d); return `${p.y}-${p.m}-${p.d}`; };

/** A working day needs both times, and must close after it opens. */
export const validHours = (h: DayHours) => !h || toMin(h.close) > toMin(h.open);
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

export function intersect(a: DayHours, b: DayHours): DayHours {
  if (!a || !b) return null;
  const open = Math.max(toMin(a.open), toMin(b.open));
  const close = Math.min(toMin(a.close), toMin(b.close));
  if (!(close > open)) return null; // also a missing or half-typed time (NaN): treat as a day off
  const f = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  return { open: f(open), close: f(close) };
}

export function canDo(staff: Staff, serviceIds: string[]) {
  return !staff.service_ids?.length || serviceIds.every((id) => staff.service_ids.includes(id));
}

export type Slot = { start: Date; staffIds: string[] };

type BusyByStaff = Map<string, [number, number][]>;
export function indexBusyByStaff(busy: Busy[]): BusyByStaff {
  const index: BusyByStaff = new Map();
  for (const row of busy) {
    const start = Date.parse(row.starts_at), end = Date.parse(row.ends_at);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const mine = index.get(row.staff_id) ?? [];
    mine.push([start, end]);
    index.set(row.staff_id, mine);
  }
  return index;
}

export function slotsForDay(opts: {
  day: Date; duration: number; step: number; salonHours: WeekHours; staff: Staff[]; busy: Busy[]; busyByStaff?: BusyByStaff; now?: Date;
}): Slot[] {
  const { day, duration, step, salonHours, staff, busy } = opts;
  if (!(step > 0) || !(duration > 0)) return [];
  const { y, m: mo, d, dow } = tzParts(day);
  const cutoff = (opts.now ?? new Date()).getTime() + 30 * 60000;
  const dayStart = athens(y, mo, d).getTime(), nextDay = athens(y, mo, d + 1).getTime();
  const index = opts.busyByStaff ?? indexBusyByStaff(busy);
  const starts = new Map<number, Date>();
  const map = new Map<number, Slot>();
  for (const s of staff) {
    const hours = intersect(salonHours[dow], s.hours?.[dow] ?? null);
    if (!hours) continue;
    // Keep overnight overlaps and a buffer at the far end for Athens clock changes.
    const mine = (index.get(s.id) ?? []).filter(([a, b]) => a < nextDay + duration * 60000 && b > dayStart);
    const lastStart = toMin(hours.close) - duration;
    for (let m = toMin(hours.open); m <= lastStart; m += step) {
      let start = starts.get(m);
      if (!start) {
        start = athens(y, mo, d, Math.floor(m / 60), m % 60);
        starts.set(m, start);
      }
      const st = start.getTime();
      const en = st + duration * 60000;
      if (st < cutoff) continue; // at least 30 min notice
      if (mine.some(([a, b]) => st < b && en > a)) continue;
      const slot = map.get(m);
      if (slot) slot.staffIds.push(s.id);
      else map.set(m, { start, staffIds: [s.id] });
    }
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, slot]) => slot);
}

// loc: "el-GR" (default) or "en-GB"
export const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
export const fmtDay = (d: Date, loc = "el-GR") => d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
export const fmtDate = (d: Date, o: Intl.DateTimeFormatOptions, loc = "el-GR") => d.toLocaleDateString(loc, { ...o, timeZone: TZ });

const icsText = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/[\r\n]+/g, "\\n");

export function icsFor(o: { uid?:string; title: string; start: Date; end: Date; location: string; description: string }) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Emily Nail Bar//Booking//EN", "BEGIN:VEVENT",
    `UID:${f(o.start)}-${/^[a-f0-9-]{36}$/i.test(o.uid||"")?o.uid:Math.random().toString(36).slice(2)}@emilysnailbar`,
    `DTSTAMP:${f(new Date())}`, `DTSTART:${f(o.start)}`, `DTEND:${f(o.end)}`,
    `SUMMARY:${icsText(o.title)}`, `LOCATION:${icsText(o.location)}`, `DESCRIPTION:${icsText(o.description)}`,
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}
