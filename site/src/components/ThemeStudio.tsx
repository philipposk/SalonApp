"use client";
// Admin > Themes. Choose which light and dark theme visitors get, edit any theme's colours
// and moving stone, or build new ones. Saved into site_settings.data.themes; the public site
// only ever reads the result as a small stylesheet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { MARBLE, MARBLE_RANGE, MAX_CUSTOM, PATTERNS, VAR_KEYS, cleanMarble, contrast, hexToRgb, luminance, rgbToHex, themeOffer, themeSetup, themeSheet, themes as builtIn, type Marble, type Pattern, type Theme, type ThemeSettings, type ThemeVars, type VarKey } from "@/lib/themes";
import { CHECKS, HARMONIES, buildPalette, fixContrast, randomSeed, seedFromImage, type Harmony } from "@/lib/palette";
import { MARBLE_FRAG, marbleLook, marbleVars, type MarbleLook } from "./immersive/marble";
import type { SalonSettings } from "@/lib/types";
import { useTheme } from "./ThemeProvider";
import { useLang } from "./Lang";
import { useA } from "@/lib/i18n-admin";
import { EffectsAdmin } from "./EffectsAdmin";

const rgb = (v: string) => `rgb(${v.split(" ").join(",")})`;
const LABEL: Record<VarKey, string> = { bg: "Page background", surface: "Cards", ink: "Text", muted: "Quiet text", line: "Lines and borders", accent: "Buttons and links", "accent-ink": "Text on buttons", soft: "Soft panels", gold: "Ornaments and small labels" };
const PATTERN_NAME: Record<Pattern, string> = { marble: "Marble veins", silk: "Silk folds", agate: "Agate bands", mist: "Mist, no lines" };
const isBuiltIn = (id: string) => builtIn.some((b) => b.id === id);
const newId = () => "c-" + Math.random().toString(36).slice(2, 8);

export function ThemesAdmin() {
  const a = useA();
  const el = useLang() === "el";
  const c = sb()!;
  const [cfg, setCfg] = useState<ThemeSettings | null>(null);
  const [fallback, setFallback] = useState<string | undefined>();
  const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const [draft, setDraft] = useState<Theme | null>(null);
  const [fxOpen, setFxOpen] = useState(false);
  const { setOffer, setChoice, active } = useTheme();

  const load = useCallback(() => {
    setErr("");
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data, error }) => {
      if (error || !data) { setErr(a("Couldn't load the themes.")); return; }
      const d = (data.data ?? {}) as Partial<SalonSettings>;
      setCfg(d.themes ?? {}); setFallback(d.default_theme);
    });
  }, [c]);
  useEffect(() => { load(); }, [load]);

  const su = useMemo(() => themeSetup(cfg, fallback), [cfg, fallback]);

  // Writes onto the latest stored copy so other settings saved meanwhile are kept.
  // `show` also switches this admin's own view to the light or dark side they just changed.
  async function save(next: ThemeSettings, done = a("Saved. Visitors see it on their next page."), show?: "light" | "dark") {
    setNote(""); setErr("");
    const prev = cfg; setCfg(next);
    const { data: cur, error } = await c.from("site_settings").select("data").eq("id", 1).single();
    const { error: e2 } = error || !cur ? { error: error ?? new Error("x") } : await c.from("site_settings").update({ data: { ...(cur.data as object), themes: next } }).eq("id", 1);
    if (e2) { setCfg(prev); setErr(a("Couldn't save. Please try again.")); return false; }
    // Apply it here and now: swap the page's theme stylesheet instead of reloading.
    const su2 = themeSetup(next, fallback), sheet = document.getElementById("theme-sheet");
    if (sheet) sheet.textContent = themeSheet(su2);
    setOffer(themeOffer(su2));
    if (show) setChoice(`mode:${show}`);
    setNote(done); return true;
  }

  if (!cfg) return err ? <div><p className="text-muted">{err}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div> : <p className="text-muted">{a("Loading…")}</p>;

  const custom = cfg.custom ?? [];
  const ownCount = custom.filter((x) => !isBuiltIn(x.id)).length;
  const noDark = cfg.dark === "";

  // Saving a theme also puts it in use, so the admin sees the result everywhere at once.
  async function saveTheme(th: Theme) {
    const rest = custom.filter((x) => x.id !== th.id), side = luminance(th.vars.bg) < 0.2 ? "dark" : "light";
    if (await save({ ...cfg, custom: [...rest, th], [side]: th.id, ...(side === "dark" ? { dark_default_version: 2 as const } : {}) }, a(side === "dark" ? "\"{0}\" saved and in use as your dark theme." : "\"{0}\" saved and in use as your light theme.", th.name), side)) setDraft(null);
  }
  const remove = (id: string) => save({ ...cfg, custom: custom.filter((x) => x.id !== id) }, isBuiltIn(id) ? a("Back to the original.") : a("Theme deleted."));
  const start = (th: Theme, copy: boolean) => {
    setNote("");
    setDraft({ ...th, vars: { ...th.vars }, marble: { ...MARBLE, ...th.marble }, ...(copy ? { id: newId() } : {}) });
  };

  // The stone behind this page: the theme being edited, else the one this admin is looking at.
  const shown = draft ?? su.all.find((x) => x.id === active.id) ?? su.light;

  return (
    <div className="grid gap-6">
      <div className="salon-stone-preview pointer-events-none fixed inset-0 -z-10" aria-hidden><StoneCanvas vars={shown.vars} marble={cleanMarble(shown.marble)} maxDpr={1.25} /></div>
      <EffectsAdmin mode={draft ? "hidden" : fxOpen ? "open" : "closed"} onOpen={() => { setNote(""); setFxOpen(true); }} onClose={() => setFxOpen(false)} />
      {fxOpen && !draft ? null : draft ? <><Editor key={draft.id} draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={saveTheme} />{err && <p className="text-center text-sm font-medium text-accent" role="alert">{err}</p>}</> : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl">{a("Themes")}</h2>
              <p className="mt-1 max-w-xl text-sm text-muted">{a("Tap a theme to use it. This whole page changes straight away, so what you see here is what visitors get. Light themes are for devices set to light, dark themes for devices set to dark.")}</p>
            </div>
            <button className="btn-primary !py-2.5" disabled={ownCount >= MAX_CUSTOM} onClick={() => start({ ...su.light, mood: "", name: a("My theme") }, true)}>{a("+ Make my own")}</button>
          </div>
          {note && <p className="text-sm font-medium text-accent" role="status">{note}</p>}
          {err && <p className="text-sm font-medium text-accent" role="alert">{err}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {su.all.map((x) => {
              const edited = isBuiltIn(x.id) && custom.some((k) => k.id === x.id);
              const on = x.id === su.light.id || (!noDark && x.id === su.dark.id);
              const side = x.dark ? "dark" : "light";
              return (
                <div key={x.id} className={`overflow-hidden rounded-2xl border-2 ${on ? "border-accent" : "border-line"}`} style={{ background: rgb(x.vars.bg), color: rgb(x.vars.ink) }}>
                  <button className="block w-full text-left" aria-pressed={on} onClick={() => save({ ...cfg, [side]: x.id, ...(side === "dark" ? { dark_default_version: 2 as const } : {}) }, a(side === "dark" ? "\"{0}\" is now your dark theme." : "\"{0}\" is now your light theme.", x.name), side)}>
                    <div className="flex h-14">
                      <span className="flex-[3]" style={{ background: rgb(x.vars.accent) }} /><span className="flex-[2]" style={{ background: rgb(x.vars.soft) }} />
                      <span className="flex-1" style={{ background: rgb(x.vars.gold) }} /><span className="flex-1" style={{ background: rgb(x.vars.ink) }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
                      <span className="text-sm font-semibold">{x.name}</span>
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider" style={on ? { background: rgb(x.vars.accent), color: rgb(x.vars["accent-ink"]) } : { color: rgb(x.vars.muted) }}>{on ? `${a("In use")}, ${a(side === "dark" ? "dark" : "light theme")}` : a(side === "dark" ? "dark" : "light theme")}</span>
                    </div>
                  </button>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-2.5 pt-1.5 text-xs font-medium underline underline-offset-4" style={{ color: rgb(x.vars.muted) }}>
                    <button onClick={() => start(x, false)}>{a("Change colours")}</button>
                    {edited && <button onClick={() => remove(x.id)}>{a("Undo my changes")}</button>}
                    {!isBuiltIn(x.id) && <button onClick={() => { if (window.confirm(a("Delete \"{0}\"?", x.name))) remove(x.id); }}>{a("Delete")}</button>}
                  </div>
                </div>
              );
            })}
          </div>
          <details className="card p-4 text-sm">
            <summary className="cursor-pointer font-medium">{a("More options")}</summary>
            <div className="mt-4 grid gap-3">
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={noDark} onChange={(e) => save({ ...cfg, dark: e.target.checked ? "" : undefined }, undefined, e.target.checked ? "light" : undefined)} />
                <span><span className="font-medium">{a("No dark theme")}</span><br /><span className="text-muted">{a("Everyone gets the light theme, whatever their device is set to.")}</span></span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={!!cfg.allow_all} onChange={(e) => save({ ...cfg, allow_all: e.target.checked })} />
                <span><span className="font-medium">{el ? "Να μπορούν οι επισκέπτες να διαλέγουν θέμα" : "Let visitors choose any theme"}</span><br /><span className="text-muted">{el ? "Το κουμπί ανοίγει όλα τα θέματα. Αλλιώς εναλλάσσει μόνο το ανοιχτό και το σκούρο θέμα σας." : "The header button opens the full palette. Otherwise it only switches between your light and dark themes."}</span></span>
              </label>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

// Editing happens on the real page: while this is open the whole site around it (header, buttons,
// cards, the moving stone) wears the draft, so there is nothing abstract to imagine.
function Editor({ draft, onChange, onCancel, onSave }: { draft: Theme; onChange: (t: Theme) => void; onCancel: () => void; onSave: (t: Theme) => void }) {
  const a = useA();
  const m: Marble = cleanMarble(draft.marble);
  const [seed, setSeed] = useState(draft.vars.accent);
  const dark = luminance(draft.vars.bg) < 0.2;
  const [harmony, setHarmony] = useState<Harmony>("analogous");
  const setVars = (vars: ThemeVars) => onChange({ ...draft, vars });
  const setM = (p: Partial<Marble>) => onChange({ ...draft, marble: { ...m, ...p } });
  // A fresh palette also drops any line colour of its own, so the stone follows the new colours.
  const build = (s = seed, d = dark, h = harmony) => { setSeed(s); setHarmony(h); onChange({ ...draft, vars: buildPalette(s, d, h), marble: { ...m, vein: undefined } }); };
  const weak = CHECKS.filter((k) => contrast(draft.vars[k.fg], draft.vars[k.bg]) < k.min);

  useEffect(() => {
    const st = document.documentElement.style;
    for (const k of VAR_KEYS) st.setProperty(`--${k}`, draft.vars[k]);
    st.setProperty("color-scheme", dark ? "dark" : "light");
    return () => { for (const k of VAR_KEYS) st.removeProperty(`--${k}`); st.removeProperty("color-scheme"); };
  }, [draft.vars, dark]);

  const slider = (key: "speed" | "scale" | "veins" | "flow", label: string) => (
    <label className="grid gap-1 text-sm font-medium">
      <span className="flex justify-between"><span>{label}</span><span className="font-normal text-muted">{key === "speed" && m.speed === 0 ? a("Still") : m[key].toFixed(1) + "×"}</span></span>
      <input type="range" min={MARBLE_RANGE[key][0]} max={MARBLE_RANGE[key][1]} step={0.05} value={m[key]} onChange={(e) => setM({ [key]: Number(e.target.value) })} className="w-full accent-[rgb(var(--accent))]" />
    </label>
  );
  const swatch = "h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-line bg-surface p-1";
  return (
    <section id="theme-editor" className="card mx-auto grid w-full max-w-2xl scroll-mt-24 gap-6 p-6">
      <div>
        <h2 className="font-display text-xl">{a("Change colours")}</h2>
        <p className="mt-1 text-sm text-muted">{a("The page around this box shows your changes as you make them. Nothing is saved until you press Save and use.")}</p>
      </div>
      <label className="grid gap-1.5 text-sm font-medium">{a("Name")}<input className="input" maxLength={40} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} /></label>

      <div className="grid gap-3">
        <div className="text-sm font-medium">{a("1. Pick one colour, the rest follows")}</div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="color" aria-label={a("Main colour")} value={rgbToHex(seed)} onChange={(e) => build(hexToRgb(e.target.value))} className={swatch} />
          <div className="flex overflow-hidden rounded-full border border-line text-sm">
            {[false, true].map((d) => <button key={String(d)} onClick={() => build(seed, d)} className={`px-4 py-2 ${dark === d ? "bg-accent text-accent-ink" : "bg-surface"}`}>{d ? a("Dark") : a("Light")}</button>)}
          </div>
          <button className="btn-ghost !px-4 !py-2" onClick={() => build(randomSeed(), dark, HARMONIES[Math.floor(Math.random() * HARMONIES.length)][0])}>{a("Surprise me")}</button>
        </div>
      </div>

      <div className="grid gap-3">
        <div className="text-sm font-medium">{a("2. Choose the moving background")}</div>
        <div className="flex flex-wrap gap-2">
          {PATTERNS.map((p) => <button key={p} onClick={() => setM({ pattern: p })} className={`rounded-full border px-4 py-2 text-sm ${m.pattern === p ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{a(PATTERN_NAME[p])}</button>)}
        </div>
        {slider("speed", a("Speed"))}
      </div>

      {weak.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft p-4 text-sm">
          <span>{a("Some text is hard to read with these colours.")}</span>
          <button className="btn-ghost !px-4 !py-1.5" onClick={() => setVars(fixContrast(draft.vars))}>{a("Fix for me")}</button>
        </div>
      )}

      <details className="rounded-xl border border-line p-4 text-sm">
        <summary className="cursor-pointer font-medium">{a("Fine-tune (optional)")}</summary>
        <div className="mt-4 grid gap-5">
          <div className="grid gap-3 sm:grid-cols-2">
            {VAR_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-3">
                <input type="color" value={rgbToHex(draft.vars[k])} onChange={(e) => setVars({ ...draft.vars, [k]: hexToRgb(e.target.value) })} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface p-1" />
                <span>{a(LABEL[k])}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">{a("Second colour")}
              <select className="input !w-auto !py-2 text-sm" value={harmony} onChange={(e) => build(seed, dark, e.target.value as Harmony)}>{HARMONIES.map(([k, l]) => <option key={k} value={k}>{a(l)}</option>)}</select>
            </label>
            <label className="btn-ghost !px-4 !py-2 cursor-pointer">{a("Take the colour from a photo")}
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const c = await seedFromImage(f); if (c) build(c); }} />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">{slider("scale", a("Pattern size"))}{slider("veins", a("Line strength"))}{slider("flow", a("Swirl"))}</div>
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={!!m.vein} onChange={(e) => setM({ vein: e.target.checked ? draft.vars.accent : undefined })} />
            <span>{a("Give the lines their own colour")}</span>
            {m.vein && <input type="color" aria-label={a("Line colour")} value={rgbToHex(m.vein)} onChange={(e) => setM({ vein: hexToRgb(e.target.value) })} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" />}
          </label>
        </div>
      </details>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => onSave(draft)}>{a("Save and use")}</button>
        <button className="btn-ghost" onClick={onCancel}>{a("Cancel")}</button>
      </div>
    </section>
  );
}

function StoneCanvas({ vars, marble, maxDpr = 2 }: { vars: ThemeVars; marble: Marble; maxDpr?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useRef<MarbleLook>(marbleLook(marbleVars(vars, marble)));
  look.current = marbleLook(marbleVars(vars, marble));
  const pattern = look.current.pattern;
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;
    const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }"));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, `#define OCT 5\n#define RICH 1\n#define NB 1\n#define PATTERN ${pattern}\n${MARBLE_FRAG}`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const U = { res: u("uRes"), time: u("uTime"), scroll: u("uScroll"), dark: u("uDark"), ptr: u("uPointer"), unit: u("uUnit"), blob: u("uBlob[0]"), base: u("uBase"), soft: u("uSoft"), vein: u("uVein"), vein2: u("uVein2"), zoom: u("uZoom"), amt: u("uVeinAmt"), flow: u("uFlow") };
    let raf = 0, last = performance.now(), time = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const l = look.current; time += dt * l.speed;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (!w || !h) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(U.res, w, h); gl.uniform1f(U.time, time); gl.uniform1f(U.scroll, 0); gl.uniform1f(U.dark, l.dark ? 1 : 0);
      gl.uniform2f(U.ptr, 0.7, 0.6); gl.uniform1f(U.unit, Math.max(h * 0.62, w * 0.5)); gl.uniform3f(U.blob, 0, 0, 0);
      gl.uniform3fv(U.base, l.base); gl.uniform3fv(U.soft, l.soft); gl.uniform3fv(U.vein, l.vein); gl.uniform3fv(U.vein2, l.vein2);
      gl.uniform1f(U.zoom, l.zoom); gl.uniform1f(U.amt, l.veins); gl.uniform1f(U.flow, l.flow);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
  }, [pattern, maxDpr]);
  // A fresh canvas per pattern: a lost WebGL context can't be reused.
  return <canvas key={pattern} ref={ref} aria-hidden className="absolute inset-0 -z-10 h-full w-full" />;
}
