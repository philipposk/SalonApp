import type { Lang } from "./i18n";

// Restrict localization to known role synonyms; independently entered titles stay intact.
function roleKey(title: string): string {
  return title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/[‐‑–—-]+/g, " ").trim().replace(/\s+/g, " ");
}
const nailRoles = new Set([
  "Nail Artist", "Nail Technician", "Senior Nail Technician", "Nail Specialist",
  "Τεχνίτρια νυχιών", "Τεχνικός νυχιών", "Ειδικός νυχιών", "Τεχνίτρια ονυχοπλαστικής",
  "Τεχνίτρια περιποίησης νυχιών", "Ειδικός περιποίησης νυχιών", "Pedicure & care specialist",
].map(roleKey));

export function staffTitle(title: string, lang: Lang): string {
  const role = roleKey(title);
  const nail = lang === "el" ? "Τεχνίτρια νυχιών" : "Nail Artist";
  if (nailRoles.has(role)) return nail;
  if (["founder & nail artist", "founder and nail artist", "ιδρυτρια & τεχνιτρια νυχιων", "ιδρυτρια και τεχνιτρια νυχιων"].includes(role)) {
    return lang === "el" ? `Ιδρύτρια & ${nail}` : `Founder & ${nail}`;
  }
  return title;
}

// Profile text is stored in one language. Known texts are shown in the visitor's
// language; anything else the salon writes stays exactly as entered.
const profileTexts: { el: string; en: string }[] = [
  {
    el: "Η Emily άνοιξε το στούντιο για να δημιουργήσει έναν χώρο όπου κάθε λεπτομέρεια μετράει. Αγαπά το καθαρό ρωσικό μανικιούρ και τα απαλά, φυσικά σχήματα.",
    en: "Emily opened the studio to create a place where every detail matters. She loves clean Russian manicures and soft, natural shapes.",
  },
  { el: "Ρωσικό μανικιούρ", en: "Russian manicure" },
  { el: "Ημιμόνιμο", en: "Gel" },
  { el: "Σχέδια νυχιών", en: "Nail art" },
];

export function staffText(text: string, lang: Lang): string {
  const key = roleKey(text);
  return profileTexts.find(({ el, en }) => roleKey(el) === key || roleKey(en) === key)?.[lang] ?? text;
}
