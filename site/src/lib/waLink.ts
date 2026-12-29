import type { SalonSettings } from "./types";

// "Book on WhatsApp" links on the website. They show only while Admin > WhatsApp has the clients' assistant on.
const NUMBER = (process.env.NEXT_PUBLIC_WA_NUMBER || "").replace(/\D/g, "");
export const waLabel = (lang: string) => (lang === "el" ? "Κλείσε στο WhatsApp" : "Book on WhatsApp");
export function waHref(s: Pick<SalonSettings, "whatsapp">, lang: string, number = NUMBER): string | null {
  if (s.whatsapp?.clients !== true || !number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(lang === "el" ? "Γεια! Θα ήθελα να κλείσω ραντεβού." : "Hi! I'd like to book an appointment.")}`;
}
