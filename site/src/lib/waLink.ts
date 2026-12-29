import type { SalonSettings } from "./types";

// "Book on WhatsApp" links on the website. They show only while Admin > WhatsApp has the clients' assistant on.
const NUMBER = (process.env.NEXT_PUBLIC_WA_NUMBER || "").replace(/\D/g, "");
export const waLabel = (lang: string) => (lang === "el" ? "Κλείσε στο WhatsApp" : "Book on WhatsApp");
export function waHref(s: Pick<SalonSettings, "whatsapp">, lang: string, number = NUMBER, text = lang === "el" ? "Γεια! Θα ήθελα να κλείσω ραντεβού." : "Hi! I'd like to book an appointment."): string | null {
  if (s.whatsapp?.clients !== true || !number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
/** "Find my appointments" on the website: this message is answered with a private link, without the AI (wa/clientText.ts, asksForLink). */
export const FIND_TEXT = { el: "Θέλω να δω τα ραντεβού μου", en: "I'd like to see my appointments" };
export const waFindHref = (s: Pick<SalonSettings, "whatsapp">, lang: string, number = NUMBER) => waHref(s, lang, number, FIND_TEXT[lang === "el" ? "el" : "en"]);
