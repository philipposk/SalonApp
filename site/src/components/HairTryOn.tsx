"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { hairStyles, type HairStyle } from "@/lib/tryon";
import { PhotoPicker, loadImage } from "./PhotoPicker";
import { CheckIcon } from "./Icons";

export function HairTryOn() {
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
    setError("");
    const gen = ++photoGen.current;
    try {
      const c = await loadImage(f, 768);
      if (gen !== photoGen.current) return;
      setPhoto(c.toDataURL("image/jpeg", 0.85));
      setResults({}); setActive(""); setBusy("");
    } catch (e) { if (gen === photoGen.current) setError(e instanceof Error ? e.message : "Couldn't read that photo."); }
  }, []);

  const tryStyle = async (s: HairStyle) => {
    setError("");
    if (results[s.id]) { setActive(s.id); return; }
    if (!photo || busy) return;
    const gen = photoGen.current;
    setBusy(s.id); setActive(s.id);
    try {
      const r = await fetch("/api/try-on", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ style: s.id, image: photo }) });
      const j = await r.json();
      if (typeof j.left === "number") setInfo((i) => (i ? { ...i, left: j.left } : i));
      if (gen !== photoGen.current) return;
      if (!r.ok || !j.image) throw new Error(j.error || "Something went wrong.");
      setResults((x) => ({ ...x, [s.id]: j.image }));
    } catch (e) {
      if (gen !== photoGen.current) return;
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setActive((a) => (a === s.id ? "" : a));
    } finally { if (gen === photoGen.current) setBusy(""); }
  };

  const current = hairStyles.find((s) => s.id === active);
  const shown = !showOriginal && active && results[active] ? results[active] : photo;
  const outOfTries = info?.enabled && info.left <= 0;

  if (info && !info.enabled) {
    return (
      <div className="card p-8 text-center">
        <div className="font-display text-2xl">Hairstyle previews are coming soon</div>
        <p className="mx-auto mt-2 max-w-md text-muted">In the meantime, try our nail designs on your own hand, or book a consultation with our stylist.</p>
        <Link href="/book?service=haircut" className="btn-primary mt-6">Book a haircut</Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
      <div>
        {!photo ? (
          <PhotoPicker onFile={onFile} title="Add a selfie" tip="Face the camera, hair pulled back from your face, good light. Your photo is only used to make the preview and is never saved." />
        ) : (
          <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
            <img src={shown} alt={current && !showOriginal ? `You with ${current.name}` : "Your photo"} className="mx-auto block h-auto max-h-[70vh] w-auto max-w-full" />
            {busy && (
              <div className="absolute inset-0 grid place-items-center bg-bg/55 backdrop-blur-sm">
                <div className="text-center">
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-accent/25 border-t-accent" />
                  <div className="mt-3 text-sm font-medium">Styling your {hairStyles.find((s) => s.id === busy)?.name.toLowerCase()}…</div>
                  <div className="text-xs text-muted">Takes about 10 seconds</div>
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
                Hold to see before
              </button>
            )}
            <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[10px] uppercase tracking-wider text-white/90">AI preview</span>
          </div>
        )}
        {photo && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PhotoPicker compact onFile={onFile} title="New photo" />
            {active && results[active] && <a href={results[active]} download={`emily-hair-${active}.png`} className="btn-ghost !py-2">Save picture</a>}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="text-sm font-semibold">Pick a style</div>
          {info?.enabled && <div className="text-xs text-muted">{info.left > 0 ? `${info.left} preview${info.left === 1 ? "" : "s"} left today` : "No previews left today"}</div>}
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
                  <div className="text-sm font-medium leading-tight">{s.name}</div>
                  <div className="text-xs text-muted">{s.hint}</div>
                </div>
              </button>
            );
          })}
        </div>
        {!photo && <p className="mt-3 text-xs text-muted">Add a selfie first, then tap a style to see it on you.</p>}
        <div className="card mt-6 flex items-center justify-between gap-4 p-5">
          <div>
            <div className="font-display text-xl">{current ? `Love the ${current.name.toLowerCase()}?` : "Found your look?"}</div>
            <div className="text-sm text-muted">Show the preview to your stylist at your appointment.</div>
          </div>
          <Link href={`/book?service=${current?.id === "updo" ? "coiffure" : "haircut"}`} className="btn-primary shrink-0">Book</Link>
        </div>
        <p className="mt-4 text-xs text-muted">Previews are made by AI and are a guide only: the real result depends on your hair type and length.</p>
      </div>
    </div>
  );
}
