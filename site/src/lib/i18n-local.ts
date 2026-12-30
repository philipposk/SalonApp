import type { Lang } from "./i18n";
import type { WeekHours } from "./types";

// Plain facts about the salon, in the words people type when they look for one.
// The home page is mostly pictures, so search engines and AI assistants read these.
// No verb addresses the client, so the text suits both Greek forms (εσείς / εσύ).
export const localText = {
  en: {
    title: "Nail salon in Vyronas, Athens",
    text: (name: string) => `${name} is a nail salon in Vyronas, Athens, for manicure, pedicure, gel, extensions and nail art, with a hair studio upstairs. Appointments can be booked online on this site, day or night, with live free times.`,
    prices: "All services and prices", times: "Free times", visit: "Address and directions",
    bookTitle: "Book online", bookDesc: (name: string) => `Book a manicure, pedicure or gel nails online at ${name}, a nail salon in Vyronas, Athens. Live free times and prices.`,
    visitTitle: "Contact, address and hours", visitDesc: (name: string, address: string, phone: string) => `${name}, nail salon in Vyronas, Athens. ${address}. Phone ${phone}. Opening hours and directions.`,
    pricesTitle: "Manicure and pedicure prices", pricesDesc: (name: string) => `Prices for manicure, pedicure, gel, extensions and nail art at ${name} in Vyronas, Athens. Book online.`,
  },
  el: {
    title: "Νυχάδικο στον Βύρωνα",
    text: (name: string) => `Το ${name} είναι νυχάδικο στον Βύρωνα, στην Αθήνα, για μανικιούρ, πεντικιούρ, gel, τεχνητά νύχια και nail art, με κομμωτήριο στον πάνω όροφο. Τα ραντεβού κλείνονται online σε αυτή τη σελίδα, όλο το 24ωρο, με τις ελεύθερες ώρες σε πραγματικό χρόνο.`,
    prices: "Όλες οι υπηρεσίες και οι τιμές", times: "Ελεύθερες ώρες", visit: "Διεύθυνση και οδηγίες",
    bookTitle: "Online ραντεβού", bookDesc: (name: string) => `Online ραντεβού για μανικιούρ, πεντικιούρ και gel στο ${name}, νυχάδικο στον Βύρωνα. Ελεύθερες ώρες σε πραγματικό χρόνο και τιμές.`,
    visitTitle: "Επικοινωνία, διεύθυνση και ωράριο", visitDesc: (name: string, address: string, phone: string) => `${name}, νυχάδικο στον Βύρωνα. ${address}. Τηλέφωνο ${phone}. Ωράριο και οδηγίες.`,
    pricesTitle: "Τιμές για μανικιούρ και πεντικιούρ", pricesDesc: (name: string) => `Τιμές για μανικιούρ, πεντικιούρ, gel, τεχνητά νύχια και nail art στο ${name}, στον Βύρωνα. Online ραντεβού.`,
  },
} satisfies Record<Lang, unknown>;

/** Opening hours in one line, with days that share the same hours joined: "Mon-Fri 09:00-21:00, Sat 09:00-17:00". */
export function hoursLine(hours: WeekHours, days: readonly string[], closed: string): string {
  const groups: { from: number; to: number; text: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const h = hours[d]; const text = h ? `${h.open}-${h.close}` : closed;
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.to = d; else groups.push({ from: d, to: d, text });
  }
  return groups.map((g) => `${days[g.from]}${g.to === g.from ? "" : `-${days[g.to]}`} ${g.text}`).join(", ");
}
