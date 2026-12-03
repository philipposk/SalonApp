"use client";
// Admin > Themes > Effects. What floats and falls over the home page: nails (shape, colours),
// pearls (size, weight), glitter, snow, rain, petals, hearts. The real 3D objects run behind this
// page while the admin changes things, and every change saves itself (site_settings.data.home_fx).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sb } from "@/lib/supabase";
import { FX_KINDS, FX_PALETTES, FX_SHAPES, cleanHomeFx, defaultHomeFx, fxPreviewUrl, type FxKind, type FxShape, type HomeFx } from "@/lib/homeFx";
import { useLang } from "./Lang";
import { useA } from "@/lib/i18n-admin";
import type { SceneHandle } from "./immersive/scene";

type Fx = Required<HomeFx>;
const KIND: Record<FxKind, string> = { nails: "Nails", pearls: "Pearls", glitter: "Glitter", snow: "Snow", rain: "Rain", petals: "Petals", hearts: "Hearts" };
const SHAPE: Record<FxShape, string> = { natural: "Natural", almond: "Almond", square: "Square", coffin: "Ballerina", pointy: "Stiletto" };
const PALETTE: Record<string, string> = { theme: "Theme colours", reds: "Reds", nudes: "Nudes", french: "French", pastels: "Pastels", dark: "Dark" };
const THEME_DOTS = ["rgb(var(--accent))", "rgb(var(--gold))", "#fff", "rgb(var(--soft))", "rgb(var(--gold) / .6)"];
const dot = (c: string) => (c === "french" ? "linear-gradient(#fff 38%, #e6c4ae 38%)" : c);
const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`;

// mode: "closed" is a one-line card, "open" the controls (a bottom sheet on phones, so the page above stays in view), "hidden" keeps only the objects.
export function EffectsAdmin({ mode, onOpen, onClose }: { mode: "closed" | "open" | "hidden"; onOpen: () => void; onClose: () => void }) {
  const c = sb()!; const a = useA();
  const lang = useLang(); const el = lang === "el";
  const [v, setV] = useState<Fx | null>(null);
  const [note, setNote] = useState<"" | "saving" | "saved" | "error">("");
  const canvas = useRef<HTMLCanvasElement>(null), handle = useRef<SceneHandle | null>(null);
  const latest = useRef<Fx | null>(null), timer = useRef<number | undefined>(undefined), dirty = useRef(false);

  useEffect(() => {
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data }) => {
      const fx = cleanHomeFx((data?.data as { home_fx?: HomeFx } | undefined)?.home_fx);
      latest.current = fx; setV(fx);
    });
  }, [c]);

  // Writes onto the latest stored copy so other settings saved meanwhile are kept.
  const save = useCallback(async () => {
    const fx = latest.current; if (!fx || !dirty.current) return;
    dirty.current = false; setNote("saving");
    const { data: cur, error } = await c.from("site_settings").select("data").eq("id", 1).single();
    const { error: e2 } = error || !cur ? { error: error ?? new Error("x") } : await c.from("site_settings").update({ data: { ...(cur.data as object), home_fx: fx } }).eq("id", 1);
    if (e2) dirty.current = true;
    setNote(e2 ? "error" : "saved");
  }, [c]);

  // The real scene, objects only, over the stone that Themes already shows behind this page.
  const ready = !!v;
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    import("./immersive/scene").then(({ createScene }) => {
      if (gone || !canvas.current) return;
      const lite = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820;
      handle.current = createScene({ canvas: canvas.current, lite, force: true, onFail: () => { handle.current = null; }, fx: latest.current ?? undefined, overlay: true, still: true });
    }).catch(() => {});
    return () => { gone = true; handle.current?.dispose(); handle.current = null; };
  }, [ready]);
  // Leaving the tab with a change still waiting: save it now.
  useEffect(() => () => { window.clearTimeout(timer.current); save(); }, [save]);

  if (!v) return null;
  const set = (p: HomeFx) => {
    const next = cleanHomeFx({ ...v, ...p });
    latest.current = next; setV(next); handle.current?.setFx(next);
    document.documentElement.dataset.marble = next.marble_intensity;
    dirty.current = true; setNote("");
    window.clearTimeout(timer.current); timer.current = window.setTimeout(save, 700);
  };
  const own = v.nail_custom.length ? v.nail_custom : (FX_PALETTES[v.nail_colors] ?? []).some((x) => x !== "french") ? FX_PALETTES[v.nail_colors].map((x) => (x === "french" ? "#f2dccf" : x)) : FX_PALETTES.reds;
  const slider = (key: "pearl_size" | "pearl_weight" | "speed", label: string, lo: string, hi: string, min: number, max: number) => (
    <label className="grid gap-1 text-sm font-medium">{label}
      <input type="range" min={min} max={max} step={0.05} value={v[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} className="w-full accent-[rgb(var(--accent))]" />
      <span className="flex justify-between text-xs font-normal text-muted"><span>{lo}</span><span>{hi}</span></span>
    </label>
  );
  const none = FX_KINDS.every((k) => !v[k]);

  // On phones the controls are a bottom sheet on top of everything, so the page above stays in view.
  const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
  const sheet = (
        <section id="effects" className="card grid w-full max-w-xl gap-5 p-5 max-sm:!fixed max-sm:inset-x-2 max-sm:bottom-2 max-sm:z-50 max-sm:max-h-[54vh] max-sm:!overflow-y-auto max-sm:shadow-xl" style={{ background: "rgb(var(--surface) / .97)" }}>
          <div>
            <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl">{a("Effects")}</h2><button className="btn-ghost !px-4 !py-1.5 text-sm" onClick={onClose}>{a("Done")}</button></div>
            <p className="mt-1 text-sm text-muted max-sm:hidden">{a("What falls and floats over the home page. Tap to switch on or off. You see it on this page straight away, and it saves by itself.")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {FX_KINDS.map((k) => <button key={k} aria-pressed={v[k]} onClick={() => set({ [k]: !v[k] })} className={chip(v[k])}>{a(KIND[k])}</button>)}
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{el ? "Μάρμαρο φόντου" : "Marble background"}</legend>
            <div className="flex flex-wrap gap-2">
              {(["normal", "subtle", "off"] as const).map((level, i) => <button key={level} type="button" aria-pressed={v.marble_intensity === level} onClick={() => set({ marble_intensity: level })} className={chip(v.marble_intensity === level)}>
                {(el ? ["Κανονικό", "Διακριτικό", "Χωρίς μάρμαρο"] : ["Normal", "Subtle", "Off"])[i]}
              </button>)}
            </div>
          </fieldset>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={v.hero_nails} onChange={(e) => set({ hero_nails: e.target.checked })} />
            <span><span className="font-medium">{a("Big 3D nails at the top")}</span><br /><span className="text-muted">{a("Two glossy nails floating at the top of the home page. Off leaves just the two nail photos there.")}</span></span>
          </label>

          {v.nails && (
            <div className="grid gap-3">
              <div className="text-sm font-medium">{a("Nail shape")}</div>
              <div className="flex flex-wrap gap-2">
                {FX_SHAPES.map((s) => <button key={s} aria-pressed={v.nail_shape === s} onClick={() => set({ nail_shape: s })} className={chip(v.nail_shape === s)}>{a(SHAPE[s])}</button>)}
              </div>
              <div className="text-sm font-medium">{a("Nail colours")}</div>
              <div className="flex flex-wrap gap-2">
                {Object.keys(FX_PALETTES).map((id) => (
                  <button key={id} aria-pressed={v.nail_colors === id} onClick={() => set({ nail_colors: id })} className={`flex items-center gap-2 rounded-full border bg-surface py-1.5 pl-2 pr-3 text-sm ${v.nail_colors === id ? "border-accent ring-1 ring-accent" : "border-line"}`}>
                    <span className="flex">{(id === "theme" ? THEME_DOTS : FX_PALETTES[id]).map((x, i) => <span key={i} className="-ml-1 h-5 w-5 rounded-full border border-line first:ml-0" style={{ background: dot(x) }} />)}</span>
                    {a(PALETTE[id])}
                  </button>
                ))}
              </div>
            </div>
          )}

          {v.pearls && (
            <div className="grid gap-3 sm:grid-cols-2">
              {slider("pearl_size", a("Pearl size"), a("Small"), a("Large"), 0.5, 2)}
              {slider("pearl_weight", a("Pearl weight"), a("Floats"), a("Heavy, falls"), 0, 1)}
            </div>
          )}

          <details className="rounded-xl border border-line p-4 text-sm">
            <summary className="cursor-pointer font-medium">{a("More options")}</summary>
            <div className="mt-4 grid gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 font-medium">{a("How much")}</span>
                {([[0.5, "A little"], [1, "Normal"], [1.6, "A lot"]] as const).map(([n, l]) => <button key={n} aria-pressed={v.amount === n} onClick={() => set({ amount: n })} className={chip(v.amount === n)}>{a(l)}</button>)}
              </div>
              {slider("speed", a("Falling speed"), a("Slow"), a("Fast"), 0.4, 2)}
              {v.nails && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 font-medium">{a("My own nail colours")}</span>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <input key={i} type="color" aria-label={`${a("Nail colour")} ${i + 1}`} value={own[i % own.length]} className="h-9 w-11 cursor-pointer rounded-lg border border-line bg-surface p-1"
                      onChange={(e) => { const list = [0, 1, 2, 3, 4].map((j) => own[j % own.length]); list[i] = e.target.value; set({ nail_colors: "custom", nail_custom: list }); }} />
                  ))}
                </div>
              )}
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <a href={fxPreviewUrl(v)} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-4">{a("See it on the home page")}</a>
            <button onClick={() => set(defaultHomeFx)} className="text-muted underline underline-offset-4 hover:text-ink">{a("Back to the usual")}</button>
            <span className="font-medium text-accent" role="status">{note === "saved" ? a("Saved. Visitors see it on their next page.") : note === "saving" ? a("Saving…") : note === "error" ? a("Couldn't save. Please try again.") : ""}</span>
          </div>
        </section>
  );

  return (
    <>
      <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
      {mode === "closed" && (
        <section id="effects" className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-display text-xl">{a("Effects")}</h2>
            <p className="mt-1 text-sm text-muted">{a("Falling on the home page now:")} {none ? a("nothing") : FX_KINDS.filter((k) => v[k]).map((k) => a(KIND[k])).join(", ")}</p>
          </div>
          <button className="btn-primary !py-2.5" onClick={onOpen}>{a("Change effects")}</button>
        </section>
      )}
      {mode === "open" && (phone ? createPortal(sheet, document.body) : sheet)}
    </>
  );
}
