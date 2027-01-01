import type { Service } from "./types";

// Picks that are usually a mistake. Shown as a short hint while booking (never blocks),
// and the same rules flag the booking for the salon (salon_private.site_booking_flags in the database).
export type Flag = "two_mani" | "two_pedi" | "two_same" | "extra_no_colour" | "two_removals" | "remove_and_fill";

const COLOUR = ["manicure", "gel-nails", "gel-reinforced", "builder", "extensions-fill", "acrylic-nails", "pedicure", "pedi-gel"];

/** Only add-ons that take no time of their own (French at 0 minutes): there is nothing to book yet. */
export const onlyAddOns = (chosen: Pick<Service, "duration">[]) => chosen.length > 0 && chosen.every((s) => !(s.duration > 0));

export function pickFlags(chosen: Service[]): Flag[] {
  const ids = chosen.map((s) => s.id);
  const has = (id: string) => ids.includes(id);
  const out: Flag[] = [];
  const byCat = new Map<string, number>();
  for (const s of chosen) if (s.category !== "Extra") byCat.set(s.category, (byCat.get(s.category) ?? 0) + 1);
  for (const [cat, n] of byCat) if (n > 1) out.push(cat === "Μανικιούρ" ? "two_mani" : cat === "Πεντικιούρ" ? "two_pedi" : "two_same");
  if ((has("french-ombre") || has("nail-art")) && !ids.some((id) => COLOUR.includes(id))) out.push("extra_no_colour");
  if (has("gel-removal") && has("gel-removal-cut")) out.push("two_removals");
  if (has("extensions-removal") && has("extensions-fill")) out.push("remove_and_fill");
  return out;
}

// Common email typos, so the confirmation and reminders reach the client.
const DOMAINS = ["gmail.com", "yahoo.com", "yahoo.gr", "hotmail.com", "hotmail.gr", "outlook.com", "icloud.com", "live.com", "otenet.gr", "windowslive.com", "mail.com", "ymail.com"];
function dist(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function emailFix(email: string): string | null {
  const m = email.trim().toLowerCase().match(/^([^@\s]+)@([^@\s]+)$/);
  if (!m) return null;
  const [, user, dom] = m;
  if (DOMAINS.includes(dom)) return null;
  let best: string | null = null; let bestD = 3;
  for (const d of DOMAINS) { const x = dist(dom, d); if (x < bestD) { bestD = x; best = d; } }
  return best && bestD <= 2 ? `${user}@${best}` : null;
}

/** The same phone rule as the database (salon.site_phone_ok), so a typo is caught on the form. */
export function phoneOk(phone: string): boolean {
  let d = phone.replace(/[^0-9+]/g, "");
  if (d.startsWith("+")) d = d.slice(1); else if (d.startsWith("00")) d = d.slice(2); else if (d.length === 10) d = "30" + d;
  if (!/^[0-9]{10,15}$/.test(d)) return false;
  if (d.startsWith("30") && !/^30(69[0-9]{8}|2[0-9]{9})$/.test(d)) return false;
  const n = d.slice(-8);
  return !/^([0-9])\1{7}$/.test(n) && !["12345678", "23456789", "87654321", "98765432"].includes(n);
}

// First name and surname: at least two words of two letters or more.
export function fullNameOk(name: string): boolean {
  return name.trim().split(/\s+/).filter((w) => (w.match(/\p{L}/gu) ?? []).length >= 2).length >= 2;
}
