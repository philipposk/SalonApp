import { normalizeHairGridSettings, parseHairGridSettings, type HairGridSettings } from "./hairGridSettings";
import { sb } from "./supabase";

/** Direct, uncached salon settings read via the project's anon/RLS client;
 * never fall back to seed data just because the database is unavailable. */
export async function getHairGridSettingsForGeneration(): Promise<HairGridSettings | null> {
  try {
    const client = sb();
    if (!client) return null;
    const { data: row, error } = await client.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error || !row?.data || typeof row.data !== "object" || Array.isArray(row.data)) return null;
    return parseHairGridSettings(row.data.hair_grid);
  } catch { return null; }
}

/** Presentation fallback only. The paid endpoint must check the policy itself. */
export async function getHairGridSettings(): Promise<HairGridSettings> {
  return (await getHairGridSettingsForGeneration()) ?? normalizeHairGridSettings(undefined);
}
