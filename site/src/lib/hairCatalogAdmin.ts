import { parseHairCatalog, type HairCatalogItem } from "./hairCustomCatalog";

export class HairCatalogConflict extends Error {}
export function reorderHairCatalog(rows: HairCatalogItem[], id: string, index: number) {
  const from = rows.findIndex(item => item.id === id);
  if (from < 0 || !Number.isInteger(index) || index < 0 || index >= rows.length || from === index) return rows;
  const next = [...rows];
  next.splice(index, 0, next.splice(from, 1)[0]);
  return next;
}
// Check again on every CAS retry. Compare normalized rows, not jsonb object-key order.
export function mergeHairCatalog(latest: Record<string, unknown>, observed: unknown, draft: HairCatalogItem[]) {
  const rows = parseHairCatalog({ items: draft });
  if (!rows) throw new Error("Invalid haircut catalog");
  const now = parseHairCatalog(latest.hair_catalog);
  const old = parseHairCatalog(observed);
  const changed = old && now ? JSON.stringify(old) !== JSON.stringify(now) : JSON.stringify(latest.hair_catalog) !== JSON.stringify(observed);
  if (changed && JSON.stringify(now) !== JSON.stringify(rows)) throw new HairCatalogConflict("Catalog changed");
  return { ...latest, hair_catalog: { items: rows } };
}
