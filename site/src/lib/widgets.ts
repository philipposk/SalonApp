// The words on the home screen widgets of the app. Every widget is one "card" of the same shape, and the
// phone only draws it, so what a widget says can change here without a new app version.
// Shown small it is the big number and the first row; larger sizes add rows and bars.
import { fmtDate, fmtTime } from "./slots";
import type { Lang } from "./i18n";
import type { DeviceVisit } from "./deviceBookings";

/** `until`: seconds since 1970. The phone drops the row by itself after that, also without internet. */
export type Row = { a: string; b: string; c?: string; until?: number };
export type Bar = { l: string; n: number; on?: boolean; off?: boolean };
/** Without `big`, the first row is shown in its place (the next appointment). */
export type Card = { title: string; big?: string; unit?: string; line?: string; rows: Row[]; bars?: Bar[]; foot?: string; link: string };
export const ADMIN_WIDGETS = ["today", "attention", "week", "team", "visits"] as const;
export type AdminWidget = (typeof ADMIN_WIDGETS)[number];
/** `until`: the whole answer is too old after that. `refresh`: seconds before the phone asks again. */
export type Cards = { v: 1; made: number; until: number; refresh: number; cards: Record<AdminWidget, Card> };

type Day = { day: string; n: number; open?: boolean };
export type WidgetData = {
  now: number; midnight: number; today: string; day: string; open: boolean; lang: Lang; n: number;
  next: { at: number; time: string; staff: string; what: string; client?: string }[];
  team: { name: string; n: number; first?: string; last?: string; free: [string, string][]; all_day?: boolean }[];
  week: Day[]; visits: Day[];
  check: number; confirm: number; waitlist: number; chats: number; orders: number; new: number; new7: number; value?: number; value7?: number;
};

const SHORT = { el: ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const short = (d: string, l: Lang) => SHORT[l][utc(d).getUTCDay()];
const dated = (d: string, l: Lang) => `${short(d, l)} ${utc(d).getUTCDate()}/${utc(d).getUTCMonth() + 1}`;
const eur = (n: number) => `${Math.round(Number(n)).toLocaleString("de-DE")}€`;

export function adminCards(d: WidgetData): Cards {
  const l = d.lang, el = l === "el", t = (g: string, e: string) => (el ? g : e);
  const isToday = d.day === d.today, tomorrow = utc(d.day).getTime() - utc(d.today).getTime() === 864e5;
  const when = isToday ? t("Σήμερα", "Today") : tomorrow ? t("Αύριο", "Tomorrow") : dated(d.day, l);
  const todo = ([
    [d.chats, t("στο WhatsApp", "on WhatsApp"), "whatsapp"],
    [d.check, t("ραντεβού για έλεγχο", "bookings to check"), "all"],
    [d.confirm, t("για επιβεβαίωση", "to confirm"), "all"],
    [d.waitlist, t("στη λίστα αναμονής", "on the waiting list"), "all"],
    [d.orders, t(d.orders === 1 ? "παραγγελία" : "παραγγελίες", d.orders === 1 ? "shop order" : "shop orders"), "orders"],
  ] as [number, string, string][]).filter(([n]) => n > 0);
  const sum = todo.reduce((a, [n]) => a + n, 0);
  const working = d.team.filter((p) => p.free.length || p.n);
  const visits = d.visits.at(-1)?.n ?? 0;
  const nothing = d.open ? t("Κανένα ραντεβού ακόμα", "No bookings yet") : t("Κλειστά", "Closed");

  return {
    v: 1, made: d.now, until: d.midnight,
    // Often while the salon works, rarely at night: a widget must not wear the battery out.
    refresh: d.open && isToday ? 25 * 60 : 2 * 3600,
    cards: {
      today: {
        title: when, big: String(d.n), unit: t("ραντεβού", d.n === 1 ? "booking" : "bookings"),
        line: d.n ? t("Κανένα άλλο", "No more left") : nothing,
        rows: d.next.map((b) => ({ a: b.time, b: [b.staff, b.client].filter(Boolean).join(" · "), c: b.what, until: b.at })),
        foot: d.value === undefined ? undefined : `${t("Αξία", "Value")} ${eur(d.value)}`, link: "/staff/today",
      },
      attention: {
        title: t("Θέλουν προσοχή", "To look at"), big: String(sum), unit: t(sum === 1 ? "εκκρεμότητα" : "εκκρεμότητες", sum === 1 ? "thing" : "things"), line: t("Όλα εντάξει", "All good"),
        rows: todo.map(([n, b]) => ({ a: String(n), b })), link: `/admin#${todo[0]?.[2] ?? "all"}`,
      },
      week: {
        title: t("7 μέρες", "7 days"), big: String(d.week.reduce((a, x) => a + x.n, 0)), unit: t("ραντεβού", "bookings"),
        rows: d.week.map((x) => ({ a: dated(x.day, l), b: x.n ? `${x.n} ${t("ραντεβού", x.n === 1 ? "booking" : "bookings")}` : x.open ? t("κανένα", "none") : t("κλειστά", "closed") })),
        bars: d.week.map((x, i) => ({ l: short(x.day, l), n: x.n, on: i === 0, off: !x.open && !x.n })),
        foot: d.value7 === undefined ? undefined : `${t("Αξία", "Value")} ${eur(d.value7)}`, link: "/admin#all",
      },
      team: {
        title: `${t("Ομάδα", "Team")} · ${when}`, big: String(working.length), unit: t("στη δουλειά", "at work"), line: t("Καμία βάρδια", "Nobody working"),
        rows: working.map((p) => ({
          a: p.name, b: p.n ? `${p.n} ${t("ραντεβού", p.n === 1 ? "booking" : "bookings")}` : t("ελεύθερη όλη μέρα", "free all day"),
          c: p.n && p.free.length ? `${t("κενό", "free")} ${p.free.map((g) => g.join("–")).join(", ")}` : undefined,
        })), link: "/staff/today",
      },
      visits: {
        title: t("Το site σήμερα", "Website today"), big: String(visits), unit: t(visits === 1 ? "επισκέπτης" : "επισκέπτες", visits === 1 ? "visitor" : "visitors"),
        rows: [
          { a: String(d.new), b: t("νέα ραντεβού σήμερα", "new bookings today") },
          { a: String(d.new7), b: t("νέα ραντεβού σε 7 μέρες", "new bookings in 7 days") },
          { a: String(d.visits.reduce((a, x) => a + x.n, 0)), b: t("επισκέψεις σε 7 μέρες", "visits in 7 days") },
        ],
        bars: d.visits.map((x, i) => ({ l: short(x.day, l), n: x.n, on: i === d.visits.length - 1 })), link: "/admin#traffic",
      },
    },
  };
}

/** The client's own widget: made on the phone from the appointments it already keeps, with no key and no request. */
export function clientCard(visits: DeviceVisit[], lang: Lang, now = Date.now()): Card {
  const el = lang === "el";
  const ahead = visits.filter((v) => v.status === "confirmed" && +new Date(v.starts_at) > now).sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  return {
    title: el ? "Το ραντεβού μου" : "My appointment", line: el ? "Κλείσε ραντεβού" : "Book a visit",
    rows: ahead.slice(0, 6).map((v) => {
      const at = new Date(v.starts_at);
      return { a: fmtTime(at), b: fmtDate(at, { weekday: "long", day: "numeric", month: "short" }, el ? "el-GR" : "en-GB"), c: [v.services, v.staff_name].filter(Boolean).join(" · "), until: Math.floor(+at / 1000) };
    }),
    link: "/book/manage",
  };
}
