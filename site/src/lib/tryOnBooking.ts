import type { Lang } from "./i18n";
import { artColours, resolveHaircutColour, hairStyles, nailArts, nailCharms, nailDesigns, nailLengths, nailShapes } from "./tryon";
import { nameOf, tryonDicts } from "./tryonText";

const fields = [nailDesigns, nailShapes, nailLengths, nailArts, nailCharms, artColours] as const;
const namespaces = ["", "shape", "length", "art", "charm", "colour"] as const;
type Look = { design: string; shape: string; length: string; art: string; charm: string; artColour: string; accent: boolean };

// This link carries only catalog IDs and an optional RGB shade, never a photo or contact details.
export function nailBookingHref(serviceId: string, look: Look) {
  const lookId = [look.design, look.shape, look.length, look.art, look.charm, look.artColour, look.accent ? "ring" : "all"].join(".");
  return "/book?" + new URLSearchParams({ service: serviceId, nailLook: lookId }).toString();
}

export function nailBookingNote(lookId: string | null, lang: Lang): string {
  if (!lookId || lookId.length > 150) return "";
  const parts = lookId.split(".");
  if (parts.length !== 7 || !["all", "ring"].includes(parts[6])) return "";
  const customBase = /^custom-([a-f0-9]{6})$/i.exec(parts[0]);
  const picked = fields.map((items, i) => i === 0 && customBase
    ? { id: "custom", name: `${lang === "el" ? "Δικό σου χρώμα" : "Custom colour"} #${customBase[1].toUpperCase()}` }
    : items.find((item) => item.id === parts[i]));
  if (!picked.every((x) => x !== undefined)) return "";

  const labels = lang === "el"
    ? { prefix: "Σχέδιο από τη δοκιμή νυχιών", shape: "Σχήμα", length: "Μήκος", art: "Σχέδιο", charm: "Στολίδι", colour: "Χρώμα σχεδίου", ring: "Σχέδιο και στολίδια μόνο στον παράμεσο" }
    : { prefix: "Nail try-on look", shape: "Shape", length: "Length", art: "Art", charm: "Charm", colour: "Art colour", ring: "Art and charms on the ring finger only" };
  const t = tryonDicts[lang];
  const names = picked.map((item, i) => nameOf(t, namespaces[i] ? `${namespaces[i]}:${item!.id}` : item!.id, item!.name));
  const entries = [
    `${labels.prefix}: ${names[0]}`,
    parts[1] !== "natural" ? `${labels.shape}: ${names[1]}` : "",
    parts[2] !== "natural" ? `${labels.length}: ${names[2]}` : "",
    parts[3] !== "none" ? `${labels.art}: ${names[3]}` : "",
    parts[4] !== "none" ? `${labels.charm}: ${names[4]}` : "",
    parts[3] !== "none" ? `${labels.colour}: ${names[5]}` : "",
    parts[6] === "ring" && (parts[3] !== "none" || parts[4] !== "none") ? labels.ring : "",
  ];
  return entries.filter(Boolean).join(" · ");
}

// Never carry the uploaded photo or a generated image into a booking.
export function hairBookingNote(lookId: string | null, serviceId: string | null, lang: Lang): string {
  if (!lookId || lookId.length > 40 || !["haircut", "coiffure"].includes(serviceId ?? "")) return "";
  const [cutId, tintId, extra] = lookId.split(".");
  if (extra !== undefined || ["balayage", "copper", "platinum"].includes(cutId) || (serviceId === "coiffure" && !["updo","ponytail","braided-bun","bridal-half-up"].includes(cutId))) return "";
  const style = hairStyles.find(({ id }) => id === cutId);
  const tint = resolveHaircutColour(tintId);
  if (tintId !== undefined && !tint) return "";
  if (!style) return "";
  const prefix = lang === "el" ? "Στυλ από τη δοκιμή μαλλιών" : "Hair try-on look";
  const cut = `${prefix}: ${nameOf(tryonDicts[lang], `hair:${style.id}`, style.name)}`;
  return tint ? `${cut} · ${lang === "el" ? "Χρώμα" : "Colour"}: ${lang === "el" ? tint.nameEl : tint.name}` : cut;
}
