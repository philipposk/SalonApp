"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { hairStyles, type HairStyle } from "@/lib/tryon";
import { HairColourPreview } from "./HairColourPreview";
import { PhotoPicker, loadImage } from "./PhotoPicker";
import { useGreekAddress, useLang, useTryOnT } from "./Lang";
import { nameOf } from "@/lib/tryonText";

const LiveHairPreview = dynamic(() => import("./LiveHairPreview").then((m) => m.LiveHairPreview), { ssr: false });
const cuts = hairStyles.filter((s) => !["balayage", "copper", "platinum"].includes(s.id));
const copy = {
  en: {
    haircut: "Haircut", live: "Live", colour: "Colour", mode: "Hair try-on mode",
    unavailable: "AI haircuts are off for now.", loading: "Checking…", useColour: "Try colour",
    title: "Try a haircut", styling: "Creating your preview…", result: "Haircut preview",
    consent: "I agree to send my photo to Vercel AI Gateway and Google to create my haircut preview.",
    privacy: "Privacy policy", make: "Preview haircut", noTries: "No haircut previews left today.",
    before: "Before", after: "After",
    refused: "Try a clear, front-facing photo in good light.", busy: "The preview couldn't be made. Try again later.",
    first: "Use a front-facing photo with all of your hair visible.",
  },
  el: {
    haircut: "Κούρεμα", live: "Ζωντανά", colour: "Χρώμα", mode: "Επιλογές δοκιμής μαλλιών",
    unavailable: "Τα κουρέματα AI δεν είναι ενεργά ακόμα.", loading: "Έλεγχος…", useColour: "Δοκιμή χρώματος",
    title: "Δοκιμάστε ένα κούρεμα", styling: "Ετοιμάζουμε τη δοκιμή…", result: "Προεπισκόπηση κουρέματος",
    consent: "Συμφωνώ να σταλεί η φωτογραφία μου σε Vercel AI Gateway και Google για τη δοκιμή κουρέματος.",
    privacy: "Πολιτική απορρήτου", make: "Δοκιμή κουρέματος", noTries: "Δεν απομένουν δοκιμές κουρέματος για σήμερα.",
    before: "Πριν", after: "Μετά",
    refused: "Δοκιμάστε μια καθαρή, μετωπική φωτογραφία με καλό φωτισμό.", busy: "Η δοκιμή δεν ολοκληρώθηκε. Προσπαθήστε αργότερα.",
    first: "Χρησιμοποιήστε μια μετωπική φωτογραφία όπου φαίνονται όλα τα μαλλιά σας.",
  },
};

type Info = { enabled: boolean; left: number };
type Mode = "style" | "colour" | "live";

export function HairTryOn({ hairServices, initialMode = "style", liveEnabled = false, visible = true }: { hairServices: string[]; initialMode?: Mode; liveEnabled?: boolean; visible?: boolean }) {
  const lang = useLang();
  const t = useTryOnT();
  const address = useGreekAddress();
  const c = lang === "el" && address === "singular" ? {
    ...copy.el,
    title: "Δοκίμασε ένα κούρεμα",
    refused: "Δοκίμασε μια καθαρή, μετωπική φωτογραφία με καλό φωτισμό.",
    busy: "Η δοκιμή δεν ολοκληρώθηκε. Προσπάθησε αργότερα.",
    first: "Χρησιμοποίησε μια μετωπική φωτογραφία, με όλα τα μαλλιά σου ορατά.",
  } : copy[lang];
  const [mode, setMode] = useState<Mode>(initialMode === "style" ? "colour" : initialMode);
  useEffect(() => {
    if (new URL(window.location.href).searchParams.get("mode") === "style") setMode("style");
  }, []);
  const [info, setInfo] = useState<Info | null>(null);
  const [photo, setPhoto] = useState("");
  const [selected, setSelected] = useState(cuts[0].id);
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [before, setBefore] = useState(false);
  const photoGen = useRef(0);

  const active = cuts.find((s) => s.id === selected)!;
  const hn = (s: HairStyle) => nameOf(t, `hair:${s.id}`, s.name);
  const preview = results[selected];
  const bookings = active.id === "updo" && hairServices.includes("coiffure") ? "coiffure" : hairServices.includes("haircut") ? "haircut" : null;

  useEffect(() => {
    if (!visible || info) return;
    const controller = new AbortController();
    fetch("/api/try-on", { signal: controller.signal, cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<Info>; })
      .then(setInfo).catch(() => { if (!controller.signal.aborted) setInfo({ enabled: false, left: 0 }); });
    return () => controller.abort();
  }, [visible, info]);

  function changeMode(next: Mode) {
    setMode(next);
    const url = new URL(location.href);
    url.searchParams.set("mode", next);
    history.replaceState(null, "", url);
  }

  async function onFile(file: File) {
    const gen = ++photoGen.current;
    setError(""); setPhoto(""); setResults({}); setBefore(false);
    setConsent(false); setBusy(false);
    try {
      const canvas = await loadImage(file, 768);
      if (gen === photoGen.current) setPhoto(canvas.toDataURL("image/jpeg", 0.85));
    } catch { if (gen === photoGen.current) setError(t.errPhoto); }
  }

  async function runPreview() {
    if (!photo || !consent || busy || !info?.left || preview) return;
    const gen = photoGen.current;
    setBusy(true); setError(""); setBefore(false);
    try {
      const r = await fetch("/api/try-on", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "hair", style: selected, image: photo, consent: true }),
      });
      const result = await r.json();
      if (typeof result.left === "number") setInfo({ enabled: true, left: result.left });
      if (gen !== photoGen.current) return;
      if (!r.ok || typeof result.image !== "string") {
        setError(r.status === 422 ? c.refused : r.status === 429 ? c.noTries : c.busy);
        return;
      }
      setResults((old) => ({ ...old, [selected]: result.image }));
    } catch { if (gen === photoGen.current) setError(c.busy); }
    finally { if (gen === photoGen.current) setBusy(false); }
  }

  const modes: Mode[] = liveEnabled ? ["colour", "style", "live"] : ["colour", "style"];
  const currentMode = modes.includes(mode) ? mode : "colour";

  return (
    <div className="space-y-3 sm:space-y-4">
      <div role="group" aria-label={c.mode} className="flex flex-wrap justify-center gap-2">
        {modes.map((value) => (
          <button key={value} type="button" aria-pressed={currentMode === value} onClick={() => changeMode(value)}
            className={currentMode === value ? "btn-primary !py-2" : "btn-ghost !py-2"}>{value === "style" ? c.haircut : value === "live" ? c.live : c.colour}</button>
        ))}
      </div>
      {liveEnabled && visible && currentMode === "live" && <LiveHairPreview />}
      <section hidden={currentMode !== "style"} aria-label={c.title}>
        {!info?.enabled ? (
          <div className="grid min-h-40 place-items-center rounded-[1.65rem] border border-line bg-surface px-6 py-7 text-center">
            <div className="space-y-3">
              <p role="status" className="text-sm text-muted">{info ? c.unavailable : c.loading}</p>
              <button type="button" className="btn-ghost min-h-11" onClick={() => changeMode("colour")}>{c.useColour}</button>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
            <div>
              {photo ? (
                <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
                  <img src={(before ? "" : preview) || photo} alt={preview && !before ? c.result : t.yourPhoto} className="mx-auto block max-h-[65vh] max-w-full" />
                  {busy && <div role="status" className="absolute inset-0 grid place-items-center bg-bg/70 backdrop-blur-sm"><span>{c.styling}</span></div>}
                  {preview && !before && <span className="absolute right-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white">{t.aiPreview}</span>}
                </div>
              ) : <PhotoPicker onFile={onFile} title={t.addSelfie} tip={c.first} />}
              {photo && <div className="mt-3 flex flex-wrap gap-2">
                <PhotoPicker compact onFile={onFile} title={t.newPhoto} />
                {preview && <>
                  <button type="button" aria-pressed={before} onClick={() => setBefore(!before)} className="btn-ghost !py-2">{before ? c.after : c.before}</button>
                  <a href={preview} download={`emily-hair-${selected}.${preview.startsWith("data:image/webp") ? "webp" : preview.startsWith("data:image/jpeg") ? "jpg" : "png"}`}
                    className="btn-ghost !py-2">{t.save}</a>
                </>}
              </div>}
            </div>
            <div>
              <fieldset disabled={busy}>
                <legend className="mb-2 text-sm font-medium">{t.pickStyle}</legend>
                <div className="grid grid-cols-2 gap-2">
                  {cuts.map((s) => <label key={s.id}
                    className={`card flex cursor-pointer items-start gap-2 p-2.5 text-sm focus-within:ring-2 focus-within:ring-accent/30 ${selected === s.id ? "!border-accent" : ""}`}>
                    <input type="radio" name="haircut" value={s.id} checked={selected === s.id}
                      onChange={() => { setSelected(s.id); setBefore(false); setError(""); }} className="mt-1 accent-accent" />
                    <span><span className="block font-medium">{hn(s)}</span></span>
                  </label>)}
                </div>
              </fieldset>
              {photo && !preview && <label className="mt-4 flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" checked={consent} disabled={busy} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-accent" />
                <span>{c.consent} <Link href="/privacy" className="underline">{c.privacy}</Link></span>
              </label>}
              {!preview && <button type="button" className="btn-primary mt-3 disabled:opacity-50" onClick={runPreview}
                disabled={!photo || !consent || busy || info.left <= 0}>{c.make}</button>}
              {info.left <= 0 && !preview && <p className="mt-2 text-xs text-muted">{c.noTries}</p>}
              {preview && bookings && <Link href={`/book?service=${bookings}`} className="btn-ghost mt-3">{t.book}</Link>}
              {error && <p role="alert" className="mt-3 text-sm text-accent">{error}</p>}
            </div>
          </div>
        )}
      </section>
      <div hidden={currentMode !== "colour"}><HairColourPreview canBook={hairServices.includes("haircut")} /></div>
    </div>
  );
}
