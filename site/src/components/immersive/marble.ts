// The stone shader and its colours, kept free of three.js so the admin's theme editor can
// preview it with a few lines of plain WebGL while the public site runs it inside the 3D scene.
import { MARBLE, PATTERNS, type Marble } from "@/lib/themes";

const NOISE2 = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < OCT; i++){ s += a * vnoise(p); p = m * p + 7.3; a *= .5; }
  return s;
}`;

// Needs the defines OCT (noise detail), NB (shadow blobs), PATTERN (0 marble, 1 silk, 2 agate, 3 mist)
// and optionally RICH. uTime is already multiplied by the theme's speed.
export const MARBLE_FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes; uniform float uTime, uScroll, uDark, uVel; uniform vec2 uPointer;
uniform vec3 uBase, uSoft, uVein, uVein2;
uniform float uZoom, uVeinAmt, uFlow;
uniform vec3 uBlob[NB]; uniform float uUnit;
${NOISE2}
// One family of veins: thin dark lines that follow a warped field and break up along their length.
float veins(vec2 p, float f, float freq, float sharp){
  float v = abs(sin((p.x * .55 + p.y * 1.25 + f * 3.4) * freq));
  return pow(1. - v, sharp);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uUnit;
  vec2 pt = uPointer * uRes / uUnit;
  vec2 d = uv - pt; float near = exp(-dot(d, d) * 9.);
  vec2 p = uv * 1.35; p.y -= uScroll; p += d * near * .06; p *= uZoom;
  float t = uTime * .018;
  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t));
#ifdef RICH
  vec2 r = vec2(fbm(p + 2.6 * uFlow * q + vec2(1.7, 9.2) + t * .6), fbm(p + 2.6 * uFlow * q + vec2(8.3, 2.8)));
  float f = fbm(p + 2.2 * uFlow * r);
#else
  vec2 r = q.yx; float f = fbm(p + 2.4 * uFlow * q);
#endif
  // Cloudy stone body
  vec3 col = mix(uBase, uSoft, smoothstep(.28, .82, f) * .85);
  col = mix(col, uBase * 1.03, smoothstep(.55, .95, r.x) * .5);
#if PATTERN == 0
  // Marble veins: a few bold ones, a web of fine ones, each fading in and out
  float mask1 = smoothstep(.42, .7, fbm(p * .7 + 11.));
  float mask2 = smoothstep(.35, .75, r.y);
  #ifdef RICH
  float v1 = veins(p, f, 2.3, 26.) * mask1;
  #else
  float v1 = veins(p, f, 2.3, 18.) * mask1 * 1.3;
  #endif
  float v2 = veins(p.yx * vec2(1., -1.) + 3.1, q.x, 5.1, 40.) * mask2 * .55;
  float halo = veins(p, f, 2.3, 5.) * mask1 * .22;
  col = mix(col, uVein2, clamp(halo * uVeinAmt, 0., 1.) * .5);
  col = mix(col, uVein, clamp((v1 * .62 + v2 * .4) * uVeinAmt, 0., 1.));
#elif PATTERN == 1
  // Silk: broad soft folds with a light sheen along each crest
  float fold = sin((p.x * .6 + p.y * 1.15 + f * 5.2) * 2.1);
  col = mix(col, uSoft, .3);
  col = mix(col, uVein2, clamp((1. - smoothstep(-.95, .15, fold)) * .42 * uVeinAmt, 0., 1.));
  col = mix(col, uVein, clamp(pow(.5 - .5 * fold, 9.) * .16 * uVeinAmt, 0., 1.));
  col += pow(.5 + .5 * fold, 5.) * .055 * (1. - uDark * .45);
#elif PATTERN == 2
  // Agate: stacked mineral bands with fine lines between them
  float band = f * 8.5 + r.x * 2.2;
  col = mix(col, uSoft, (.5 + .5 * sin(band * 1.7)) * .6);
  col = mix(col, uVein2, clamp(pow(1. - abs(sin(band * 1.5708 + 1.)), 6.) * .3 * uVeinAmt, 0., 1.));
  col = mix(col, uVein, clamp(pow(1. - abs(sin(band * 3.14159)), 16.) * .5 * uVeinAmt, 0., 1.));
#else
  // Mist: only drifting clouds of colour, no lines
  col = mix(col, uVein2, clamp(smoothstep(.4, .9, r.y) * .32 * uVeinAmt, 0., 1.));
  col = mix(col, uSoft, smoothstep(.5, .9, q.x) * .35);
#endif
  // Soft shadows the nail tips and pearls cast on the stone
  float sh = 0.;
  for (int i = 0; i < NB; i++){
    float br = uBlob[i].z; vec2 dd = gl_FragCoord.xy - uBlob[i].xy - vec2(.3, -.42) * br;
    sh += (1. - smoothstep(.35 * br, 1.75 * br, length(dd))) * step(.5, br);
  }
  col *= mix(vec3(1.), vec3(.8, .68, .68) + uDark * .1, min(sh * .62, .7));
  // Soft light following the pointer and a gentle vignette
  col += (1. - uDark * 2.) * near * .035;
  vec2 c = gl_FragCoord.xy / uRes - .5;
  col *= 1. - dot(c, c) * .14;
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) * .012;
  gl_FragColor = vec4(col, 1.);
}`;

type V3 = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const parse = (v: string | undefined, fb: string): V3 => { const p = (v && /\d/.test(v) ? v : fb).trim().split(/[\s,]+/).map((n) => lin((Number(n) || 0) / 255)); return [p[0] || 0, p[1] || 0, p[2] || 0]; };
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const out = (a: V3): V3 => [srgb(a[0]), srgb(a[1]), srgb(a[2])];

export type MarbleLook = { dark: boolean; base: V3; soft: V3; vein: V3; vein2: V3; pattern: number; speed: number; zoom: number; veins: number; flow: number };

// Turns a theme's colours and stone settings into what the shader draws (display sRGB, 0 to 1).
// `get` returns a CSS variable's value, e.g. from getComputedStyle or straight from a theme.
export function marbleLook(get: (name: string) => string | undefined): MarbleLook {
  const bg = parse(get("--bg"), "250 243 238"), soft = parse(get("--soft"), "242 223 212"), accent = parse(get("--accent"), "96 23 29"), rose = parse(get("--gold"), "160 88 76");
  const dark = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] < 0.2;
  const own = get("--mb-vein"); const ownVein = own && /\d/.test(own) ? parse(own, "0 0 0") : null;
  const num = (k: string, d: number, lo: number, hi: number) => { const n = parseFloat(get(k) ?? ""); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    dark,
    base: out(bg),
    soft: out(dark ? soft : mix(soft, rose, 0.1)),
    vein: out(ownVein ?? (dark ? mix(accent, bg, 0.45) : mix(mix(accent, rose, 0.55), bg, 0.28))),
    vein2: out(ownVein ? mix(ownVein, bg, 0.6) : dark ? soft : mix(rose, bg, 0.45)),
    pattern: Math.round(num("--mb-p", 0, 0, PATTERNS.length - 1)),
    speed: num("--mb-s", 1, 0, 3), zoom: 1 / num("--mb-z", 1, 0.4, 2.5), veins: num("--mb-v", 1, 0, 2), flow: num("--mb-f", 1, 0, 2),
  };
}

export const marbleVars = (vars: Record<string, string>, m?: Partial<Marble>) => {
  const x = { ...MARBLE, ...m };
  const map: Record<string, string> = { "--mb-p": String(PATTERNS.indexOf(x.pattern)), "--mb-s": String(x.speed), "--mb-z": String(x.scale), "--mb-v": String(x.veins), "--mb-f": String(x.flow), "--mb-vein": x.vein ?? "none" };
  for (const k in vars) map["--" + k] = vars[k];
  return (name: string) => map[name];
};
