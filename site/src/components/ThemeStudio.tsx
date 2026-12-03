"use client";
// Admin > Themes. Choose which light and dark theme visitors get, edit any theme's colours
// and moving stone, or build new ones. Saved into site_settings.data.themes; the public site
// only ever reads the result as a small stylesheet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { MARBLE, MARBLE_RANGE, MAX_CUSTOM, PATTERNS, VAR_KEYS, cleanMarble, contrast, hexToRgb, rgbToHex, themeSetup, themes as builtIn, type Marble, type Pattern, type Theme, type ThemeSettings, type ThemeVars, type VarKey } from "@/lib/themes";
import { CHECKS, HARMONIES, buildPalette, fixContrast, randomSeed, seedFromImage, type Harmony } from "@/lib/palette";
import { MARBLE_FRAG, marbleLook, marbleVars, type MarbleLook } from "./immersive/marble";
import type { SalonSettings } from "@/lib/types";

const rgb = (v: string) => `rgb(${v.split(" ").join(",")})`;
const LABEL: Record<VarKey, string> = { bg: "Page background", surface: "Cards", ink: "Text", muted: "Quiet text", line: "Lines and borders", accent: "Buttons and links", "accent-ink": "Text on buttons", soft: "Soft panels", gold: "Ornaments and small labels" };
const PATTERN_NAME: Record<Pattern, string> = { marble: "Marble veins", silk: "Silk folds", agate: "Agate bands", mist: "Mist, no lines" };
const isBuiltIn = (id: string) => builtIn.some((b) => b.id === id);
const newId = () => "c-" + Math.random().toString(36).slice(2, 8);

export function ThemesAdmin() {
  const c = sb()!;
  const [cfg, setCfg] = useState<ThemeSettings | null>(null);
  const [fallback, setFallback] = useState<string | undefined>();
  const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const [draft, setDraft] = useState<Theme | null>(null);

  const load = useCallback(() => {
    setErr("");
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data, error }) => {
      if (error || !data) { setErr("Couldn't load the themes."); return; }
      const d = (data.data ?? {}) as Partial<SalonSettings>;
      setCfg(d.themes ?? {}); setFallback(d.default_theme);
    });
  }, [c]);
  useEffect(() => { load(); }, [load]);

  const su = useMemo(() => themeSetup(cfg, fallback), [cfg, fallback]);

  // Writes onto the latest stored copy so other settings saved meanwhile are kept.
  async function save(next: ThemeSettings, done = "Saved. Visitors see it on their next page.") {
    setNote(""); setErr("");
    const prev = cfg; setCfg(next);
    const { data: cur, error } = await c.from("site_settings").select("data").eq("id", 1).single();
    const { error: e2 } = error || !cur ? { error: error ?? new Error("x") } : await c.from("site_settings").update({ data: { ...(cur.data as object), themes: next } }).eq("id", 1);
    if (e2) { setCfg(prev); setErr("Couldn't save. Please try again."); return false; }
    setNote(done); return true;
  }

  if (!cfg) return err ? <div><p className="text-muted">{err}</p><button onClick={load} className="btn-ghost mt-3">Try again</button></div> : <p className="text-muted">Loading…</p>;

  const custom = cfg.custom ?? [];
  const ownCount = custom.filter((x) => !isBuiltIn(x.id)).length;
  const lights = su.all.filter((x) => !x.dark), darks = su.all.filter((x) => x.dark);
  const noDark = cfg.dark === "";

  async function saveTheme(th: Theme) {
    const rest = custom.filter((x) => x.id !== th.id);
    if (await save({ ...cfg, custom: [...rest, th] }, `"${th.name}" saved.`)) setDraft(null);
  }
  const remove = (id: string) => save({ ...cfg, custom: custom.filter((x) => x.id !== id) }, isBuiltIn(id) ? "Back to the original." : "Theme deleted.");
  const start = (th: Theme, copy: boolean) => {
    setNote("");
    setDraft({ ...th, vars: { ...th.vars }, marble: { ...MARBLE, ...th.marble }, ...(copy ? { id: newId(), name: th.name + " copy" } : {}) });
    setTimeout(() => document.getElementById("theme-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <div className="grid gap-8">
      <section className="card grid gap-5 p-6">
        <div>
          <h2 className="font-display text-xl">What visitors see</h2>
          <p className="mt-1 text-sm text-muted">Each visitor gets the light or the dark theme to match their phone or computer, and can flip between the two with the sun and moon button at the top of the site.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Light theme
            <select className="input" value={su.light.id} onChange={(e) => save({ ...cfg, light: e.target.value })}>{lights.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Dark theme
            <select className="input" value={noDark ? "" : su.dark.id} onChange={(e) => save({ ...cfg, dark: e.target.value })}>
              {darks.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              <option value="">No dark theme (always light)</option>
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Swatch t={su.light} tag="Light" />
          {!noDark && su.dark.id !== su.light.id && <Swatch t={su.dark} tag="Dark" />}
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-line p-4 text-sm">
          <input type="checkbox" className="mt-1" checked={!!cfg.allow_all} onChange={(e) => save({ ...cfg, allow_all: e.target.checked })} />
          <span><span className="font-medium">Let visitors choose from every theme</span><br /><span className="text-muted">Adds the "Choose your colours" section to the home page and the colour wheel in the corner. When off, visitors only get your light and dark theme.</span></span>
        </label>
      </section>

      <section className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">All themes</h2>
            <p className="mt-1 text-sm text-muted">Edit any of them, or make your own from a single colour.</p>
          </div>
          <button className="btn-primary !py-2.5" disabled={ownCount >= MAX_CUSTOM} onClick={() => start({ ...su.light, mood: "" , name: "My theme" }, true)}>+ New theme</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {su.all.map((x) => {
            const edited = isBuiltIn(x.id) && custom.some((k) => k.id === x.id);
            const role = x.id === su.light.id ? "Light theme" : !noDark && x.id === su.dark.id ? "Dark theme" : "";
            return (
              <div key={x.id} className="overflow-hidden rounded-2xl border border-line" style={{ background: rgb(x.vars.bg) }}>
                <div className="flex h-12">
                  <span className="flex-[3]" style={{ background: rgb(x.vars.accent) }} /><span className="flex-[2]" style={{ background: rgb(x.vars.soft) }} />
                  <span className="flex-1" style={{ background: rgb(x.vars.gold) }} /><span className="flex-1" style={{ background: rgb(x.vars.ink) }} />
                </div>
                <div className="px-3 py-2.5" style={{ color: rgb(x.vars.ink) }}>
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span>{x.name}</span>
                    {role && <span className="rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider" style={{ background: rgb(x.vars.accent), color: rgb(x.vars["accent-ink"]) }}>{role}</span>}
                  </div>
                  <div className="text-[11px]" style={{ color: rgb(x.vars.muted) }}>{x.dark ? "Dark" : "Light"}{edited ? ", edited by you" : !isBuiltIn(x.id) ? ", made by you" : ""}</div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium underline underline-offset-4">
                    <button onClick={() => start(x, false)}>Edit</button>
                    <button disabled={ownCount >= MAX_CUSTOM} onClick={() => start(x, true)}>Copy</button>
                    {edited && <button onClick={() => remove(x.id)}>Restore original</button>}
                    {!isBuiltIn(x.id) && <button onClick={() => { if (window.confirm(`Delete "${x.name}"?`)) remove(x.id); }}>Delete</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {note && <p className="text-sm text-accent" role="status">{note}</p>}
        {err && <p className="text-sm text-accent" role="alert">{err}</p>}
      </section>

      {draft && <Editor key={draft.id} draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={saveTheme} />}
    </div>
  );
}

function Swatch({ t, tag }: { t: Theme; tag: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line p-3" style={{ background: rgb(t.vars.bg), color: rgb(t.vars.ink) }}>
      <span className="h-9 w-9 shrink-0 rounded-full" style={{ background: rgb(t.vars.accent) }} />
      <span className="text-sm"><span className="font-medium">{t.name}</span><br /><span className="text-xs" style={{ color: rgb(t.vars.muted) }}>{tag}</span></span>
    </div>
  );
}

function Editor({ draft, onChange, onCancel, onSave }: { draft: Theme; onChange: (t: Theme) => void; onCancel: () => void; onSave: (t: Theme) => void }) {
  const m: Marble = cleanMarble(draft.marble);
  const [seed, setSeed] = useState(draft.vars.accent);
  const [dark, setDark] = useState(!!draft.dark);
  const [harmony, setHarmony] = useState<Harmony>("analogous");
  const setVars = (vars: ThemeVars) => onChange({ ...draft, vars });
  const setM = (p: Partial<Marble>) => onChange({ ...draft, marble: { ...m, ...p } });
  const build = (s = seed, d = dark, h = harmony) => { setSeed(s); setDark(d); setHarmony(h); setVars(buildPalette(s, d, h)); };
  const checks = CHECKS.map((k) => ({ ...k, ratio: contrast(draft.vars[k.fg], draft.vars[k.bg]) }));
  const weak = checks.filter((k) => k.ratio < k.min);
  const slider = (key: "speed" | "scale" | "veins" | "flow", label: string, hint: string) => (
    <label className="grid gap-1 text-sm font-medium">
      <span className="flex justify-between"><span>{label}</span><span className="font-normal text-muted">{key === "speed" && m.speed === 0 ? "Still" : m[key].toFixed(2) + "×"}</span></span>
      <input type="range" min={MARBLE_RANGE[key][0]} max={MARBLE_RANGE[key][1]} step={0.05} value={m[key]} onChange={(e) => setM({ [key]: Number(e.target.value) })} className="w-full accent-[rgb(var(--accent))]" />
      <span className="text-xs font-normal text-muted">{hint}</span>
    </label>
  );
  return (
    <section id="theme-editor" className="card grid scroll-mt-24 gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Theme editor</h2>
        <div className="flex gap-2">
          <button className="btn-ghost !py-2.5" onClick={onCancel}>Cancel</button>
          <button className="btn-primary !py-2.5" onClick={() => onSave(draft)}>Save theme</button>
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">Name<input className="input" maxLength={40} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Short description<input className="input" maxLength={80} value={draft.mood} onChange={(e) => onChange({ ...draft, mood: e.target.value })} /></label>
          </div>

          <div className="grid gap-3 rounded-xl bg-soft p-4">
            <div className="text-sm font-medium">Start from one colour</div>
            <div className="flex flex-wrap items-center gap-3">
              <input type="color" aria-label="Main colour" value={rgbToHex(seed)} onChange={(e) => build(hexToRgb(e.target.value))} className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-surface p-1" />
              <div className="flex overflow-hidden rounded-full border border-line text-sm">
                {[false, true].map((d) => <button key={String(d)} onClick={() => build(seed, d)} className={`px-4 py-2 ${dark === d ? "bg-accent text-accent-ink" : "bg-surface"}`}>{d ? "Dark" : "Light"}</button>)}
              </div>
              <select aria-label="Second colour" className="input !w-auto !py-2 text-sm" value={harmony} onChange={(e) => build(seed, dark, e.target.value as Harmony)}>{HARMONIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost !px-4 !py-2" onClick={() => build(randomSeed(), dark, HARMONIES[Math.floor(Math.random() * HARMONIES.length)][0])}>Surprise me</button>
              <label className="btn-ghost !px-4 !py-2 cursor-pointer">From a photo
                <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const s = await seedFromImage(f); if (s) build(s); }} />
              </label>
            </div>
            <p className="text-xs text-muted">Pick a colour and the rest of the palette is worked out to match and stay readable. Then fine-tune any colour below.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {VAR_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-3 text-sm">
                <input type="color" value={rgbToHex(draft.vars[k])} onChange={(e) => setVars({ ...draft.vars, [k]: hexToRgb(e.target.value) })} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface p-1" />
                <span>{LABEL[k]}</span>
              </label>
            ))}
          </div>

          <div className="grid gap-2 rounded-xl border border-line p-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{weak.length ? "Some text is hard to read" : "Everything is easy to read"}</span>
              {weak.length > 0 && <button className="btn-ghost !px-4 !py-1.5" onClick={() => setVars(fixContrast(draft.vars))}>Fix for me</button>}
            </div>
            {checks.map((k) => (
              <div key={k.label} className="flex justify-between gap-3 text-xs">
                <span className="text-muted">{k.label}</span>
                <span className={k.ratio < k.min ? "font-semibold text-accent" : "text-muted"}>{k.ratio < k.min ? "Too faint" : "Good"} ({k.ratio.toFixed(1)})</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid content-start gap-6">
          <Preview vars={draft.vars} marble={m} name={draft.name} />
          <div className="grid gap-4">
            <div className="text-sm font-medium">Moving stone background</div>
            <div className="flex flex-wrap gap-2">
              {PATTERNS.map((p) => <button key={p} onClick={() => setM({ pattern: p })} className={`rounded-full border px-4 py-2 text-sm ${m.pattern === p ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{PATTERN_NAME[p]}</button>)}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {slider("speed", "Speed", "Slide to zero to hold it still.")}
              {slider("scale", "Size", "Bigger means larger, calmer shapes.")}
              {slider("veins", "Line strength", "How bold the veins or folds are.")}
              {slider("flow", "Swirl", "How much the pattern twists.")}
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={!!m.vein} onChange={(e) => setM({ vein: e.target.checked ? draft.vars.accent : undefined })} />
              <span>Give the lines their own colour</span>
              {m.vein && <input type="color" aria-label="Line colour" value={rgbToHex(m.vein)} onChange={(e) => setM({ vein: hexToRgb(e.target.value) })} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" />}
            </label>
            <button className="justify-self-start text-xs font-medium text-muted underline underline-offset-4" onClick={() => onChange({ ...draft, marble: { ...MARBLE } })}>Reset the stone to the original</button>
          </div>
        </div>
      </div>
    </section>
  );
}

// A small stand-in for the site, wearing the theme being edited, over the live stone.
function Preview({ vars, marble, name }: { vars: ThemeVars; marble: Marble; name: string }) {
  const style = Object.fromEntries(VAR_KEYS.map((k) => [`--${k}`, vars[k]])) as React.CSSProperties;
  return (
    <div style={style} className="relative isolate overflow-hidden rounded-2xl border border-line bg-bg text-ink">
      <StoneCanvas vars={vars} marble={marble} />
      <div className="relative grid gap-4 p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div className="flex flex-col items-center leading-none text-accent"><span className="font-script text-3xl leading-[.8]">Emily</span><span className="mt-1 text-[8px] font-medium uppercase tracking-[.42em]">Nail Bar</span></div>
          <span className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-accent-ink">Book now</span>
        </div>
        <div className="pt-2">
          <span className="font-script text-2xl leading-none text-gold">Preview</span>
          <div className="title mt-1 text-lg">{name || "My theme"}</div>
          <div className="rule mt-3 w-16" />
          <p className="mt-3 max-w-xs text-sm text-muted">This is how headings, quiet text, buttons and cards look on the site.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="eyebrow">Manicure</div>
            <div className="mt-2 flex items-baseline justify-between text-sm"><span>Semi-permanent</span><span className="font-medium text-accent">20 €</span></div>
            <div className="mt-1 text-xs text-muted">45 minutes</div>
          </div>
          <div className="rounded-xl bg-soft p-4">
            <div className="text-sm">Soft panel</div>
            <div className="mt-1 text-xs text-muted">Notes and offers sit here.</div>
            <span className="chip mt-3 bg-surface">Chip</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StoneCanvas({ vars, marble }: { vars: ThemeVars; marble: Marble }) {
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
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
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
  }, [pattern]);
  // A fresh canvas per pattern: a lost WebGL context can't be reused.
  return <canvas key={pattern} ref={ref} aria-hidden className="absolute inset-0 -z-10 h-full w-full" />;
}
