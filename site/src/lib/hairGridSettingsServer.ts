import { parseHairCatalog, type HairCatalogItem } from "./hairCustomCatalog";
import { normalizeHairGridSettings, parseHairGridSettings, type HairGridSettings } from "./hairGridSettings";
import { sb } from "./supabase";

/** Direct, uncached salon settings read via the project's anon/RLS client;
 * never fall back to seed data just because the database is unavailable. */
export type HairStudioSettings = { settings: HairGridSettings; catalog: HairCatalogItem[]; catalogConfigured: boolean; visitorCustom: boolean };

export async function getHairStudioSettingsForGeneration(): Promise<HairStudioSettings | null> {
  try {
    const client = sb();
    if (!client) return null;
    const { data: row, error } = await client.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error || !row?.data || typeof row.data !== "object" || Array.isArray(row.data)) return null;
    const settings = parseHairGridSettings(row.data.hair_grid), catalog = parseHairCatalog(row.data.hair_catalog);
    if (!settings || !catalog) return null;
    return { settings, catalog, catalogConfigured: row.data.hair_catalog !== undefined, visitorCustom: row.data.hair_visitor_custom === undefined || row.data.hair_visitor_custom === true };
  } catch { return null; }
}

export async function getHairGridSettingsForGeneration(): Promise<HairGridSettings | null> {
  return (await getHairStudioSettingsForGeneration())?.settings ?? null;
}

/** Presentation fallback only. The paid endpoint must check the policy itself. */
export async function getHairGridSettings(): Promise<HairGridSettings> {
  return (await getHairGridSettingsForGeneration()) ?? normalizeHairGridSettings(undefined);
}
