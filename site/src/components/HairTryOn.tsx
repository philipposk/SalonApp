"use client";
/* eslint-disable @next/next/no-img-element */
import { HairColourPreview } from "./HairColourPreview";
import { track } from "@/lib/track";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { hairStyles, type HairStyle } from "@/lib/tryon";
import { PhotoPicker, loadImage } from "./PhotoPicker";
import { CheckIcon } from "./Icons";
import { useLang } from "./Lang";
import { nameOf, tryonDicts } from "@/lib/tryonText";

export function HairTryOn({ hairServices }: { hairServices: string[] }) {
  const lang = useLang();
  const t = tryonDicts[lang];
  const [consent, setConsent] = useState(false);
  const hn = (s: HairStyle) => nameOf(t, `hair:${s.id}`, s.name);
  const [info, setInfo] = useState<{ enabled: boolean; left: number } | null>(null);
  const [photo, setPhoto] = useState<string>("");
  const [results, setResults] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string>("");
  const [busy, setBusy] = useState<string>("");
  const [error, setError] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const photoGen = useRef(0); // bumps on every new photo so late answers for an old photo are dropped

  useEffect(() => {
    fetch("/api/try-on").then((r) => r.json()).then(setInfo).catch(() => setInfo({ enabled: false, left: 0 }));
  }, []);

  const onFile = useCallback(async (f: File) => {
    setError(""); setPhoto(""); setResults({}); setActive(""); setBusy(""); setShowOriginal(false);
    const gen = ++photoGen.current;
    try {
      const c = await loadImage(f, 768);
      if (gen !== photoGen.current) return;
      setPhoto(c.toDataURL("image/jpeg", 0.85));
      setResults({}); setActive(""); setBusy("");
    } catch (e) { if (gen === photoGen.current) setError(t.errPhoto); }
  }, []);

  const tryStyle = async (s: HairStyle) => {
    setError("");
    if (results[s.id]) { setActive(s.id); return; }
    if (!photo || busy || !consent) return;
    const gen = photoGen.current;
    setBusy(s.id); setActive(s.id);
    try {
      const r = await fetch("/api/try-on", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "hair", style: s.id, image: photo, consent: true }) });
      const j = await r.json();
      if (typeof j.left === "number") setInfo((i) => (i ? { ...i, left: j.left } : i));
      if (gen !== photoGen.current) return;
      if (!r.ok || !j.image) throw new Error(r.status === 422 ? (lang === "el" ? "Δοκιμάστε μια καθαρή, φωτεινή selfie όπου φαίνονται τα μαλλιά σας." : "Try a clear, well-lit selfie with your hair visible.") : t.wrong);
      track("tryon", "hair");
      setResults((x) => ({ ...x, [s.id]: j.image }));
    } catch (e) {
      if (gen !== photoGen.current) return;
      setError(e instanceof Error ? e.message : t.wrong);
      setActive((a) => (a === s.id ? "" : a));
    } finally { if (gen === photoGen.current) setBusy(""); }
  };

  const current = hairStyles.find((s) => s.id === active);
  const bookService = current?.id === "updo" && hairServices.includes("coiffure") ? "coiffure" : hairServices.includes("haircut") ? "haircut" : null;
  const shown = !showOriginal && active && results[active] ? results[active] : photo;
  const outOfTries = info?.enabled && info.left <= 0;

  return (
    <div className="space-y-8">
      <HairColourPreview canBook={hairServices.includes("haircut")} />
      {info?.enabled && <details className="card p-5 md:p-6">
        <summary className="cursor-pointer font-display text-2xl">{lang === "el" ? "Δοκιμή κουρέματος με AI" : "Try a haircut with AI"}</summary>
        <label className="my-4 flex max-w-2xl items-start gap-3 text-sm text-muted">
          <input type="checkbox" checked={consent} onChange={(e) => {
            setConsent(e.target.checked);
            if (!e.target.checked) {
              ++photoGen.current;
              setPhoto(""); setResults({}); setActive(""); setBusy(""); setError(""); setShowOriginal(false);
            }
          }} className="mt-1 accent-accent" />
          <span>{lang === "el" ? "Συμφωνώ να σταλεί η φωτογραφία μου σε εξωτερικό πάροχο AI όταν επιλέξω κούρεμα." : "I agree to send my photo to an external AI provider when I choose a haircut."}{" "}<Link href="/privacy" className="underline">{lang === "el" ? "Πολιτική απορρήτου" : "Privacy policy"}</Link></span>
        </label>
        {consent && <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
        <div>
        {!photo ? (
          <PhotoPicker onFile={onFile} title={t.addSelfie} tip={lang === "el" ? "Κοιτάξτε την κάμερα με καλό φωτισμό και τα μαλλιά σας ορατά." : "Face the camera in good light and keep your hair visible."} />
        ) : (
          <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
            <img src={shown} alt={current && !showOriginal ? t.youWith(hn(current)) : t.yourPhoto} className="mx-auto block h-auto max-h-[70vh] w-auto max-w-full" />
            {busy && (
              <div className="absolute inset-0 grid place-items-center bg-bg/55 backdrop-blur-sm">
                <div className="text-center">
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-accent/25 border-t-accent" />
                  <div className="mt-3 text-sm font-medium">{t.styling(hn(hairStyles.find((s) => s.id === busy)!))}</div>
                  <div className="text-xs text-muted">{t.takes}</div>
                </div>
              </div>
            )}
            {active && results[active] && (
              <button
                onPointerDown={() => setShowOriginal(true)} onPointerUp={() => setShowOriginal(false)} onPointerLeave={() => setShowOriginal(false)}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setShowOriginal(true); } }}
                onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") setShowOriginal(false); }}
                onBlur={() => setShowOriginal(false)} aria-pressed={showOriginal}
                className="absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1.5 text-xs text-white backdrop-blur select-none">
                {t.holdSeeBefore}
              </button>
            )}
            <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[10px] uppercase tracking-wider text-white/90">{t.aiPreview}</span>
          </div>
        )}
        {photo && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PhotoPicker compact onFile={onFile} title={t.newPhoto} />
            {active && results[active] && <a href={results[active]} download={`emily-hair-${active}.png`} className="btn-ghost !py-2">{t.save}</a>}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="text-sm font-semibold">{t.pickStyle}</div>
          {info?.enabled && <div className="text-xs text-muted">{t.left(info.left)}</div>}
        </div>
        <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0">
          {hairStyles.map((s) => {
            const done = Boolean(results[s.id]);
            const disabled = !photo || Boolean(busy) || (!done && Boolean(outOfTries));
            return (
              <button key={s.id} onClick={() => tryStyle(s)} disabled={disabled}
                className={`card w-36 shrink-0 snap-start overflow-hidden text-left transition sm:w-auto disabled:opacity-50 ${active === s.id ? "!border-accent ring-4 ring-accent/15" : "hover:border-accent"}`}>
                <div className="relative h-16" style={{ background: done ? `center/cover url(${results[s.id]})` : s.swatch }}>
                  {done && <span className="absolute right-1.5 top-1.5 rounded-full bg-white/85 p-0.5 text-ink"><CheckIcon size={12} /></span>}
                </div>
                <div className="p-2.5">
                  <div className="text-sm font-medium leading-tight">{hn(s)}</div>
                  <div className="text-xs text-muted">{t.hairHints[s.id] ?? s.hint}</div>
                </div>
              </button>
            );
          })}
        </div>
        {!photo && <p className="mt-3 text-xs text-muted">{t.selfieFirst}</p>}
        {bookService && <div className="card mt-6 flex items-center justify-between gap-4 p-5">
          <div>
            <div className="font-display text-xl">{current ? t.loveThe(hn(current)) : t.foundLook}</div>
            <div className="text-sm text-muted">{t.showStylist}</div>
          </div>
          <Link href={`/book?service=${bookService}`} className="btn-primary shrink-0">{t.book}</Link>
        </div>}
        <p className="mt-4 text-xs text-muted">{t.hairNote}</p>
      </div>
        </div>}
      </details>}
    </div>
  );
}
