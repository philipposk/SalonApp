import type { Busy, DayHours, Staff, WeekHours } from "./types";

// Times are handled in the salon's local time (Europe/Athens) on the client,
// which is where customers book from in practice.

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

export function intersect(a: DayHours, b: DayHours): DayHours {
  if (!a || !b) return null;
  const open = Math.max(toMin(a.open), toMin(b.open));
  const close = Math.min(toMin(a.close), toMin(b.close));
  if (close <= open) return null;
  const f = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  return { open: f(open), close: f(close) };
}

export function canDo(staff: Staff, serviceIds: string[]) {
  return !staff.service_ids?.length || serviceIds.every((id) => staff.service_ids.includes(id));
}

export type Slot = { start: Date; staffIds: string[] };

export function slotsForDay(opts: {
  day: Date; duration: number; step: number; salonHours: WeekHours; staff: Staff[]; busy: Busy[]; now?: Date;
}): Slot[] {
  const { day, duration, step, salonHours, staff, busy } = opts;
  const now = opts.now ?? new Date();
  const dow = day.getDay();
  const map = new Map<number, string[]>();
  for (const s of staff) {
    const hours = intersect(salonHours[dow], s.hours?.[dow] ?? null);
    if (!hours) continue;
    const mine = busy
      .filter((b) => b.staff_id === s.id)
      .map((b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()]);
    for (let m = toMin(hours.open); m + duration <= toMin(hours.close); m += step) {
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60);
      const st = start.getTime();
      const en = st + duration * 60000;
      if (st < now.getTime() + 30 * 60000) continue; // at least 30 min notice
      if (mine.some(([a, b]) => st < b && en > a)) continue;
      const list = map.get(m) ?? [];
      list.push(s.id);
      map.set(m, list);
    }
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([m, ids]) => ({
    start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60),
    staffIds: ids,
  }));
}

export const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

export function icsFor(o: { title: string; start: Date; end: Date; location: string; description: string }) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Emily Nail Bar//Booking//EN", "BEGIN:VEVENT",
    `UID:${f(o.start)}-${Math.random().toString(36).slice(2)}@emilysnailbar`,
    `DTSTAMP:${f(new Date())}`, `DTSTART:${f(o.start)}`, `DTEND:${f(o.end)}`,
    `SUMMARY:${o.title}`, `LOCATION:${o.location}`, `DESCRIPTION:${o.description.replace(/\n/g, "\\n")}`,
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}
