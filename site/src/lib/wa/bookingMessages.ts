import { SITE_URL } from "../site";
import type { TemplateButton } from "./whatsapp";

// Booking messages on WhatsApp. The database decides who gets what (site_mail_queue); the texts are the
// templates in scripts/wa-templates.mjs, which Meta has to approve.
export type BookingMsg = { template: string; lang: "el" | "en"; params: string[]; key: string };

/** What each template takes: day and time, services, and (except cancellations) the technician. */
export function templateArgs(m: BookingMsg): [name: string, language: string, params: string[], buttons: TemplateButton[]] {
  const cancelled = m.template === "booking_cancelled";
  // The cancellation's button always opens the booking page, so it takes no value.
  return [m.template, m.lang, cancelled ? m.params.slice(0, 2) : m.params, cancelled ? [] : [{ type: "url", suffix: m.key }]];
}

export type NoticeReply = { lang?: string; key?: string | null; call?: string | null };
/** To a client who answers one of these messages while no assistant reads them. */
export function noticeReply({ lang, key, call }: NoticeReply): string {
  const link = key ? `${SITE_URL}/m/${key}` : `${SITE_URL}/book`;
  return lang === "en"
    ? `Messages to this number aren't read. ${key ? "To change or cancel your appointment" : "To book"}: ${link}${call ? `\nOr call us on ${call}.` : ""}`
    : `Τα μηνύματα σε αυτόν τον αριθμό δεν διαβάζονται. ${key ? "Για αλλαγή ή ακύρωση του ραντεβού σου" : "Για νέο ραντεβού"}: ${link}${call ? `\nΉ κάλεσέ μας στο ${call}.` : ""}`;
}

/** The short link in a message (/m/…): booking id and manage token, 32 hex digits each. */
export function manageKey(key: string): { id: string; token: string } | null {
  const m = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})([0-9a-f]{32})$/.exec(key);
  return m && { id: m.slice(1, 6).join("-"), token: m[6] };
}
