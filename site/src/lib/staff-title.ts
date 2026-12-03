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
