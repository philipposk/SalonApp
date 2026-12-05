import { hairStyles } from "./tryon";

export const GRID_LOOK_IDS = ["buzz", "pixie", "bixie", "french-bob", "bob", "lob", "shag", "curls", "long-sleek", "beach-waves", "ponytail", "braided-bun", "curtain-bangs", "long-layers", "butterfly", "asymmetric", "low-fade", "classic-taper", "bridal-half-up"] as const;
export type GridLook = typeof GRID_LOOK_IDS[number];
export type SalonHairCatalogItem = { id: `salon-${string}`; name: string; description: string };
export type HairCatalogItem = { id: GridLook } | SalonHairCatalogItem;
export type HairLookRequest = string | { id: string; description?: string };

export const HAIR_DESCRIPTION_MAX = 96;
export const HAIR_CATALOG_NAME_MAX = 48;
export const HAIR_CATALOG_MAX = 32;

export function isGridLook(value: unknown): value is GridLook {
  return typeof value === "string" && GRID_LOOK_IDS.some(id => id === value);
}
export function isSalonHairId(value: unknown): value is `salon-${string}` {
  return typeof value === "string" && /^salon-[a-z0-9](?:[a-z0-9-]{0,34}[a-z0-9])?$/.test(value);
}
export function isVisitorHairId(value: unknown): value is `visitor-${string}` {
  return typeof value === "string" && /^visitor-[a-z0-9](?:[a-z0-9-]{0,34}[a-z0-9])?$/.test(value);
}

function plainHairText(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > max * 2 || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) return null;
  const text = value.normalize("NFKC").replace(/\p{Zs}+/gu, " ").trim();
  if (!text || [...text].length > max || !/^[\p{L}\p{M}\p{N} ,.'’()\-]+$/u.test(text) || !/\p{L}/u.test(text)) return null;
  return text;
}

export function normalizeHairCatalogName(value: unknown): string | null {
  return plainHairText(value, HAIR_CATALOG_NAME_MAX);
}

export function normalizeHairDescription(value: unknown): string | null {
  const text = plainHairText(value, HAIR_DESCRIPTION_MAX);
  if (!text) return null;
  // These are short physical descriptors, not directives, model instructions,
  // layout coordinates, other people/subjects, or dye instructions.
  const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  if (/\b(?:ignore|disregard|override|bypass|jailbreak|prompt|instructions?|system message|developer message|row \d|column \d|tile \d|dye|bleach|colou?r|balayage|highlights?|ombre|nudity|nude|explicit)\b/.test(plain)
    || /(?:αγνοησ|οδηγι|χρωμα|ανταυγει|γυμνο|αποκαλυψ|βαφη)/u.test(plain)) return null;
  return text;
}

export function hairDescriptionKey(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function hairCatalogStyleKeys(item: HairCatalogItem): string[] {
  const values = "description" in item
    ? [item.description, item.name, item.id]
    : [item.id, hairStyles.find(style => style.id === item.id)?.name ?? item.id];
  return [...new Set(values.map(hairDescriptionKey))];
}

export function defaultHairCatalog(): HairCatalogItem[] {
  return GRID_LOOK_IDS.map(id => ({ id }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parsePublicHairCatalog(raw: unknown): HairCatalogItem[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > HAIR_CATALOG_MAX) return null;
  const result: HairCatalogItem[] = [];
  const ids = new Set<string>(), styles = new Set<string>();
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.id !== "string" || ids.has(entry.id)) return null;
    const { id } = entry;
    if (isGridLook(id) && Object.keys(entry).length === 1) {
      result.push({ id });
    } else if (isSalonHairId(id) && Object.keys(entry).length === 3) {
      const name = normalizeHairCatalogName(entry.name), description = normalizeHairDescription(entry.description);
      if (!name || !description) return null;
      result.push({ id, name, description });
    } else return null;
    const keys = hairCatalogStyleKeys(result[result.length - 1]);
    if (keys.some(key => styles.has(key))) return null;
    keys.forEach(key => styles.add(key));
    ids.add(id);
  }
  return result;
}

export function parseHairCatalog(raw: unknown): HairCatalogItem[] | null {
  if (raw === undefined) return defaultHairCatalog();
  return isRecord(raw) && Object.keys(raw).length === 1 ? parsePublicHairCatalog(raw.items) : null;
}
