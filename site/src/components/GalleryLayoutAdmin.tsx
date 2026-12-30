"use client";
import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useState } from "react";
import { useA } from "@/lib/i18n-admin";
import { sb } from "@/lib/supabase";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import type { GalleryLayout, GalleryLocation, SalonSettings } from "@/lib/types";

const locations = [
  ["about", "About page gallery"],
  ["staff", "Staff profile galleries"],
] as const;
const layouts = [
  ["wheel", "Photo wheel"],
  ["grid", "Photo grid"],
  ["filmstrip", "Filmstrip"],
] as const;
type Choices = Record<Exclude<GalleryLocation, "home">, GalleryLayout>;

function read(settings: Partial<SalonSettings>): Choices {
  function one(location: GalleryLocation) {
    const value = settings.gallery_layouts?.[location];
    return layouts.find(([layout]) => layout === value)?.[0] ?? (location === "about" ? "filmstrip" : "wheel");
  }
  return { about: one("about"), staff: one("staff") };
}

export function GalleryLayoutAdmin() {
  const a = useA();
  const c = sb()!;
  const [values, setValues] = useState<Choices | null>(null);
  const [baseline, setBaseline] = useState<Choices | null>(null);
  const [status, setStatus] = useState<"loading" | "couldnt-load" | "idle" | "saving" | "saved" | "couldnt-save">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const { data, error } = await c.from("site_settings").select("data").eq("id", 1).single();
      if (error || !data?.data) { setStatus("couldnt-load"); return; }
      const choices = read(data.data as Partial<SalonSettings>);
      setValues(choices);
      setBaseline(choices);
      setStatus("idle");
    } catch { setStatus("couldnt-load"); }
  }, [c]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!values || !baseline || status === "saving") return;
    const edited = locations.filter(([id]) => values[id] !== baseline[id]);
    if (!edited.length) return;
    setStatus("saving");
    try {
      const next = await updateSiteSettings(c, (latest) => {
        const settings = latest as Partial<SalonSettings>;
        const merged = { ...settings.gallery_layouts };
        for (const [id] of edited) merged[id] = values[id];
        return { ...latest, gallery_layouts: merged };
      });
      const choices = read(next as Partial<SalonSettings>);
      setValues(choices);
      setBaseline(choices);
      setStatus("saved");
    } catch { setStatus("couldnt-save"); }
  }

  if (status === "couldnt-load") return <div><p role="alert" className="text-muted">{a("Couldn't load the gallery styles.")}</p><button type="button" onClick={() => void load()} className="btn-ghost mt-3">{a("Try again")}</button></div>;
  if (!values || !baseline || status === "loading") return <LoadingRows label={a("Loading…")} />;

  const dirty = locations.some(([id]) => values[id] !== baseline[id]);
  const saving = status === "saving";
  return (
    <section className="card grid max-w-3xl gap-5 p-5 sm:p-6" aria-labelledby="gallery-styles-title">
      <h2 id="gallery-styles-title" className="font-display text-xl">{a("Gallery styles")}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {locations.map(([id, label]) => (
          <label key={id} className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
            {a(label)}
            <select aria-label={a(label)} className="input min-w-0" value={values[id]} disabled={saving} onChange={(event) => {
              const next = layouts.find(([layout]) => layout === event.target.value);
              if (!next) return;
              setValues((current) => current && ({ ...current, [id]: next[0] }));
              setStatus("idle");
            }}>
              {layouts.map(([layout, name]) => <option key={layout} value={layout}>{a(name)}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="btn-primary min-h-11 justify-self-start">
        {saving ? a("Saving…") : a("Save gallery styles")}
      </button>
      {status === "saved" && <p role="status" className="text-sm text-accent">{a("Gallery styles saved.")}</p>}
      {status === "couldnt-save" && <p role="alert" className="text-sm text-accent">{a("Couldn't save. Please try again.")}</p>}
    </section>
  );
}
