"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { nailDesigns, nailLengths, nailShapes, type NailDesign, type NailLength, type NailShape } from "@/lib/tryon";
import { PhotoPicker, loadImage } from "./PhotoPicker";

// The manicure is painted onto the visitor's own photo by the image model behind
// /api/try-on. Hand tracking runs in the browser first, only to check that a hand
// is visible and to frame the photo around it so the nails get as much detail as possible.

const MODEL_LOCAL = "/mediapipe/hand_landmarker.task";
const MODEL_REMOTE = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SEND_MAX = 1024; // longest side sent to the model

let detectorPromise: Promise<HandLandmarker> | null = null;
function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const make = (modelAssetPath: string, delegate: "GPU" | "CPU") =>
        HandLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath, delegate }, runningMode: "IMAGE", numHands: 2 });
      for (const [m, d] of [[MODEL_LOCAL, "GPU"], [MODEL_LOCAL, "CPU"], [MODEL_REMOTE, "CPU"]] as const) {
        try { return await make(m, d); } catch { /* try next */ }
      }
      throw new Error("Hand tracking could not start on this device.");
    })();
    detectorPromise.catch(() => { detectorPromise = null; });
  }
  return detectorPromise;
}

/** Finds the hands and returns the photo framed around them. `found` is null when tracking is unavailable. */
async function frameHands(src: HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; found: boolean | null }> {
  let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  let found: boolean | null = null;
  try {
    const det = await Promise.race([
      getDetector(),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 12000)),
    ]);
    const hands = det.detect(src).landmarks;
    found = hands.length > 0;
    for (const lm of hands) for (const p of lm) {
      const x = p.x * src.width, y = p.y * src.height;
      box = box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
    }
  } catch { /* no tracking on this device: send the whole photo */ }

  let sx = 0, sy = 0, sw = src.width, sh = src.height;
  if (box) {
    // generous margin: fingertips and long extensions need room beyond the landmarks
    const pad = Math.max(box.x1 - box.x0, box.y1 - box.y0) * 0.32;
    const x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad);
    const x1 = Math.min(src.width, box.x1 + pad), y1 = Math.min(src.height, box.y1 + pad);
    if ((x1 - x0) * (y1 - y0) < src.width * src.height * 0.72) { sx = x0; sy = y0; sw = x1 - x0; sh = y1 - y0; }
  }
  const k = Math.min(1, SEND_MAX / Math.max(sw, sh));
  const out = document.createElement("canvas");
  out.width = Math.round(sw * k); out.height = Math.round(sh * k);
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return { canvas: out, found };
}

type Info = { enabled: boolean; left: number };

export function NailTryOn() {
  const [info, setInfo] = useState<Info | null>(null);
  const [photo, setPhoto] = useState("");
  const [handFound, setHandFound] = useState<boolean | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [design, setDesign] = useState<NailDesign>(nailDesigns[0]);
  const [shape, setShape] = useState<NailShape>("natural");
  const [length, setLength] = useState<NailLength>("natural");
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const photoGen = useRef(0); // bumps when a new photo replaces the old one, so late answers for the old photo are dropped
  const loadId = useRef(0); // newest upload wins; a failed upload leaves the current photo and its preview alone

  const check = useCallback(() => {
    setInfo(null);
    fetch("/api/try-on").then((r) => r.json()).then(setInfo).catch(() => setInfo({ enabled: false, left: 0 }));
  }, []);
  useEffect(() => {
    check();
    getDetector().catch(() => {}); // warm up
  }, [check]);

  const onFile = useCallback(async (f: File) => {
    const id = ++loadId.current;
    setError(""); setPreparing(true);
    try {
      const full = await loadImage(f, 2000);
      const { canvas, found } = await frameHands(full);
      if (id !== loadId.current) return;
      photoGen.current++;
      setPhoto(canvas.toDataURL("image/jpeg", 0.9));
      setHandFound(found); setResults({}); setBusy(""); setShowOriginal(false);
    } catch (e) {
      if (id === loadId.current) setError(e instanceof Error ? e.message : "Couldn't read that photo.");
    } finally { if (id === loadId.current) setPreparing(false); }
  }, []);

  const key = `${design.id}|${shape}|${length}`;
  const result = results[key];
  const outOfTries = Boolean(info?.enabled && info.left <= 0);

  const paint = async () => {
    if (!photo || busy || result) return;
    const gen = photoGen.current, k = key, token = `${gen}:${k}`;
    setError(""); setBusy(token);
    try {
      const r = await fetch("/api/try-on", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "nails", design: design.id, shape, length, image: photo }),
      });
      const j = await r.json();
      if (gen !== photoGen.current) return;
      // a 503 means the counter could not be read, not that the visitor ran out
      if (typeof j.left === "number" && r.status !== 503) setInfo((i) => (i ? { ...i, left: j.left } : i));
      if (!r.ok || !j.image) throw new Error(j.error || "Something went wrong.");
      setResults((x) => ({ ...x, [k]: j.image }));
    } catch (e) {
      if (gen === photoGen.current) setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy((b) => (b === token ? "" : b)); }
  };

  const off = Boolean(info && !info.enabled);

  const shown = result && !showOriginal ? result : photo;
  const hold = {
    onPointerDown: () => setShowOriginal(true), onPointerUp: () => setShowOriginal(false), onPointerLeave: () => setShowOriginal(false),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setShowOriginal(true); } },
    onKeyUp: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") setShowOriginal(false); },
    onBlur: () => setShowOriginal(false),
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
      <div>
        {off ? (
          <div className="card p-8 text-center">
            <div className="font-display text-2xl">Nail previews are taking a short break</div>
            <p className="mx-auto mt-2 max-w-md text-muted">Browse our designs in the meantime and book the one you like, or try again in a moment.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button onClick={check} className="btn-ghost">Try again</button>
              <Link href={`/book?service=${design.service}`} className="btn-primary">Book your nails</Link>
            </div>
          </div>
        ) : !photo ? (
          <div className="relative">
            <PhotoPicker onFile={onFile} title="Add a photo of your hand" tip="Back of your hand, fingers relaxed and slightly apart, in daylight, with all your nails showing. Your photo is only used to make the preview and is never saved." />
            {preparing && <Veil title="Getting your photo ready…" />}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
            <img src={shown} alt={result && !showOriginal ? `Your hand with ${design.name} nails` : "Your hand"} className="mx-auto block h-auto max-h-[70vh] w-auto max-w-full" />
            {(busy || preparing) && <Veil title={preparing ? "Getting your photo ready…" : `Painting ${design.name.toLowerCase()} on your nails…`} sub={preparing ? undefined : "Takes about 10 seconds"} />}
            {result && !busy && (
              <>
                <button {...hold} aria-pressed={showOriginal} className="absolute bottom-3 left-3 select-none rounded-full bg-black/55 px-3 py-1.5 text-xs text-white backdrop-blur">Hold to see before</button>
                <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[10px] uppercase tracking-wider text-white/90">Preview</span>
              </>
            )}
          </div>
        )}

        {photo && !off && (
          <>
            {/* the main action sits right under the photo so it is always in reach on a phone */}
            {!result && (
              <button onClick={paint} disabled={Boolean(busy) || preparing || outOfTries} className="btn-primary mt-4 w-full disabled:opacity-50">
                {busy ? "Painting…" : `See ${design.name.toLowerCase()} on my hand`}
              </button>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <PhotoPicker compact onFile={onFile} title="New photo" />
              {result && <a href={result} download={`emily-nails-${design.id}.png`} className="btn-ghost !py-2">Save picture</a>}
              {info?.enabled && <span className="ml-auto text-xs text-muted">{info.left > 0 ? `${info.left} preview${info.left === 1 ? "" : "s"} left today` : "No previews left today"}</span>}
            </div>
          </>
        )}
        {photo && !off && handFound === false && !result && !error && (
          <p className="mt-3 text-sm text-muted">We couldn&apos;t clearly see a hand in this photo. For the best result, retake it with the back of your hand facing the camera, close up, on a plain background.</p>
        )}
        {outOfTries && photo && !off && !result && !error && <p className="mt-3 text-sm text-muted">You&apos;ve used today&apos;s previews. Come back tomorrow for more.</p>}
        {error && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        <div className="mb-3 text-sm font-semibold">Pick a design</div>
        <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0">
          {nailDesigns.map((d) => {
            const done = Boolean(results[`${d.id}|${shape}|${length}`]);
            return (
              <button key={d.id} onClick={() => { setDesign(d); setError(""); }} disabled={Boolean(busy)} aria-pressed={design.id === d.id}
                className={`card relative flex w-24 shrink-0 snap-start flex-col items-center gap-2 p-3 text-center text-xs transition sm:w-auto ${design.id === d.id ? "!border-accent ring-4 ring-accent/15" : "hover:border-accent"}`}>
                <NailSwatch d={d} />
                <span className="leading-tight">{d.name}</span>
                {done && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" title="Preview ready" />}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid gap-5">
          <Choice label="Shape" value={shape} options={nailShapes} onChange={setShape} disabled={Boolean(busy)} />
          <Choice label="Length" value={length} options={nailLengths} onChange={setLength} disabled={Boolean(busy)} />
        </div>
        {!photo && !off && <p className="mt-4 text-xs text-muted">Add a photo of your hand first, then choose a look and see it on your own nails.</p>}

        <div className="card mt-6 flex items-center justify-between gap-4 p-5">
          <div>
            <div className="font-display text-xl">Love {design.name.toLowerCase()}?</div>
            <div className="text-sm text-muted">Mention it when you book and we&apos;ll have it ready.</div>
          </div>
          <Link href={`/book?service=${design.service}`} className="btn-primary shrink-0">Book</Link>
        </div>
        <p className="mt-4 text-xs text-muted">Previews are made by AI and are a guide only: the real result depends on your natural nails.</p>
      </div>
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div>
      <div className="mb-2 text-sm font-semibold">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} onClick={() => onChange(o.id)} disabled={disabled} aria-pressed={value === o.id}
            className={`chip !px-3.5 !py-1.5 ${value === o.id ? "!border-accent !text-accent" : ""}`}>{o.name}</button>
        ))}
      </div>
    </div>
  );
}

function NailSwatch({ d }: { d: NailDesign }) {
  const bg =
    d.finish === "french" ? `linear-gradient(180deg, ${d.accent} 0 16%, ${d.base} 24%)` :
    d.finish === "ombre" ? `linear-gradient(180deg, ${d.accent}, ${d.base} 70%)` :
    d.finish === "chrome" ? "linear-gradient(100deg,#7c818a,#f4f6f8 25%,#a3a8b0 50%,#fff 72%,#6f747c)" :
    d.finish === "cateye" ? `linear-gradient(125deg, ${d.base} 38%, ${d.accent} 52%, ${d.base} 66%)` :
    d.finish === "glitter" ? `radial-gradient(${d.accent} 1px, transparent 1.5px) 0 0/5px 5px, radial-gradient(#fff 1px, transparent 1.5px) 2px 3px/6px 6px, ${d.base}` :
    d.base;
  return (
    <span className="relative block h-11 w-7 overflow-hidden rounded-t-[14px] rounded-b-[9px] shadow-md ring-1 ring-black/5" style={{ background: bg }}>
      {d.finish !== "matte" && <span className="absolute left-1.5 top-2 h-5 w-[3px] rounded-full bg-white/45 blur-[0.5px]" />}
    </span>
  );
}

function Veil({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center rounded-xl2 bg-bg/55 backdrop-blur-sm" role="status">
      <div className="px-6 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-accent/25 border-t-accent" />
        <div className="mt-3 text-sm font-medium">{title}</div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
    </div>
  );
}
