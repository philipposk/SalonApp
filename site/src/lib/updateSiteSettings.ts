import type { sb } from "./supabase";

type SettingsClient = NonNullable<ReturnType<typeof sb>>;
type SettingsData = Record<string, unknown>;

export class SettingsConflict extends Error {}

/** Re-read on a concurrent edit and update only the caller's own settings. The
 * existing salon.site_settings UPDATE RLS still requires an active admin. */
export async function updateSiteSettings(client: SettingsClient, merge: (data: SettingsData) => SettingsData) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: row, error } = await client.from("site_settings").select("data,updated_at").eq("id", 1).single();
    if (error || !row || !row.data || typeof row.data !== "object" || Array.isArray(row.data)) throw new Error("Cannot read settings");
    const next = merge(row.data as SettingsData);
    const previous = typeof row.updated_at === "string" ? row.updated_at : null;
    const nextStamp = new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
    const update = client.from("site_settings").update({ data: next, updated_at: nextStamp }).eq("id", 1);
    const compare = previous === null ? update.is("updated_at", null) : update.eq("updated_at", previous);
    const { data: saved, error: saveError } = await compare.select("id").maybeSingle();
    if (saveError) throw saveError;
    if (saved) return next;
  }
  throw new SettingsConflict("Settings changed while saving");
}
