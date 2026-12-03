// Colour maths for the admin's theme editor: builds a whole, readable palette from one colour.
// Works in OKLCH so that "same lightness" really looks the same across hues. Admin only.
import { contrast, type ThemeVars } from "./themes";

type LCH = { l: number; c: number; h: number };
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const gam = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export function toLch(rgb: string): LCH {
  const [r, g, b] = rgb.split(" ").map((n) => lin(Number(n) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function raw({ l, c, h }: LCH) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
}
// Back to "r g b", easing the colourfulness down until the screen can show it.
export function fromLch(x: LCH): string {
  let c = x.c, v = raw(x);
  for (let i = 0; i < 24 && v.some((n) => n < -0.0005 || n > 1.0005); i++) { c *= 0.9; v = raw({ ...x, c }); }
  return v.map((n) => Math.round(Math.min(1, Math.max(0, gam(Math.min(1, Math.max(0, n))))) * 255)).join(" ");
}

export const HARMONIES = [["mono", "One colour"], ["analogous", "Neighbours"], ["split", "Soft contrast"], ["complement", "Opposites"], ["triad", "Three-way"]] as const;
export type Harmony = (typeof HARMONIES)[number][0];
const SHIFT: Record<Harmony, number> = { mono: 0, analogous: 32, split: 150, complement: 180, triad: 120 };

// Nudge a colour lighter or darker until it reads against a background.
function readable(c: LCH, bg: string, min: number, dir: 1 | -1) {
  const x = { ...c };
  for (let i = 0; i < 40 && contrast(fromLch(x), bg) < min; i++) x.l = Math.min(0.99, Math.max(0.05, x.l + dir * 0.015));
  return fromLch(x);
}

// A full theme from one seed colour: tinted neutrals around it, the seed as the button colour,
// and a second colour for ornaments chosen by the harmony.
export function buildPalette(seed: string, dark: boolean, harmony: Harmony = "analogous"): ThemeVars {
  const s = toLch(seed), h = s.h, h2 = (h + SHIFT[harmony]) % 360;
  const tint = Math.min(1, s.c / 0.08); // grey seeds give neutral themes
  const n = (l: number, c: number) => fromLch({ l, c: c * tint, h });
  if (dark) {
    const bg = n(0.19, 0.03), surface = n(0.245, 0.035);
    const accent = readable({ l: Math.max(s.l, 0.8), c: Math.min(s.c, 0.11), h }, surface, 7, 1);
    return {
      bg, surface, ink: n(0.95, 0.012), muted: readable({ l: 0.76, c: 0.03 * tint, h }, n(0.3, 0.04), 4.6, 1), line: n(0.34, 0.035),
      accent, "accent-ink": n(0.24, 0.05), soft: n(0.3, 0.04),
      gold: readable({ l: 0.76, c: Math.max(0.05, Math.min(s.c, 0.1)), h: h2 }, surface, 5, 1),
    };
  }
  const bg = n(0.965, 0.012), surface = n(0.993, 0.004), soft = n(0.925, 0.028);
  const accent = readable({ l: Math.min(s.l, 0.56), c: s.c, h }, soft, 4.6, -1);
  const white = "255 255 255", deep = n(0.22, 0.04);
  return {
    bg, surface, ink: n(0.25, 0.045), muted: readable({ l: 0.53, c: 0.035 * tint, h }, soft, 4.6, -1), line: n(0.9, 0.022),
    accent, "accent-ink": contrast(white, accent) >= 4.5 ? white : deep, soft,
    gold: readable({ l: 0.58, c: Math.max(0.05, Math.min(s.c, 0.1)), h: h2 }, bg, 4.6, -1),
  };
}

export const randomSeed = () => fromLch({ l: 0.5 + Math.random() * 0.15, c: 0.07 + Math.random() * 0.11, h: Math.random() * 360 });

// The strongest colour in a photo (say, a set of nails): the most colourful of its common tones.
export async function seedFromImage(file: File): Promise<string | null> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  const cv = document.createElement("canvas"); cv.width = cv.height = 48;
  const ctx = cv.getContext("2d"); if (!ctx) return null;
  ctx.drawImage(bmp, 0, 0, 48, 48);
  const px = ctx.getImageData(0, 0, 48, 48).data;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < px.length; i += 4) {
    const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
    const o = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    o.n++; o.r += px[i]; o.g += px[i + 1]; o.b += px[i + 2]; bins.set(k, o);
  }
  let best: string | null = null, top = -1;
  for (const o of bins.values()) {
    const rgb = [o.r, o.g, o.b].map((v) => Math.round(v / o.n)).join(" ");
    const x = toLch(rgb);
    const score = Math.sqrt(o.n) * (x.c + 0.01) * (x.l > 0.25 && x.l < 0.9 ? 1 : 0.3);
    if (score > top) { top = score; best = rgb; }
  }
  return best;
}

export const CHECKS: { fg: keyof ThemeVars; bg: keyof ThemeVars; label: string; min: number }[] = [
  { fg: "ink", bg: "bg", label: "Text on the page", min: 7 },
  { fg: "muted", bg: "soft", label: "Quiet text on soft panels", min: 4.5 },
  { fg: "accent-ink", bg: "accent", label: "Text on buttons", min: 4.5 },
  { fg: "accent", bg: "soft", label: "Links and prices", min: 4.5 },
  { fg: "gold", bg: "bg", label: "Small labels", min: 4.5 },
];

// Repairs the pairs above by moving only the foreground colour lighter or darker.
export function fixContrast(v: ThemeVars): ThemeVars {
  const o = { ...v }, dir = toLch(v.bg).l < 0.5 ? 1 : -1;
  for (const c of CHECKS) {
    if (contrast(o[c.fg], o[c.bg]) >= c.min) continue;
    if (c.fg === "accent-ink") {
      const a = toLch(o.accent), light = "255 255 255", deep = fromLch({ l: 0.2, c: Math.min(a.c, 0.05), h: a.h });
      o["accent-ink"] = contrast(light, o.accent) >= contrast(deep, o.accent) ? light : deep;
    } else o[c.fg] = readable(toLch(o[c.fg]), o[c.bg], c.min + 0.1, dir);
  }
  return o;
}
