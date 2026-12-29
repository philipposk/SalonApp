// Appointment reminders that the phone itself shows, even with no internet. Only in the app.
import { fmtDay, fmtTime } from "./slots";
import { locale, type Lang } from "./i18n";
import { native } from "./app";
import type { DeviceVisit } from "./deviceBookings";

const HOUR = 3600_000;
export type Reminder = { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle: true }; isExactNotification: false };

/** A stable number for one reminder; phones want whole numbers, not text. */
export function reminderId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 1) || 1;
}

/** The reminders still ahead of us: one the day before and one two hours before each visit. */
export function remindersFor(visits: DeviceVisit[], lang: Lang, now = Date.now()): Reminder[] {
  const el = lang === "el";
  return visits.flatMap((v) => {
    const start = new Date(v.starts_at);
    if (!Number.isFinite(+start) || v.status !== "confirmed") return [];
    const time = fmtTime(start);
    const body = `${v.services}, ${fmtDay(start, locale(lang))}, ${time}`;
    return ([
      ["day", 24, el ? `Ραντεβού αύριο στις ${time}` : `Appointment tomorrow at ${time}`],
      ["soon", 2, el ? `Ραντεβού σε 2 ώρες, στις ${time}` : `Appointment in 2 hours, at ${time}`],
    ] as const).flatMap(([kind, hours, title]) => {
      const at = new Date(+start - hours * HOUR);
      return +at > now ? [{ id: reminderId(`${v.id}:${kind}`), title, body, schedule: { at, allowWhileIdle: true as const }, isExactNotification: false as const }] : [];
    });
  });
}

const KEY = "emily-app-reminders";
export const remindersWanted = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const want = (on: boolean) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch {} };

// One change at a time, so an older refresh can never bring back reminders that were just removed.
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const next = line.then(job, job);
  line = next.catch(() => {});
  return next;
}

async function clear() {
  const old = await native<{ notifications?: { id: number }[] }>("LocalNotifications", "getPending");
  if (old?.notifications?.length) await native("LocalNotifications", "cancel", { notifications: old.notifications.map(({ id }) => ({ id })) });
}

/** Makes the phone match the list: a moved or cancelled visit loses its old reminders. False when the phone failed. */
async function syncReminders(visits: DeviceVisit[], lang: Lang): Promise<boolean> {
  if (!remindersWanted()) return true;
  await clear();
  const notifications = remindersFor(visits, lang);
  return !notifications.length || !!(await native("LocalNotifications", "schedule", { notifications }));
}

/** Asks the phone for permission and turns reminders on. */
export async function turnOnReminders(visits: DeviceVisit[], lang: Lang): Promise<"on" | "refused" | "failed"> {
  const answer = await native<{ display?: string }>("LocalNotifications", "requestPermissions");
  if (answer?.display !== "granted") return "refused";
  return inLine(async () => {
    want(true);
    if (await syncReminders(visits, lang)) return "on" as const;
    want(false);
    return "failed" as const;
  });
}
export const turnOffReminders = () => inLine(async () => { want(false); await clear(); });

/** For a phone the whole team shares: no client's appointments or reminders stay on it. */
export const forgetOnPhone = () => inLine(async () => { await native("Preferences", "remove", { key: "visits" }); await clear(); });

/** Keeps a copy for the offline screen and refreshes the reminders. */
export async function rememberOnPhone(visits: DeviceVisit[], lang: Lang) {
  const items = visits.map((v) => ({ starts_at: v.starts_at, day: fmtDay(new Date(v.starts_at), locale(lang)), time: fmtTime(new Date(v.starts_at)), services: v.services, staff: v.staff_name }));
  await inLine(async () => {
    await native("Preferences", "set", { key: "visits", value: JSON.stringify({ lang, items }) });
    await syncReminders(visits, lang);
  });
}
