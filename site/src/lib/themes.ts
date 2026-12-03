// Colour themes. Values are "r g b" for Tailwind. The salon's admin picks which light and
// which dark theme visitors get (Admin > Themes), can edit these and add their own.
// Everything a visitor needs is turned into a small stylesheet on the server, so the public
// site pays nothing for the editor.
export const VAR_KEYS = ["bg", "surface", "ink", "muted", "line", "accent", "accent-ink", "soft", "gold"] as const;
export type VarKey = (typeof VAR_KEYS)[number];
export type ThemeVars = Record<VarKey, string>;

export const PATTERNS = ["marble", "silk", "agate", "mist"] as const;
export type Pattern = (typeof PATTERNS)[number];
// The moving stone behind the pages: which pattern, how fast it drifts, how large it is drawn,
// how strong the veins are, how much it swirls, and an optional vein colour of its own.
export type Marble = { pattern: Pattern; speed: number; scale: number; veins: number; flow: number; vein?: string };
export const MARBLE: Marble = { pattern: "marble", speed: 1, scale: 1, veins: 1, flow: 1 };
export const MARBLE_RANGE = { speed: [0, 3], scale: [0.4, 2.5], veins: [0, 2], flow: [0, 2] } as const;

export type Theme = { id: string; name: string; mood: string; dark?: boolean; vars: ThemeVars; marble?: Partial<Marble>; custom?: boolean };
export type ThemeSettings = { light?: string; dark?: string; allow_all?: boolean; custom?: Theme[]; dark_default_version?: 2 };

const t = (id: string, name: string, mood: string, v: string, dark = false): Theme => {
  const p = v.split("|").map((s) => s.trim());
  return { id, name, mood, dark, vars: Object.fromEntries(VAR_KEYS.map((k, i) => [k, p[i]])) as ThemeVars };
};

// bg | surface | ink | muted | line | accent | accent-ink | soft | gold (ornament and small labels)
// The existing palettes stay unchanged. The new studio-dark palette uses an almost-black ground
// with a wine surface and warm, readable blush text and controls.
export const themes: Theme[] = [
  t("marble", "Blush Marble", "The studio look: blush marble and burgundy", "250 243 238 | 255 252 249 | 58 22 22 | 120 90 82 | 236 217 206 | 96 23 29 | 255 248 244 | 242 223 212 | 160 88 76"),
  t("rose-gold", "Rose Gold", "Warm, soft and classic", "253 248 245 | 255 255 255 | 43 31 33 | 120 99 101 | 236 223 219 | 158 84 97 | 255 255 255 | 248 232 230 | 160 96 84"),
  t("blush", "Pastel Pink", "Sweet and playful", "255 246 249 | 255 255 255 | 58 30 44 | 128 92 110 | 245 220 232 | 190 58 116 | 255 255 255 | 255 226 238 | 172 82 122"),
  t("lavender", "Lavender", "Calm and dreamy", "248 246 255 | 255 255 255 | 37 31 60 | 102 94 130 | 228 222 245 | 118 86 190 | 255 255 255 | 236 230 255 | 128 100 176"),
  t("champagne", "Gold", "Elegant and luxe", "251 248 241 | 255 255 255 | 38 33 24 | 112 102 82 | 233 225 205 | 134 100 32 | 255 255 255 | 245 236 212 | 140 106 44"),
  t("coral", "Coral", "Sunny and fresh", "255 249 246 | 255 255 255 | 51 30 24 | 125 96 86 | 247 224 214 | 192 72 46 | 255 255 255 | 255 230 220 | 176 92 70"),
  t("emerald", "Emerald", "Natural and serene", "245 250 247 | 255 255 255 | 22 40 32 | 84 110 98 | 214 232 222 | 30 120 82 | 255 255 255 | 219 240 228 | 64 118 94"),
  t("sapphire", "Sapphire", "Crisp and modern", "246 248 253 | 255 255 255 | 22 30 54 | 86 98 128 | 220 227 243 | 40 84 190 | 255 255 255 | 224 233 252 | 78 104 170"),
  t("bordeaux", "Burgundy Night", "The studio look after dark: deep wine and blush", "30 13 14 | 44 21 22 | 250 237 230 | 204 172 164 | 78 44 44 | 240 190 182 | 62 17 20 | 64 31 32 | 224 162 150", true),
  t("noir", "Charcoal", "Bold, after-dark", "22 20 22 | 34 31 34 | 244 238 236 | 176 164 164 | 62 55 58 | 226 160 170 | 34 20 24 | 52 42 46 | 208 150 158", true),
  t("midnight", "Navy", "Deep and polished", "14 21 38 | 22 31 52 | 236 240 250 | 160 172 200 | 44 56 86 | 232 196 120 | 28 24 12 | 34 46 74 | 208 178 112", true),
  t("black-burgundy", "Black & Burgundy", "Near-black, oxblood and warm blush", "14 10 13 | 31 17 23 | 249 237 232 | 204 174 172 | 101 60 69 | 241 178 189 | 44 14 26 | 52 21 33 | 218 150 163", true),
];
// The studio stone gets warm rose-brown veins of its own, so it never drifts towards mauve.
themes[0].marble = { vein: "176 116 102" };
export const DEFAULT_LIGHT = "marble", DEFAULT_DARK = "black-burgundy", MAX_CUSTOM = 24;
const LEGACY_DARK = "bordeaux";
const studioDark = themes.find((theme) => theme.id === DEFAULT_DARK);
if (studioDark) studioDark.marble = { pattern: "silk", vein: "101 38 55", veins: 0.35, speed: 0.55, flow: 0.65 };

// ---- Reading what the admin saved. Everything here ends up inside a <style> tag, so each
// value is checked and rebuilt rather than passed through.
const rgbOk = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})$/);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  return n.every((x) => x <= 255) ? n.join(" ") : null;
};
const clamp = (v: unknown, [lo, hi]: readonly [number, number], d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : d; };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>{}\\]/g, "").trim().slice(0, max) : "");
export const luminance = (rgb: string) => {
  const [r, g, b] = rgb.split(" ").map((n) => { const c = Number(n) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export function cleanMarble(m: unknown): Marble {
  const x = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
  const out: Marble = {
    pattern: PATTERNS.includes(x.pattern as Pattern) ? (x.pattern as Pattern) : MARBLE.pattern,
    speed: clamp(x.speed, MARBLE_RANGE.speed, 1), scale: clamp(x.scale, MARBLE_RANGE.scale, 1),
    veins: clamp(x.veins, MARBLE_RANGE.veins, 1), flow: clamp(x.flow, MARBLE_RANGE.flow, 1),
  };
  const vein = rgbOk(x.vein); if (vein) out.vein = vein;
  return out;
}

export function cleanTheme(x: unknown): Theme | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = typeof o.id === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(o.id) ? o.id : null;
  const v = (o.vars && typeof o.vars === "object" ? o.vars : {}) as Record<string, unknown>;
  if (!id) return null;
  const vars = {} as ThemeVars;
  for (const k of VAR_KEYS) {
    const c = rgbOk(v[k]) ?? (k === "gold" ? rgbOk(v.accent) : null);
    if (!c) return null;
    vars[k] = c;
  }
  return { id, name: text(o.name, 40) || "My theme", mood: text(o.mood, 80), dark: luminance(vars.bg) < 0.2, vars, marble: cleanMarble(o.marble), custom: true };
}

export type ThemeSetup = { all: Theme[]; light: Theme; dark: Theme; legacyDark: Theme; allowAll: boolean; offered: Theme[] };

// The full list (built-in themes, the admin's edits of them, and the admin's own), plus
// which two visitors get. `fallbackLight` is the older single "default theme" setting.
export function themeSetup(s?: ThemeSettings | null, fallbackLight?: string): ThemeSetup {
  const custom = (Array.isArray(s?.custom) ? s!.custom : []).map(cleanTheme).filter((x): x is Theme => !!x).slice(0, MAX_CUSTOM + themes.length);
  const byId = new Map(custom.map((c) => [c.id, c]));
  const all = [...themes.map((b) => byId.get(b.id) ?? b), ...custom.filter((c) => !themes.some((b) => b.id === c.id))];
  const find = (id?: string) => all.find((x) => x.id === id);
  const old = find(fallbackLight);
  const light = [find(s?.light), old, find(DEFAULT_LIGHT)].find((x) => x && !x.dark) ?? all.find((x) => !x.dark) ?? themes[0];
  const configured = find(s?.dark);
  const oldDark = [configured, old, find(LEGACY_DARK)].find((x) => x?.dark) ?? light;
  const legacyDark = s?.dark === "" ? light : oldDark;
  // Adopt the new studio default for unset or older factory configuration, without
  // changing a device's explicit old choice or a different admin-selected dark palette.
  const legacyDefault = s?.dark === LEGACY_DARK && s.dark_default_version !== 2 && !byId.has(LEGACY_DARK);
  const oldChoice = !s?.dark && old?.dark && old.id !== LEGACY_DARK ? old : undefined;
  const currentDefault = [legacyDefault ? undefined : configured, oldChoice, find(DEFAULT_DARK), oldDark].find((x) => x?.dark) ?? light;
  const dark = s?.dark === "" ? light : currentDefault;
  const allowAll = !!s?.allow_all;
  return { all, light, dark, legacyDark, allowAll, offered: all };
}

export function themeCss(th: Theme) {
  const m = { ...MARBLE, ...th.marble };
  return VAR_KEYS.map((k) => `--${k}:${th.vars[k]};`).join("") +
    `--mb-p:${PATTERNS.indexOf(m.pattern)};--mb-s:${m.speed};--mb-z:${m.scale};--mb-v:${m.veins};--mb-f:${m.flow};--mb-vein:${m.vein ?? "none"};` +
    `--mb-static:${th.id === DEFAULT_DARK && th.dark && !th.custom ? "url(/marble-burgundy.svg)" : "initial"};` +
    `--mb-repeat:${th.id === DEFAULT_DARK && th.dark && !th.custom ? "no-repeat" : "repeat"};` +
    `--mb-dim:${th.dark && th.id !== DEFAULT_DARK ? 0.48 : 0};` +
    `color-scheme:${th.dark ? "dark" : "light"};`;
}

// One small stylesheet: the light theme, the dark theme for devices set to dark, and a rule
// per theme a visitor may switch to by hand.
export function themeSheet(su: ThemeSetup) {
  return `html:root{${themeCss(su.light)}}` +
    (su.dark.id !== su.light.id ? `@media (prefers-color-scheme:dark){html:root{${themeCss(su.dark)}}}` : "") +
    su.offered.map((x) => `html:root[data-theme="${x.id}"]{${themeCss(x)}}`).join("");
}

// A single preference policy serves both the first paint and the hydrated controls. The
// semantic mode choices follow later admin changes, unlike a particular named palette.
function themeChoices(su: ThemeSetup): Record<string, { choice: string; id: string }> {
  const light = { choice: "mode:light", id: su.light.id };
  const dark = { choice: "mode:dark", id: su.dark.id };
  return {
    ...Object.fromEntries(su.offered.map((x) => [x.id, su.allowAll ? { choice: x.id, id: x.id } : x.dark ? dark : light])),
    "mode:light": light,
    "mode:dark": dark,
    light,
    dark: su.allowAll ? { choice: su.legacyDark.id, id: su.legacyDark.id } : dark,
  };
}

// Runs before first paint: applies an earlier preference within the current admin policy.
export function themeBootScript(su: ThemeSetup) {
  return `(function(){try{var v=localStorage.getItem('emily-theme'),o=${JSON.stringify(themeChoices(su))};if(v&&v!=="auto"&&Object.prototype.hasOwnProperty.call(o,v))document.documentElement.setAttribute('data-theme',o[v].id);}catch(e){}})();`;
}

export const rgbToHex = (v: string) => "#" + v.split(" ").map((n) => Number(n).toString(16).padStart(2, "0")).join("");
export const hexToRgb = (h: string) => { const m = h.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? m.slice(1).map((x) => parseInt(x, 16)).join(" ") : "0 0 0"; };

// The slice of a setup that the visitor-side provider needs (see components/ThemeProvider).
export const themeOffer = (su: ThemeSetup) => ({
  themes: su.offered.map((x) => ({ id: x.id, name: x.name, mood: x.mood, dark: !!x.dark, bg: x.vars.bg, accent: x.vars.accent, soft: x.vars.soft, ink: x.vars.ink, muted: x.vars.muted })),
  lightId: su.light.id, darkId: su.dark.id, allowAll: su.allowAll, choices: themeChoices(su),
});
