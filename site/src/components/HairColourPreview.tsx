"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createHairColourSession, hairColours, type HairColour, type HairColourSession } from "@/lib/hairColour";
import { CameraIcon } from "./Icons";
import { loadImage, PhotoPicker } from "./PhotoPicker";
import { useGreekAddress, useLang } from "./Lang";

const copy = {
  en: {
    title: "Try a new hair colour", private: "Your photo stays on this device.",
    selfie: "Add a selfie", tip: "Face the camera in good light. Make sure your hair is visible.",
    photo: "New photo", before: "Before", after: "After", save: "Save", share: "Share", add: "Photo",
    detecting: "Finding your hair…", noHair: "We couldn’t reliably find the hair. Try a brighter photo with your hair visible.",
    failed: "The colour preview couldn’t load. Try again or try another photo.",
    badPhoto: "We couldn’t open that photo. Try a JPG, PNG or screenshot.",
    shades: "Choose a shade", guide: "A colour guide only. This doesn’t change your cut or predict a salon result.",
    booking: "Book a hair consultation", original: "Original selfie", preview: "Hair colour preview",
    names: { copper: "Copper", chestnut: "Chestnut", honey: "Honey blonde", platinum: "Platinum", burgundy: "Burgundy", espresso: "Espresso" },
  },
  el: {
    title: "Δοκιμάστε νέο χρώμα μαλλιών", private: "Η φωτογραφία σας μένει στη συσκευή σας.",
    selfie: "Προσθέστε μια selfie", tip: "Κοιτάξτε την κάμερα με καλό φωτισμό και τα μαλλιά σας ορατά.",
    photo: "Νέα φωτογραφία", before: "Πριν", after: "Μετά", save: "Αποθήκευση", share: "Κοινοποίηση", add: "Φωτογραφία",
    detecting: "Εντοπίζουμε τα μαλλιά σας…", noHair: "Δεν εντοπίσαμε καθαρά τα μαλλιά σας. Δοκιμάστε μια πιο φωτεινή φωτογραφία όπου φαίνονται.",
    failed: "Δεν φόρτωσε η δοκιμή χρώματος. Δοκιμάστε ξανά ή επιλέξτε άλλη φωτογραφία.",
    badPhoto: "Δεν μπορέσαμε να ανοίξουμε τη φωτογραφία. Δοκιμάστε JPG, PNG ή screenshot.",
    shades: "Διαλέξτε απόχρωση", guide: "Το χρώμα είναι ενδεικτικό. Δεν αλλάζει το κούρεμά σας και μπορεί να διαφέρει από το αποτέλεσμα στο κομμωτήριο.",
    booking: "Ραντεβού για μαλλιά", original: "Αρχική selfie", preview: "Προεπισκόπηση χρώματος μαλλιών",
    names: { copper: "Χάλκινο", chestnut: "Καστανό", honey: "Ξανθό μελί", platinum: "Πλατινέ", burgundy: "Βυσσινί", espresso: "Σκούρο καστανό" },
  },
};
export function HairShadeButtons({ chosen, busy, disabled, onPick }: {
  chosen?: HairColour["id"] | null; busy: boolean; disabled?: boolean; onPick: (colour: HairColour) => void;
}) {
  const lang = useLang();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={copy[lang].shades} aria-busy={busy}>
      {hairColours.map((colour) => (
        <button key={colour.id} type="button" disabled={disabled || busy} aria-pressed={chosen === colour.id} onClick={() => onPick(colour)}
          className={`card flex min-h-11 items-center gap-2 p-2 text-left text-xs sm:text-sm disabled:opacity-50 ${chosen === colour.id ? "!border-accent ring-2 ring-accent/20" : "hover:border-accent"}`}>
          <span className="h-6 w-6 shrink-0 rounded-full border border-line sm:h-8 sm:w-8" aria-hidden style={{ background: colour.hex }} />
          {copy[lang].names[colour.id]}
        </button>
      ))}
    </div>
  );
}

export function HairPhotoStart({ onFile }: { onFile: (file: File) => void }) {
  const label = copy[useLang()].add;
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid min-h-52 place-items-center rounded-[1.65rem] border border-line bg-gradient-to-br from-surface to-soft px-4 py-8 shadow-sm sm:min-h-64">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void onFile(file);
      }} />
      <div className="grid justify-items-center gap-4">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-soft text-accent" aria-hidden><CameraIcon size={24} /></span>
        <button type="button" className="btn-primary min-h-11" onClick={() => input.current?.click()}>{label}</button>
      </div>
    </div>
  );
}

export function HairColourPreview({ canBook }: { canBook: boolean }) {
  const lang = useLang(), address = useGreekAddress();
  const t = lang === "el" && address === "singular" ? {
    ...copy.el,
    title: "Δοκίμασε νέο χρώμα μαλλιών", selfie: "Πρόσθεσε μια selfie",
    tip: "Κοίταξε την κάμερα με καλό φωτισμό και τα μαλλιά σου ορατά.",
    detecting: "Εντοπίζουμε τα μαλλιά σου…",
    noHair: "Δεν εντοπίσαμε καθαρά τα μαλλιά σου. Δοκίμασε μια πιο φωτεινή φωτογραφία όπου φαίνονται.",
    failed: "Δεν φόρτωσε η δοκιμή χρώματος. Δοκίμασε ξανά ή επίλεξε άλλη φωτογραφία.",
    badPhoto: "Δεν μπορέσαμε να ανοίξουμε τη φωτογραφία. Δοκίμασε JPG, PNG ή screenshot.",
    shades: "Διάλεξε απόχρωση",
  } : copy[lang];
  const state = useRef<HairColourSession | null>(null);
  const seq = useRef(0);
  const [original, setOriginal] = useState("");
  const [preview, setPreview] = useState("");
  const [chosen, setChosen] = useState<HairColour["id"] | null>(null);
  const [before, setBefore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function" && typeof navigator.canShare === "function");
    return () => { seq.current++; };
  }, []);

  function share() {
    if (!preview || !canShare) return;
    const bytes = Uint8Array.from(atob(preview.slice(preview.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    const file = new File([bytes], `emily-hair-${chosen}.png`, { type: "image/png" });
    if (navigator.canShare({ files: [file] })) void navigator.share({ files: [file] }).catch(() => {});
  }

  async function onFile(file: File) {
    const id = ++seq.current;
    state.current = null;
    setOriginal(""); setPreview(""); setChosen(null); setBefore(false);
    setError(""); setBusy(false);
    try {
      const canvas = await loadImage(file, 768);
      if (id !== seq.current) return;
      const original = canvas.toDataURL("image/png");
      state.current = createHairColourSession(canvas);
      setOriginal(original);
    } catch { if (id === seq.current) setError(t.badPhoto); }
  }
  async function apply(colour: HairColour) {
    const src = state.current;
    if (!src || busy) return;
    const id = ++seq.current;
    setError(""); setBusy(true);
    try {
      const result = await src.paint(colour);
      if (id !== seq.current) return;
      if (!result) { setError(t.noHair); return; }
      setPreview(result); setChosen(colour.id); setBefore(false);
    } catch (e) { console.warn("[hair-colour] preview failed", e); if (id === seq.current) setError(t.failed); }
    finally { if (id === seq.current) setBusy(false); }
  }
  return (
    <section aria-labelledby="hair-colour-title" className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        {original ? (
          <div className="overflow-hidden rounded-xl2 border border-line bg-soft">
            <img src={(before ? "" : preview) || original} alt={preview && !before ? t.preview : t.original} className="mx-auto block h-auto max-h-[65vh] w-auto max-w-full" />
          </div>
        ) : (
          <HairPhotoStart onFile={onFile} />
        )}
        {original && <div className="mt-3 flex flex-wrap items-center gap-2">
          <PhotoPicker compact onFile={onFile} title={t.photo} />
          {preview && <>
            <button type="button" className="btn-ghost !py-2" onClick={() => setBefore(!before)} aria-pressed={before}>{before ? t.after : t.before}</button>
            <a className="btn-ghost !py-2" href={preview} download={`emily-hair-${chosen}.png`}>{t.save}</a>
            {canShare && <button type="button" className="btn-ghost !py-2" onClick={share}>{t.share}</button>}
          </>}
        </div>}
      </div>
      <div>
        <h2 id="hair-colour-title" className="sr-only">{t.title}</h2>
        <HairShadeButtons chosen={chosen} busy={busy} disabled={!original} onPick={apply} />
        {busy && <p role="status" className="mt-3 text-sm text-muted">{t.detecting}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-accent">{error}</p>}
        {canBook && <Link href="/book?service=haircut" className="btn-ghost mt-3">{t.booking}</Link>}
      </div>
    </section>
  );
}
