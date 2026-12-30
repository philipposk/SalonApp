"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useA } from "@/lib/i18n-admin";
import { STAFF_AVATAR_PRESETS, type StaffAvatarPreset } from "@/lib/staff-avatar-presets";
import { useLang } from "./Lang";
import { sb } from "@/lib/supabase";
import type { Staff } from "@/lib/types";
import { Avatar } from "./Avatar";
import { loadImage } from "./PhotoPicker";
import { CameraIcon, PhotosIcon, TrashIcon } from "./Icons";

type Media = Pick<Staff, "photo_url" | "gallery">;
type Pending = { jpeg: Blob; preview: string; savedUrl?: string };
type Item = string | Pending;
type Draft = { portrait: Item | null; gallery: Item[] };
type Target = "portrait" | "add" | number;
const fromMedia = (media: Media): Draft => ({ portrait: media.photo_url, gallery: media.gallery ?? [] });
const urlOf = (item: Item | null) => typeof item === "string" ? item : item?.preview ?? null;
const jpegOf = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Photo conversion failed")), "image/jpeg", .85));
async function asDataUrl(blob: Blob): Promise<string> {
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Until Save, the photos remain on this device. Existing assets are only
// detached from profiles, never deleted from storage (they may be reused).
export function useStaffMedia(initial: Media) {
  const a = useA();
  const [draft, setDraft] = useState<Draft>(() => fromMedia(initial));
  const [processing, setProcessing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const urls = useRef(new Set<string>());
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const activeUrls = urls.current;
    return () => {
      mounted.current = false;
      for (const url of activeUrls) URL.revokeObjectURL(url);
      activeUrls.clear();
    };
  }, []);

  function change(update: (value: Draft) => Draft) {
    setDraft(update);
    setDirty(true);
    setError("");
  }

  async function pick(event: ChangeEvent<HTMLInputElement>, target: Target) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length || busyRef.current) return;
    if (files.length > 12) { setError(a("Choose up to 12 photos at a time.")); return; }
    busyRef.current = true;
    setProcessing(true);
    setError("");
    try {
      const accepted: Pending[] = [];
      let failures = 0;
      for (const file of files) {
        try {
          if (file.size > 25 * 1024 * 1024) throw new Error("Too large");
          const jpeg = await jpegOf(await loadImage(file, target === "portrait" ? 600 : 1600));
          if (!mounted.current) return;
          const preview = URL.createObjectURL(jpeg);
          urls.current.add(preview);
          accepted.push({ jpeg, preview });
        } catch { failures++; }
      }
      if (!mounted.current) return;
      if (accepted.length) {
        change((d) => target === "portrait" ? { ...d, portrait: accepted[0] } : target === "add"
          ? { ...d, gallery: [...accepted, ...d.gallery] }
          : { ...d, gallery: d.gallery.map((item, index) => index === target ? accepted[0] : item) });
      }
      if (failures) setError(a("{0} photo(s) could not be opened. Try JPG or PNG under 25 MB.", failures));
    } finally {
      busyRef.current = false;
      if (mounted.current) setProcessing(false);
    }
  }

  async function upload(uid?: string): Promise<Media> {
    const client = sb();
    if (client && !uid) throw new Error("Missing session");
    async function publish(item: Item): Promise<string> {
      if (typeof item === "string") return item;
      if (item.savedUrl) return item.savedUrl;
      if (!client) return asDataUrl(item.jpeg); // offline preview mode only
      const bucket = client.storage.from("salon-media");
      const path = `${uid}/${crypto.randomUUID()}.jpg`; // auth.uid of the uploader, not the profile being edited
      const { error } = await bucket.upload(path, item.jpeg, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      item.savedUrl = bucket.getPublicUrl(path).data.publicUrl;
      return item.savedUrl;
    }
    const photo_url = draft.portrait ? await publish(draft.portrait) : null;
    const gallery: string[] = [];
    for (const item of draft.gallery) gallery.push(await publish(item));
    return { photo_url, gallery };
  }

  function accept(media: Media) {
    setDraft(fromMedia(media));
    setDirty(false);
    setError("");
    for (const url of urls.current) URL.revokeObjectURL(url);
    urls.current.clear();
  }

  return {
    portrait: urlOf(draft.portrait), gallery: draft.gallery.map((item) => urlOf(item)!),
    processing, dirty, error, pick, upload, accept,
    choosePreset: (portrait: StaffAvatarPreset) => change((d) => ({ ...d, portrait })),
    removePortrait: () => change((d) => ({ ...d, portrait: null })),
    removeGallery: (index: number) => change((d) => ({ ...d, gallery: d.gallery.filter((_, n) => n !== index) })),
    restoreGallery: (srcs: string[]) => change((d) => ({ ...d, gallery: [...d.gallery, ...srcs.filter((src) => !d.gallery.includes(src))] })),
  };
}

type Editor = ReturnType<typeof useStaffMedia>;

export function StaffPortraitFields({ editor, name, saving }: { editor: Editor; name: string; saving: boolean }) {
  const a = useA();
  const greek = useLang() === "el";
  const disabled = editor.processing || saving;
  const camera = greek ? "Λήψη φωτογραφίας" : "Take photo";
  const library = greek ? "Επιλογή φωτογραφίας" : "Choose photo";
  const pickerClass = `btn-ghost min-h-11 cursor-pointer gap-2 focus-within:ring-2 focus-within:ring-accent ${disabled ? "opacity-50" : ""}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 sm:gap-4">
        <Avatar name={name} src={editor.portrait} size={80} />
        <label className={pickerClass}>
          <CameraIcon size={20} />{camera}
          <input aria-label={camera} type="file" accept="image/*" capture="user" className="sr-only" disabled={disabled} onChange={(event) => void editor.pick(event, "portrait")} />
        </label>
        <label className={pickerClass}>
          <PhotosIcon size={20} />{library}
          <input aria-label={library} type="file" accept="image/*" className="sr-only" disabled={disabled} onChange={(event) => void editor.pick(event, "portrait")} />
        </label>
        {editor.portrait && <button type="button" disabled={disabled} onClick={editor.removePortrait} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm text-muted hover:text-ink disabled:opacity-50"><TrashIcon size={18} />{a("Remove photo")}</button>}
        {editor.processing && <span role="status" className="text-sm text-muted">{a("Preparing photos…")}</span>}
      </div>
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="sr-only">{greek ? "Έτοιμα πορτρέτα" : "Preset portraits"}</legend>
        <div className="flex flex-wrap gap-2">
          {STAFF_AVATAR_PRESETS.map((preset, index) => (
            <button type="button" key={preset} onClick={() => editor.choosePreset(preset)}
              aria-label={greek ? `Πορτρέτο ${index + 1}` : `Portrait ${index + 1}`}
              aria-pressed={editor.portrait === preset}
              className="rounded-full border-2 border-transparent p-0.5 aria-pressed:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50">
              <Avatar name="" src={preset} size={44} decorative />
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function StaffGalleryFields({ editor, saving }: { editor: Editor; saving: boolean }) {
  const a = useA();
  const disabled = editor.processing || saving;
  return (
    <>
      <label className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line p-5 text-center hover:border-accent focus-within:ring-2 focus-within:ring-accent ${disabled ? "opacity-50" : ""}`}>
        <PhotosIcon size={26} />
        <span className="text-sm font-medium">{editor.processing ? a("Preparing photos…") : a("Add photos")}</span>
        <input aria-label={a("Add photos")} type="file" accept="image/*" multiple className="sr-only" disabled={disabled} onChange={(event) => void editor.pick(event, "add")} />
      </label>
      {editor.error && <p role="alert" className="text-sm text-accent">{editor.error}</p>}
      {editor.gallery.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {editor.gallery.map((src, index) => (
            <li key={src + index} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
              <img src={src} alt={a("Gallery photo {0}", index + 1)} className="aspect-square w-full object-cover" loading="lazy" />
              <div className="flex flex-wrap justify-evenly px-1 text-xs">
                <label className={`inline-flex min-h-11 cursor-pointer items-center px-1.5 hover:text-accent focus-within:underline ${disabled ? "opacity-50" : ""}`}>
                  {a("Replace")}
                  <input aria-label={a("Replace gallery photo {0}", index + 1)} type="file" accept="image/*" className="sr-only" disabled={disabled} onChange={(event) => void editor.pick(event, index)} />
                </label>
                <button aria-label={a("Remove gallery photo {0}", index + 1)} type="button" disabled={disabled}
                  onClick={() => editor.removeGallery(index)} className="min-h-11 px-1.5 text-muted hover:text-ink disabled:opacity-50">{a("Remove")}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
