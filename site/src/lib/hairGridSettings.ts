export const HAIR_GRID_SIZES = ["2x3", "3x3", "3x4", "4x5"] as const;
export type HairGridSize = (typeof HAIR_GRID_SIZES)[number];
export type HairGridSettings = { sizes: HairGridSize[]; defaultSize: HairGridSize };

const defaultSettings = (): HairGridSettings => ({ sizes: ["4x5"], defaultSize: "4x5" });
export function isHairGridSize(value: unknown): value is HairGridSize {
  return HAIR_GRID_SIZES.some(size => size === value);
}

/** Raw site_settings.data.hair_grid value. Only an absent key gets the current studio
 * default. An explicit setting from any earlier release is preserved. An explicitly corrupt/empty policy must NOT authorize a call. */
export function parseHairGridSettings(raw: unknown): HairGridSettings | null {
  if (raw === undefined) return defaultSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { sizes, defaultSize } = raw as Record<string, unknown>;
  if (!Array.isArray(sizes) || sizes.length < 1 || sizes.length > HAIR_GRID_SIZES.length
    || !sizes.every(isHairGridSize) || new Set(sizes).size !== sizes.length) return null;
  const selected = HAIR_GRID_SIZES.filter(size => sizes.includes(size));
  if (!isHairGridSize(defaultSize) || !selected.includes(defaultSize)) return null;
  return { sizes: selected, defaultSize };
}

/** For presentation/editing, NOT for authorizing generation. */
export function normalizeHairGridSettings(raw: unknown): HairGridSettings {
  return parseHairGridSettings(raw) ?? defaultSettings();
}

export function toggleHairGridSize(current: HairGridSettings, size: HairGridSize): HairGridSettings {
  const has = current.sizes.includes(size);
  if (has && current.sizes.length === 1) return current;
  const sizes = HAIR_GRID_SIZES.filter(s => s === size ? !has : current.sizes.includes(s));
  return { sizes, defaultSize: sizes.includes(current.defaultSize) ? current.defaultSize : sizes[0] };
}

export function sameHairGridSettings(a: HairGridSettings, b: HairGridSettings): boolean {
  return a.defaultSize === b.defaultSize && a.sizes.length === b.sizes.length && a.sizes.every(s => b.sizes.includes(s));
}

export class HairGridSettingsConflict extends Error {}
/** Compare the observed grid field on every CAS retry. An unrelated tab's edits
 * survive; a concurrent edit to this field requires a refresh, never a silent overwrite. */
export function mergeHairGridSettings(latest: Record<string, unknown>, observed: unknown, draft: HairGridSettings) {
  const before = parseHairGridSettings(observed), now = parseHairGridSettings(latest.hair_grid);
  const desired = parseHairGridSettings(draft);
  if (!desired) throw new Error("Invalid grid settings");
  if (now && sameHairGridSettings(now, desired)) return { ...latest, hair_grid: desired };
  if (before && now ? !sameHairGridSettings(before, now) : JSON.stringify(observed) !== JSON.stringify(latest.hair_grid))
    throw new HairGridSettingsConflict("The grid settings changed");
  return { ...latest, hair_grid: desired };
}
