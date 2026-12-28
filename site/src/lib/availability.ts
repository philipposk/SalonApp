import { canDo, fmtTime, indexBusyByStaff, salonDays, slotsForDay, tzParts, type Slot } from "./slots";
import { isClosedDay, isoDay, windowDays } from "./bookingWindow";
import type { Busy, SalonSettings, Service, Staff } from "./types";

// Free times as plain data, for /availability and /api/availability. AI assistants and search
// engines read those, because they can't click through the booking page. Same rules as the booking
// page: booking window, "fully booked" switch, opened days, hours, 30 minutes' notice.

export type DayStatus = "free" | "full" | "closed" | "unavailable"; // closed = the salon or the person doesn't work that day
export type AvailDay = { date: string; status: DayStatus; slots: Slot[] };
export type Query = { serviceIds: string[]; unknown: string[]; staffId: string | null; badStaff: boolean; date: string | null; badDate: boolean; time: string | null; badTime: boolean };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Reads service (one or more, comma separated), staff, date and time. Names work as well as ids. */
export function parseQuery(q: URLSearchParams, services: Service[], staff: Staff[], now = new Date()): Query {
  const asked = [...new Set((q.get("service") ?? "").slice(0, 400).split(",").map((s) => s.trim()).filter(Boolean))];
  const serviceIds: string[] = [], unknown: string[] = [];
  for (const a of asked) {
    const f = fold(a);
    const hit = services.find((s) => s.id === a) ?? services.find((s) => [s.id, s.name, s.name_en ?? ""].some((n) => n && fold(n) === f));
    if (!hit) unknown.push(a);
    else if (!serviceIds.includes(hit.id)) serviceIds.push(hit.id);
  }
  const who = (q.get("staff") ?? "").trim();
  const person = who && who !== "any" ? staff.find((s) => [s.id, s.slug, s.name].some((n) => fold(n) === fold(who))) : undefined;

  const rawDate = (q.get("date") ?? "").trim().toLowerCase();
  const [today, tomorrow] = salonDays(2, now).map(isoDay);
  const date = rawDate === "today" ? today : rawDate === "tomorrow" ? tomorrow : validDay(rawDate) ? rawDate : null;

  const rawTime = (q.get("time") ?? "").trim();
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(rawTime);
  const time = m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
  return { serviceIds, unknown, staffId: person?.id ?? null, badStaff: !!who && who !== "any" && !person, date, badDate: !!rawDate && !date, time, badTime: !!rawTime && !time };
}

export function validDay(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
}

/** Every day of the booking window with its free start times. */
export function freeDays(o: { settings: SalonSettings; services: Service[]; staff: Staff[]; busy: Busy[]; serviceIds: string[]; staffId: string | null; now?: Date }): AvailDay[] {
  const { settings, busy, serviceIds, staffId } = o;
  const now = o.now ?? new Date();
  const duration = o.services.filter((s) => serviceIds.includes(s.id)).reduce((a, s) => a + s.duration, 0);
  const team = o.staff.filter((s) => canDo(s, serviceIds) && (!staffId || s.id === staffId));
  const busyByStaff = indexBusyByStaff(busy);
  const base = { duration, step: settings.slot_step_minutes, salonHours: settings.hours, staff: team, now };
  return salonDays(windowDays(settings), now).map((day) => {
    const slots = isClosedDay(settings, day) ? [] : slotsForDay({ ...base, day, busy, busyByStaff });
    const works = slots.length > 0 || slotsForDay({ ...base, day, busy: [], now: new Date(+day-86400000) }).length > 0;
    return { date: isoDay(day), status: slots.length ? "free" : works ? "full" : "closed", slots };
  });
}

const minutes = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const clock = (s: Slot) => { const p = tzParts(s.start); return p.h * 60 + p.min; };
const nearest = (slots: Slot[], want: number) => [...slots].sort((a, b) => Math.abs(clock(a) - want) - Math.abs(clock(b) - want) || +a.start - +b.start);

export type Answer = {
  status: DayStatus | "past" | "too_far"; // of the day asked about
  slot: Slot | null; // the exact time asked for, when it is free
  sameDay: Slot[]; // closest free times that day
  otherDays: Slot[]; // closest time on each of the nearest other days
};

/** Is the asked day (and time) free, and if not, what comes closest? */
export function answer(days: AvailDay[], date: string, time: string | null): Answer {
  const day = days.find((d) => d.date === date);
  const status = day ? day.status : date < days[0].date ? "past" : "too_far";
  const slot = (time && day?.slots.find((s) => fmtTime(s.start) === time)) || null;
  const sameDay = slot || !day || !time ? [] : nearest(day.slots, minutes(time)).slice(0, 4).sort((a, b) => +a.start - +b.start);
  const gap = (d: string) => Math.abs(Date.parse(d) - Date.parse(date));
  const otherDays = slot || (!time && status === "free") ? [] : days.filter((d) => d.date !== date && d.slots.length)
    .sort((a, b) => gap(a.date) - gap(b.date)).slice(0, 3).sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => (time ? nearest(d.slots, minutes(time))[0] : d.slots[0]));
  return { status, slot, sameDay, otherDays };
}

/** "09:00-13:15, 15:00-20:00": start times that follow each other without a gap, joined up. */
export function timeRanges(slots: Slot[], step: number): string {
  const runs: Slot[][] = [];
  for (const s of slots) {
    const run = runs[runs.length - 1];
    if (run && +s.start - +run[run.length - 1].start === step * 60000) run.push(s); else runs.push([s]);
  }
  return runs.map((r) => (r.length > 1 ? `${fmtTime(r[0].start)}-${fmtTime(r[r.length - 1].start)}` : fmtTime(r[0].start))).join(", ");
}

/** Link to the booking page with everything filled in. The client adds their details and confirms. */
export function bookHref(o: { serviceIds: string[]; staffId?: string | null; date?: string; time?: string; src?: string }) {
  const parts = [["service", o.serviceIds.join(",")], ["staff", o.staffId], ["date", o.date], ["time", o.time], ["src", o.src]];
  return "/book?" + parts.filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!).replace(/%2C/g, ",").replace(/%3A/g, ":")}`).join("&");
}
export const slotHref = (s: Slot, serviceIds: string[], staffId: string | null, src?: string) => bookHref({ serviceIds, staffId, date: isoDay(s.start), time: fmtTime(s.start), src });

/** Client details after the # of a booking link (#name=..&phone=..&email=..&notes=..), or null when there are none. */
export function detailsFromHash(hash: string) {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const read = (k: string, max: number) => (q.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const d = { name: read("name", 80), phone: read("phone", 25), email: read("email", 120), notes: read("notes", 500) };
  return d.name || d.phone || d.email ? d : null;
}
