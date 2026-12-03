// Home page effects: what floats and falls over the home page (Admin > Themes > Effects).
// Saved in site_settings.data.home_fx. Any mix can be on; all off leaves only the stone.
// Only the 3D scene (its own lazy chunk) and the admin import this file's code.

export const FX_KINDS = ["nails", "pearls", "glitter", "snow", "rain", "petals", "hearts"] as const;
export type FxKind = (typeof FX_KINDS)[number];
// "pointy" is the long stiletto tip (the Halloween look); the rest are everyday shapes.
export const FX_SHAPES = ["natural", "almond", "square", "coffin", "pointy"] as const;
export type FxShape = (typeof FX_SHAPES)[number];

// Five nails per set. "french" paints a French tip. "theme" follows the site theme's own colours.
export const FX_PALETTES: Record<string, string[]> = {
  theme: [],
  reds: ["#7a1420", "#b3202e", "#d8455a", "#8e1b3a", "#e56b78"],
  nudes: ["#e6c4ae", "#d3a089", "french", "#f2dccf", "#c58b76"],
  french: ["french", "french", "french", "french", "french"],
  pastels: ["#f6c3cf", "#c9def3", "#d4e9cc", "#e2d2f0", "#fbe1bd"],
  dark: ["#1b191e", "#4a0f1c", "#2a2947", "#103a31", "#5b5560"],
};

export type MarbleIntensity = "normal" | "subtle" | "off";

export type HomeFx = Partial<Record<FxKind, boolean>> & {
  marble_intensity?: MarbleIntensity;
  hero_nails?: boolean; // two big 3D nails at the top of the home page (not part of what falls)
  nail_shape?: FxShape;
  nail_colors?: string; // a key of FX_PALETTES, or "custom"
  nail_custom?: string[]; // up to 5 hex colours, used when nail_colors is "custom"
  pearl_size?: number; // 0.5 small ... 2.5 large
  pearl_weight?: number; // 0 floats in place ... 1 falls like a heavy ball
  amount?: number; // 0.5 few, 1 normal, 1.6 lots
  speed?: number; // 0.4 slow ... 2 fast
};

export const defaultHomeFx: Required<HomeFx> = {
  marble_intensity: "normal",
  hero_nails: true, nails: true, pearls: false, glitter: true, snow: false, rain: false, petals: false, hearts: false,
  nail_shape: "natural", nail_colors: "theme", nail_custom: [], pearl_size: 1, pearl_weight: 0, amount: 1, speed: 1,
};

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

/** Whatever was saved, made safe to use. */
export function cleanHomeFx(v: unknown): Required<HomeFx> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, d = defaultHomeFx;
  const out = { ...d };
  if (o.marble_intensity === "off" || o.marble_intensity === "subtle") out.marble_intensity = o.marble_intensity;
  for (const k of FX_KINDS) if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  if (typeof o.hero_nails === "boolean") out.hero_nails = o.hero_nails;
  if ((FX_SHAPES as readonly string[]).includes(o.nail_shape as string)) out.nail_shape = o.nail_shape as FxShape;
  out.nail_custom = Array.isArray(o.nail_custom) ? o.nail_custom.filter((x): x is string => typeof x === "string" && HEX.test(x)).slice(0, 5) : [];
  const pal = o.nail_colors;
  if (typeof pal === "string" && (pal in FX_PALETTES || (pal === "custom" && out.nail_custom.length))) out.nail_colors = pal;
  out.pearl_size = num(o.pearl_size, 0.5, 2.5, d.pearl_size);
  out.pearl_weight = num(o.pearl_weight, 0, 1, d.pearl_weight);
  out.amount = num(o.amount, 0.5, 1.6, d.amount);
  out.speed = num(o.speed, 0.4, 2, d.speed);
  return out;
}

/** ?effects=... previews a mix without saving it: a JSON object, or the older list "nails,glitter,pointy". */
export function fxFromQuery(q: string | null): HomeFx | null {
  if (q === null) return null;
  if (q.trim().startsWith("{")) { try { return cleanHomeFx(JSON.parse(q)); } catch { return null; } }
  const on = new Set(q.split(",").map((x) => x.trim()));
  const out: HomeFx = { nail_shape: on.has("pointy") ? "pointy" : "natural", hero_nails: on.has("hero_nails") };
  for (const k of FX_KINDS) out[k] = on.has(k);
  return out;
}
export const fxPreviewUrl = (v: HomeFx) => `/?fx=force&effects=${encodeURIComponent(JSON.stringify(v))}`;
