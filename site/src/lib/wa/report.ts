import { SITE_URL } from "../site";

// The morning, evening and weekly briefs, in words. The numbers come from the database
// (salon_private.site_report_data); this only writes them, the same way for WhatsApp and for Admin > Reports.
// Rule for what goes in: a few lines of numbers, then only what somebody should act on.
export type Kind = "morning" | "evening" | "weekly";
type Off = { name: string; days: string[] }[];
export type Nums = { n: number; value: number; done: number; done_value: number; unmarked: number; unmarked_value: number; no_show: number; cancelled: number; first: string | null; last: string | null; open_days: number; off?: Off };
type Check = { k: string; at: string; name: string; staff?: string; note?: string; n?: number };
export type Data = {
  nums?: Nums; team?: { name: string; n: number; first?: string; last?: string; free: [string, string][]; all_day?: boolean }[];
  checks?: Check[]; confirm?: number; waitlist?: number; chats?: number; new?: number;
  next?: (Nums & { day?: string; checks?: number; confirm?: number }) | null;
  today?: (Nums & { day: string; new: number }) | null; past?: Nums | null; before?: Nums | null;
  days?: { day: string; open: boolean; usual: boolean; n: number }[];
};
export type Report = { id: string | null; kind: Kind; day: string; data: Data };
/** What a phone can leave out. */
export const PARTS = { morning: ["team", "gaps"], evening: ["new", "next"], weekly: ["compare", "days"], all: ["money", "checks"] } as const;
export type Line = { t: "text" | "head" | "item"; s: string };

const DAYS = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"], SHORT = ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"];
const MONTHS = ["Ιανουαρίου", "Φεβρουαρίου", "Μαρτίου", "Απριλίου", "Μαΐου", "Ιουνίου", "Ιουλίου", "Αυγούστου", "Σεπτεμβρίου", "Οκτωβρίου", "Νοεμβρίου", "Δεκεμβρίου"];
const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const plus = (d: string, n: number) => new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10);
const long = (d: string) => `${DAYS[utc(d).getUTCDay()]} ${utc(d).getUTCDate()} ${MONTHS[utc(d).getUTCMonth()]}`;
const dm = (d: string) => `${utc(d).getUTCDate()}/${utc(d).getUTCMonth() + 1}`;
const short = (d: string) => `${SHORT[utc(d).getUTCDay()]} ${dm(d)}`;
export const eur = (n: number) => `${Number(n).toLocaleString("de-DE", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}€`;
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const bookings = (n: number) => (n ? many(n, "ραντεβού", "ραντεβού") : "κανένα ραντεβού");
const WHY: Record<string, string> = { closed: "κλειστή μέρα", staff_off: "δεν είναι πια στην ομάδα", hours: "εκτός ωραρίου", phone: "λάθος τηλέφωνο", no_show: "δεν είχε έρθει άλλη φορά" };

export function title(r: Pick<Report, "kind" | "day">): string {
  if (r.kind === "weekly") return `Εβδομάδα ${dm(r.day)} έως ${dm(plus(r.day, 6))}`;
  return `${r.kind === "morning" ? "Πρωί" : "Βράδυ"}, ${long(r.day)}`;
}

// One line per booking, also when it has more than one thing to check.
function checkLines(list: Check[], withDay: boolean, max = 6): string[] {
  const by = new Map<string, { c: Check; why: string[] }>();
  for (const c of list) {
    if (c.k === "no_phone") continue; // one line of its own, see toCheck
    const k = c.k === "same_phone" ? `p${c.at}${c.name}` : `${c.at}|${c.name}|${c.staff}`;
    const why = c.k === "same_phone" ? `${c.n} ραντεβού από το ίδιο τηλέφωνο` : c.k === "picks" ? c.note ?? "" : c.k === "hours" ? `εκτός ωραρίου (${c.staff})` : c.k === "staff_off" ? `${c.staff}: ${WHY.staff_off}` : WHY[c.k] ?? "";
    if (!why) continue;
    const had = by.get(k); if (had) had.why.push(why); else by.set(k, { c, why: [why] });
  }
  const all = Array.from(by.values()).map(({ c, why }) => `${withDay ? `${short(c.at.slice(0, 10))} ` : ""}${c.at.slice(11)} ${c.name}: ${why.join(", ")}`);
  return all.length > max ? [...all.slice(0, max - 1), `και άλλα ${all.length - max + 1}`] : all;
}

const confirmText = (n: number) => (n === 1 ? "1 ραντεβού από νέο τηλέφωνο, θέλει επιβεβαίωση" : `${n} ραντεβού από νέα τηλέφωνα, θέλουν επιβεβαίωση`);
function toCheck(d: Data, withDay: boolean): string[] {
  const none = d.checks?.find((c) => c.k === "no_phone")?.n;
  return [
    ...checkLines(d.checks ?? [], withDay),
    ...(none ? [`${none} ραντεβού χωρίς τηλέφωνο`] : []),
    ...(d.confirm ? [confirmText(d.confirm)] : []),
    ...(d.waitlist ? [`${d.waitlist} στη λίστα αναμονής για σήμερα`] : []),
    ...(d.chats ? [many(d.chats, "πελάτισσα περιμένει απάντηση στο WhatsApp", "πελάτισσες περιμένουν απάντηση στο WhatsApp")] : []),
  ];
}

// What happened, honest about what nobody has marked.
function happened(n: Nums, money: boolean): string[] {
  const out: string[] = [], m = (v: number) => (money ? ` (${eur(v)})` : "");
  const bits = [n.done && `${n.done} σημειωμένα «έγινε»${m(n.done_value)}`, n.no_show && many(n.no_show, "δεν ήρθε", "δεν ήρθαν"), n.cancelled && many(n.cancelled, "ακυρώθηκε", "ακυρώθηκαν")].filter(Boolean);
  if (bits.length) out.push(bits.join(" · "));
  if (n.unmarked) out.push(`${n.unmarked} χωρίς σημείωση${m(n.unmarked_value)}: «έγινε» ή «δεν ήρθε»;`);
  return out;
}

// A change of 10% or more, with a reason only where the data has one.
function compare(p: Nums, b: Nums): string[] {
  if (b.n < 5) return [];
  const diff = p.n - b.n, pct = Math.round((diff / b.n) * 100);
  if (Math.abs(pct) < 10) return [];
  const less = diff < 0, why: string[] = [];
  const days = p.open_days - b.open_days, off = (o?: Off) => (o ?? []).reduce((n, x) => n + x.days.length, 0);
  if (days && days < 0 === less) why.push(many(Math.abs(days), less ? "ανοιχτή μέρα λιγότερη" : "ανοιχτή μέρα παραπάνω", less ? "ανοιχτές μέρες λιγότερες" : "ανοιχτές μέρες παραπάνω"));
  if (less && off(p.off) > off(b.off)) why.push(`έλειπαν: ${p.off!.map((x) => `${x.name} (${x.days.map(short).join(", ")})`).join(", ")}`);
  if (less && p.cancelled + p.no_show >= b.cancelled + b.no_show + 3) why.push(`${p.cancelled + p.no_show} ακυρώσεις ή απουσίες, από ${b.cancelled + b.no_show}`);
  return [`${Math.abs(diff)} ${less ? "λιγότερα" : "περισσότερα"} από την προηγούμενη εβδομάδα (${less ? "−" : "+"}${Math.abs(pct)}%)${why.length ? `. ${why.join(". ")}` : ""}`];
}

/** The brief as lines, the first one its main numbers. `hide`: the parts this phone doesn't want. */
export function reportLines(r: Report, hide: string[] = []): Line[] {
  const d = r.data, show = (k: string) => !hide.includes(k), money = show("money"), out: Line[] = [];
  const text = (...s: string[]) => s.forEach((x) => out.push({ t: "text", s: x })), head = (s: string) => out.push({ t: "head", s });
  const items = (s: string[]) => s.forEach((x) => out.push({ t: "item", s: x }));
  const worth = (n: Nums, label: string) => (money && n.n ? ` · ${label} ${eur(n.value)}` : "");
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const span = (n: Nums) => (n.first ? (n.n > 1 ? ` · πρώτο ${n.first}, τελευταίο ${n.last}` : ` · στις ${n.first}`) : "");
  const checks = (withDay: boolean, none: boolean) => {
    if (!show("checks") || !d.checks) return; // the names are removed after 90 days
    const c = toCheck(d, withDay);
    if (c.length) { head("Για έλεγχο"); items(c); } else if (none) text("Τίποτα για έλεγχο ✓");
  };
  if (r.kind === "morning" && d.nums) {
    text(cap(bookings(d.nums.n)) + span(d.nums) + worth(d.nums, "αξία"));
    checks(false, true);
    const team = (d.team ?? []).map((t) => {
      const gaps = !show("gaps") ? "" : t.all_day ? "ελεύθερη όλη μέρα" : t.free.length ? `${t.free.length > 1 ? "κενά" : "κενό"} ${t.free.map((g) => g.join("–")).join(", ")}` : "";
      const own = show("team") ? (t.n ? `${t.n}, ${t.first}–${t.last}` : gaps && t.all_day ? "" : "κανένα") : "";
      const s = [own, gaps].filter(Boolean).join(" · ");
      return s && `${t.name}: ${s}`;
    }).filter(Boolean) as string[];
    if (team.length) { head(show("team") ? "Ομάδα" : "Κενά από 1 ώρα"); items(team); }
  } else if (r.kind === "evening" && d.nums) {
    text(cap(bookings(d.nums.n)) + worth(d.nums, "αξία"), ...happened(d.nums, money));
    if (show("new") && d.new) text(many(d.new, "νέο ραντεβού κλείστηκε σήμερα", "νέα ραντεβού κλείστηκαν σήμερα"));
    if (show("checks") && d.chats) text(cap(toCheck({ chats: d.chats }, false)[0]));
    if (show("next") && d.next?.day) {
      head(`Επόμενη μέρα, ${long(d.next.day)}`);
      text(cap(bookings(d.next.n)) + span(d.next) + worth(d.next, "αξία"));
      if (show("checks") && d.next.checks) text(`${d.next.checks} για έλεγχο, στο πρωινό`);
      if (show("checks") && d.next.confirm) text(confirmText(d.next.confirm));
    }
  } else if (r.kind === "weekly") {
    if (show("today") && d.today) {
      head(`Σήμερα, ${long(d.today.day)}`);
      text(cap(bookings(d.today.n)) + worth(d.today, "αξία"), ...happened(d.today, money));
      if (show("new") && d.today.new) text(many(d.today.new, "νέο ραντεβού κλείστηκε σήμερα", "νέα ραντεβού κλείστηκαν σήμερα"));
    }
    if (d.past) {
      head(`Η εβδομάδα που τελειώνει, ${dm(plus(r.day, -7))} έως ${dm(plus(r.day, -1))}`);
      text(cap(bookings(d.past.n)) + worth(d.past, "αξία"), ...happened(d.past, money));
      if (show("compare") && d.before) text(...compare(d.past, d.before));
    }
    if (d.next) {
      head(`Η επόμενη, ${dm(r.day)} έως ${dm(plus(r.day, 6))}`);
      text(cap(bookings(d.next.n)) + worth(d.next, "περιμένουμε"));
      if (show("days") && d.days) text(d.days.filter((x) => x.open || x.usual || x.n).map((x) => `${SHORT[utc(x.day).getUTCDay()]} ${x.open ? x.n : x.n ? `κλειστά (${x.n})` : "κλειστά"}`).join(" · "));
      if (show("days")) text(...(d.next.off ?? []).map((o) => `${o.name}: δεν δουλεύει ${o.days.map(short).join(", ")}`));
      checks(true, true);
    }
  }
  return out;
}

export const reportLink = (r: Pick<Report, "id">) => `${SITE_URL}/admin${r.id ? `?report=${r.id}` : ""}#reports`;

/** The whole brief as one WhatsApp message. */
export function reportText(r: Report, hide: string[] = [], first = false): string {
  const body = reportLines(r, hide).map((l) => (l.t === "head" ? `\n*${l.s}*` : l.t === "item" ? `- ${l.s}` : l.s)).join("\n");
  return `*${title(r)}*\n${body}\n\n${reportLink(r)}${first ? "\n\nΑλλάζεις ώρα ή περιεχόμενο γράφοντάς μου, π.χ. «το πρωινό στις 8:30» ή «χωρίς ποσά»." : ""}`;
}

/** The template Meta approves (salon_report) holds three short values; the button brings the rest. */
export function reportTemplate(r: Report, hide: string[] = []): { params: string[]; payload: string } {
  const n = r.kind === "weekly" ? r.data.next : r.data.nums;
  const money = !hide.includes("money"), d: Data = r.kind === "evening" ? { confirm: r.data.next?.confirm, chats: r.data.chats } : r.data;
  const count = new Set((d.checks ?? []).filter((c) => c.k !== "no_phone").map((c) => `${c.at}|${c.name}`)).size + (r.kind === "evening" ? r.data.next?.checks ?? 0 : 0);
  const checks = [count && `${count} ραντεβού`, ...toCheck({ ...d, checks: d.checks?.filter((c) => c.k === "no_phone") }, false)].filter(Boolean).join(", ");
  const numbers = !n?.n ? "κανένα" : [String(n.n), r.kind === "morning" && n.first && `πρώτο ${n.first}, τελευταίο ${n.last}`, money && `αξία ${eur(n.value)}`,
    r.kind === "evening" && n.unmarked && `${n.unmarked} χωρίς σημείωση`].filter(Boolean).join(", ");
  return { params: [title(r), numbers, hide.includes("checks") ? "δες την αναφορά" : checks || "τίποτα"], payload: `report:${r.kind}:${r.day}` };
}

/** The payload of the button under a brief. */
export function reportPayload(p: string | undefined): { kind: Kind; day: string } | null {
  const m = /^report:(morning|evening|weekly):(\d{4}-\d{2}-\d{2})$/.exec(p ?? "");
  return m && { kind: m[1] as Kind, day: m[2] };
}
