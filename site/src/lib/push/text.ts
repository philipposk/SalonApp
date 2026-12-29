// The words of a notification. The database decides what is worth one (site_push_claim) and hands over
// the facts; one device gets one message, however many things are new. Greek, as the team reads it.
export type PushEvent = {
  id: number; kind: "new" | "moved" | "cancelled" | "chat" | "test"; reasons: string[];
  client?: string; staff?: string; services?: string; at?: string; was?: string; // "YYYY-MM-DD HH:MI", Athens time
};
export type PushMessage = { title: string; body: string; url: string; tag: string };

export const WHY: Record<string, string> = {
  soon: "Ξεκινά σε λιγότερο από 3 ώρες", gap: "Άνοιξε κενό", no_show: "Δεν ήρθε σε παλιότερο ραντεβού", many: "Έχει ήδη τρία ή περισσότερα ραντεβού",
  repeat: "Ίδια υπηρεσία ξανά σε λίγες μέρες, ίσως κατά λάθος", conn: "Τρία ή περισσότερα ραντεβού από την ίδια σύνδεση σε μία ώρα",
  two_mani: "Δύο μανικιούρ μαζί", two_pedi: "Δύο πεντικιούρ μαζί", two_same: "Δύο υπηρεσίες ίδιου είδους", extra_no_colour: "Γαλλικό ή σχέδια χωρίς βαφή",
  two_removals: "Δύο αφαιρέσεις ημιμόνιμου", remove_and_fill: "Αφαίρεση και συντήρηση τεχνητών μαζί", same_day: "Δεύτερο ραντεβού την ίδια μέρα",
};
const DAY = ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"];
const LINES = 4;

const athensDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(d);
/** "σήμερα 12:00", "αύριο 12:00" or "Δευ 4/1 12:00". */
export function when(at: string | undefined, now = new Date()): string {
  if (!at) return "";
  const [day, time] = at.split(" ");
  const [y, m, d] = day.split("-").map(Number);
  const [ty, tm, td] = athensDay(now).split("-").map(Number);
  const ahead = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
  return `${ahead === 0 ? "σήμερα" : ahead === 1 ? "αύριο" : `${DAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}/${m}`} ${time}`;
}

const HEAD = { new: "Νέο ραντεβού", moved: "Αλλαγή ώρας", cancelled: "Ακύρωση" } as const;
export function head(e: PushEvent, now = new Date()): string {
  if (e.kind === "test") return "Οι ειδοποιήσεις λειτουργούν";
  if (e.kind === "chat") return `Περιμένει απάντηση στο WhatsApp${e.client ? `: ${e.client}` : ""}`;
  const time = e.kind === "moved" && e.was ? `${when(e.was, now)} → ${when(e.at, now)}` : when(e.at, now);
  return `${HEAD[e.kind]}: ${[e.client, time].filter(Boolean).join(", ")}`;
}
export const why = (e: PushEvent) => e.reasons.map((r) => WHY[r]).filter(Boolean).join(", ");

export function pushMessage(events: PushEvent[], now = new Date()): PushMessage {
  const chats = events.filter((e) => e.kind === "chat").length;
  // A tap opens the list under the bell, where each one can be judged. A client who waits comes first.
  const url = chats && chats === events.length ? "/admin#whatsapp" : events[0].kind === "test" ? "/admin" : "/admin?bell=1";
  // The same batch sent twice replaces itself on the phone.
  const tag = `salon-${Math.min(...events.map((e) => e.id))}`;
  if (events.length === 1) {
    const e = events[0];
    const what = [e.services, e.staff].filter(Boolean).join(", με ");
    return { title: head(e, now), body: e.kind === "test" ? "Έτσι θα έρχονται σε αυτή τη συσκευή." : [why(e), what].filter(Boolean).join("\n"), url, tag };
  }
  const lines = events.slice(0, LINES).map((e) => [head(e, now), why(e)].filter(Boolean).join(". "));
  if (events.length > LINES) lines.push(`και άλλα ${events.length - LINES}`);
  return { title: `${events.length} νέα από το σαλόνι`, body: lines.join("\n"), url, tag };
}
