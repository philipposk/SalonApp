"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { homeGalleryDelta, homeGalleryItems, homeGalleryLayout, MAX_ADDED_PHOTOS, readHomeGalleryRow, type HomeGalleryItem, type HomeGalleryKind, type HomeGalleryRow } from "@/lib/homeGallery";
import { homeRotationSpeeds, isHomeRotationSpeed, readHomePresentation, sameHomePresentation, type HomePresentation } from "@/lib/homePresentation";
import type { GalleryLayout } from "@/lib/types";
import { sb } from "@/lib/supabase";
import { SettingsConflict, updateSiteSettings } from "@/lib/updateSiteSettings";
import { useLang } from "./Lang";
import { StaffGalleryFields, useStaffMedia } from "./StaffMediaEditor";

export type HomeGalleryBases = Record<HomeGalleryKind, HomeGalleryItem[]>;
type Props = { uid: string; bases: HomeGalleryBases; legacyNailLayout?: GalleryLayout };
const labels = {
  en: {
    hair: "Homepage hair gallery", nails: "Homepage nail gallery", layout: "Display", hidden: "Hidden",
    filmstrip: "Filmstrip", wheel: "Photo wheel", grid: "Photo grid", photos: "Photos",
    restore: "Restore photos", save: "Publish", saved: "Gallery published.", loading: "Loading…", retry: "Reload",
    loadError: "Couldn’t load the homepage galleries.", conflict: "Someone changed this gallery. Reload before saving.",
    saveError: "Couldn’t publish. Try again.", max: "You can add up to 120 photos per gallery.",
    matchNails: "Match Nails",
    presentation: "Home layout", placement: "Gallery placement",
    sandwich: "One above and one below booking", below: "Both below booking",
    aboveBooking: "Gallery above booking", firstGallery: "First gallery below booking",
    hairShort: "Hair", nailsShort: "Nails", hairSize: "Hair gallery size", nailsSize: "Nail gallery size",
    small: "Small", normal: "Normal", large: "Large",
    hairRotation: "Hair rotation", nailsRotation: "Nail rotation",
    rotation: { off: "Off", "video-slow": "Slower on videos", slow: "Slow", normal: "Normal", fast: "Fast" },
    publishPresentation: "Publish home layout", presentationSaved: "Home layout published.",
    presentationConflict: "The home layout changed. Reload it before publishing.",
  },
  el: {
    hair: "Μαλλιά στην αρχική", nails: "Νύχια στην αρχική", layout: "Εμφάνιση", hidden: "Κρυφή",
    filmstrip: "Λωρίδα", wheel: "Τροχός", grid: "Πλέγμα", photos: "Φωτογραφίες",
    restore: "Επαναφορά φωτογραφιών", save: "Δημοσίευση", saved: "Η συλλογή δημοσιεύτηκε.", loading: "Φόρτωση…", retry: "Επαναφόρτωση",
    loadError: "Δεν φορτώθηκαν οι συλλογές της αρχικής.", conflict: "Η συλλογή άλλαξε. Φόρτωσέ την ξανά πριν τη δημοσίευση.",
    saveError: "Δεν έγινε η δημοσίευση. Δοκίμασε ξανά.", max: "Μπορείς να προσθέσεις έως 120 φωτογραφίες ανά συλλογή.",
    matchNails: "Όπως τα Νύχια",
    presentation: "Διάταξη αρχικής", placement: "Θέση συλλογών",
    sandwich: "Μία πάνω και μία κάτω από το κουμπί κράτησης", below: "Και οι δύο κάτω από το κουμπί κράτησης",
    aboveBooking: "Συλλογή πάνω από το κουμπί κράτησης", firstGallery: "Πρώτη συλλογή κάτω από το κουμπί κράτησης",
    hairShort: "Μαλλιά", nailsShort: "Νύχια", hairSize: "Μέγεθος συλλογής μαλλιών", nailsSize: "Μέγεθος συλλογής νυχιών",
    small: "Μικρό", normal: "Κανονικό", large: "Μεγάλο",
    hairRotation: "Περιστροφή μαλλιών", nailsRotation: "Περιστροφή νυχιών",
    rotation: { off: "Κλειστή", "video-slow": "Πιο αργή στα βίντεο", slow: "Αργή", normal: "Κανονική", fast: "Γρήγορη" },
    publishPresentation: "Δημοσίευση διάταξης", presentationSaved: "Η διάταξη της αρχικής δημοσιεύτηκε.",
    presentationConflict: "Η διάταξη της αρχικής άλλαξε. Φόρτωσέ την ξανά πριν τη δημοσίευση.",
  },
};

async function fetchHomeGallerySettings() {
  const c = sb();
  if (!c) throw new Error("Cannot read settings");
  const { data, error } = await c.from("site_settings").select("data").eq("id", 1).single();
  if (error || !data?.data || typeof data.data !== "object" || Array.isArray(data.data)) throw new Error("Cannot read settings");
  return data.data;
}

function PresentationEditor({ initial }: { initial: HomePresentation }) {
  const t = labels[useLang()];
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "loading" | "error" | "conflict" | "reloadError">("idle");
  const inFlight = useRef(false);
  const dirty = !sameHomePresentation(saved, draft);
  const busy = status === "saving" || status === "loading";
  const needsReload = status === "conflict" || status === "reloadError";

  function change<K extends keyof HomePresentation>(key: K, value: HomePresentation[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    if (status === "saved" || status === "error") setStatus("idle");
  }

  async function save() {
    if (!dirty || needsReload || inFlight.current) return;
    const c = sb();
    if (!c) { setStatus("error"); return; }
    inFlight.current = true;
    setStatus("saving");
    try {
      const data = await updateSiteSettings(c, (latest) => {
        if (!sameHomePresentation(readHomePresentation(latest), saved)) throw new SettingsConflict();
        return { ...latest, home_presentation: draft };
      });
      const published = readHomePresentation(data);
      setSaved(published);
      setDraft(published);
      setStatus("saved");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof SettingsConflict ? "conflict" : "error");
    } finally { inFlight.current = false; }
  }

  async function reload() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus("loading");
    try {
      const latest = readHomePresentation(await fetchHomeGallerySettings());
      setSaved(latest);
      setDraft(latest);
      setStatus("idle");
    } catch { setStatus("reloadError"); }
    finally { inFlight.current = false; }
  }

  return <section className="card grid gap-3 p-4 sm:p-5" aria-label={t.presentation}>
    <h2 className="font-display text-xl">{t.presentation}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-medium">{t.placement}
        <select className="input min-h-11" disabled={busy || needsReload} value={draft.layout} onChange={(event) => {
          const value = event.target.value;
          if (value === "sandwich" || value === "below") change("layout", value);
        }}>
          <option value="sandwich">{t.sandwich}</option>
          <option value="below">{t.below}</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">{draft.layout === "sandwich" ? t.aboveBooking : t.firstGallery}
        <select className="input min-h-11" disabled={busy || needsReload} value={draft.top} onChange={(event) => {
          const value = event.target.value;
          if (value === "hair" || value === "nails") change("top", value);
        }}>
          <option value="hair">{t.hairShort}</option>
          <option value="nails">{t.nailsShort}</option>
        </select>
      </label>
      {(["hairSize", "nailsSize"] as const).map((field) => <label key={field} className="grid gap-1 text-sm font-medium">{t[field]}
        <select className="input min-h-11" disabled={busy || needsReload} value={draft[field]} onChange={(event) => {
          const value = event.target.value;
          if (value === "small" || value === "normal" || value === "large") change(field, value);
        }}>
          <option value="small">{t.small}</option>
          <option value="normal">{t.normal}</option>
          <option value="large">{t.large}</option>
        </select>
      </label>)}
      {(["hairRotation", "nailsRotation"] as const).map((field) => <label key={field} className="grid gap-1 text-sm font-medium">{t[field]}
        <select className="input min-h-11" disabled={busy || needsReload} value={draft[field]} onChange={(event) => {
          const value = event.target.value;
          if (isHomeRotationSpeed(value)) change(field, value);
        }}>
          {homeRotationSpeeds.map((speed) => <option key={speed} value={speed}>{t.rotation[speed]}</option>)}
        </select>
      </label>)}
    </div>
    <button type="button" className="btn-primary min-h-11 justify-self-start" disabled={!dirty || busy || needsReload}
      onClick={() => void save()}>{status === "saving" ? t.loading : t.publishPresentation}</button>
    {status === "saved" && !dirty && <p role="status" className="text-sm text-accent">{t.presentationSaved}</p>}
    {status === "error" && <p role="alert" className="text-sm text-accent">{t.saveError}</p>}
    {status === "loading" && <p role="status" className="text-sm">{t.loading}</p>}
    {needsReload && <div>
      <p role="alert" className="text-sm text-accent">{status === "conflict" ? t.presentationConflict : t.loadError}</p>
      <button type="button" className="btn-ghost min-h-11" onClick={() => void reload()}>{t.retry}</button>
    </div>}
  </section>;
}

function Editor({ initial, base, uid, legacyNailLayout }: {
  initial: HomeGalleryRow; base: HomeGalleryItem[]; uid: string; legacyNailLayout?: GalleryLayout;
}) {
  const t = labels[useLang()];
  const router = useRouter();
  const [row, setRow] = useState(initial);
  const editor = useStaffMedia({ photo_url: null, gallery: homeGalleryItems(base, initial).map(({ src }) => src) });
  const originalLayout = homeGalleryLayout(row.layout, legacyNailLayout);
  const initialDisplay = !row.visible ? "hidden" : row.kind === "hair" && row.layout === null ? "match" : originalLayout;
  const [display, setDisplay] = useState<GalleryLayout | "hidden" | "match">(initialDisplay);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error" | "conflict" | "max">("idle");
  const inFlight = useRef(false);
  const dirty = display !== initialDisplay || editor.dirty;
  const title = t[row.kind];
  const missing = base.filter(({ src }) => row.hidden.includes(src) && !editor.gallery.includes(src));

  async function save() {
    if (!dirty || editor.processing || inFlight.current || status === "conflict") return;
    const c = sb();
    if (!c) return;
    const preview = homeGalleryDelta(base, editor.gallery, row.hidden);
    if (preview.added.length + editor.gallery.filter((src) => src.startsWith("blob:")).length > MAX_ADDED_PHOTOS) { setStatus("max"); return; }
    inFlight.current = true;
    setStatus("saving");
    try {
      const { gallery } = await editor.upload(uid);
      const { added, hidden } = homeGalleryDelta(base, gallery, row.hidden);
      if (added.length > MAX_ADDED_PHOTOS) { setStatus("max"); return; }
      const update = { added, hidden, visible: display !== "hidden", layout: display === "hidden" ? row.layout
        : display === "match" ? null : row.kind === "nails" && display === originalLayout ? row.layout : display, revision: row.revision + 1 };
      const data = await updateSiteSettings(c, (latest) => {
        if (readHomeGalleryRow(latest, row.kind).revision !== row.revision) throw new SettingsConflict();
        const existing = latest.home_galleries;
        const siblings = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
        return { ...latest, home_galleries: { ...siblings, [row.kind]: update } };
      });
      const saved = readHomeGalleryRow(data, row.kind);
      setRow(saved);
      editor.accept({ photo_url: null, gallery: homeGalleryItems(base, saved).map(({ src }) => src) });
      setStatus("saved");
      router.refresh();
    } catch (error) { setStatus(error instanceof SettingsConflict ? "conflict" : "error"); }
    finally { inFlight.current = false; }
  }

  return <section className="card grid gap-3 p-4 sm:p-5" aria-label={title}>
    <h2 className="font-display text-xl">{title}</h2>
    <label className="grid gap-1 text-sm font-medium">{t.layout}
      <select className="input max-w-sm" disabled={status === "saving"} value={display} onChange={(event) => {
        const next = event.target.value;
        if (next === "hidden" || next === "wheel" || next === "grid" || next === "filmstrip" || (row.kind === "hair" && next === "match")) setDisplay(next);
      }}>
        <option value="hidden">{t.hidden}</option>
        {row.kind === "hair" && <option value="match">{t.matchNails}</option>}
        <option value="filmstrip">{t.filmstrip}</option>
        <option value="wheel">{t.wheel}</option>
        <option value="grid">{t.grid}</option>
      </select>
    </label>
    <details className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer font-medium">{t.photos} ({editor.gallery.length})</summary>
      <div className="mt-3"><StaffGalleryFields editor={editor} saving={status === "saving"} /></div>
    </details>
    {missing.length > 0 && <button type="button" className="btn-ghost min-h-11 justify-self-start" disabled={status === "saving" || editor.processing}
      onClick={() => editor.restoreGallery(missing.map(({ src }) => src))}>{t.restore}</button>}
    <button type="button" className="btn-primary min-h-11 justify-self-start" disabled={!dirty || status === "saving" || status === "conflict" || editor.processing}
      onClick={() => void save()}>{status === "saving" ? t.loading : t.save}</button>
    {status === "saved" && !dirty && <p role="status" className="text-sm text-accent">{t.saved}</p>}
    {status === "max" && <p role="alert" className="text-sm text-accent">{t.max}</p>}
    {status === "error" && <p role="alert" className="text-sm text-accent">{t.saveError}</p>}
    {status === "conflict" && <p role="alert" className="text-sm text-accent">{t.conflict}</p>}
  </section>;
}

export function HomeGalleryAdmin({ uid, bases, legacyNailLayout }: Props) {
  const t = labels[useLang()];
  const [initial, setInitial] = useState<{ presentation: HomePresentation; rows: HomeGalleryRow[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setInitial(null); setFailed(false);
    try {
      const settings = await fetchHomeGallerySettings();
      setInitial({ presentation: readHomePresentation(settings), rows: [readHomeGalleryRow(settings, "hair"), readHomeGalleryRow(settings, "nails")] });
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (failed) return <div><p role="alert">{t.loadError}</p><button className="btn-ghost" onClick={() => void load()}>{t.retry}</button></div>;
  if (!initial) return <p role="status">{t.loading}</p>;
  return <div className="grid gap-4">
    <PresentationEditor initial={initial.presentation} />
    {initial.rows.map((row) => <Editor key={row.kind} initial={row} base={bases[row.kind]} uid={uid} legacyNailLayout={legacyNailLayout} />)}
  </div>;
}
