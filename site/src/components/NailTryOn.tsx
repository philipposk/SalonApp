"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { nailDesigns, type NailDesign } from "@/lib/tryon";
import type { Hint, NailEngine } from "@/lib/nailEngine";
import type { tryOnCfg } from "@/lib/types";
import { loadImage } from "./PhotoPicker";
import { CameraIcon, CloseIcon, HandIcon } from "./Icons";

// Live nail try-on: the camera feed (or a photo) is tracked and painted in the browser by NailEngine.
// Nothing leaves the visitor's phone.

type Mode = "idle" | "camera" | "photo" | "frozen";
type Load = "none" | "loading" | "ready" | "failed";

const HINTS: Record<Hint, string> = {
  loading: "Getting your mirror ready…",
  nohand: "Show the back of your hand",
  closer: "Move your hand closer",
  farther: "Move back a little",
  nonails: "Turn your hand so your nails face the camera",
  dark: "Find a brighter spot",
  ok: "",
};

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const FlipIcon = () => (<svg {...icon}><path d="M4 9a8 8 0 0 1 14.2-3.6L20 7.5M20 4v3.5h-3.5M20 15a8 8 0 0 1-14.2 3.6L4 16.5M4 20v-3.5h3.5" /></svg>);
const PhotoIcon = () => (<svg {...icon}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17 4.6-4.2 3.3 2.9 2.7-2.3 4.4 3.8" /></svg>);

export function NailTryOn({ cfg }: { cfg: ReturnType<typeof tryOnCfg> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<NailEngine | null>(null);
  const enginePromise = useRef<Promise<NailEngine> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ticket = useRef(0); // newest start wins

  const [mode, setMode] = useState<Mode>("idle");
  const [load, setLoad] = useState<Load>("none");
  const [hint, setHint] = useState<Hint>("loading");
  const [design, setDesign] = useState<NailDesign>(nailDesigns[0]);
  const [beautify, setBeautify] = useState(true);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [canFlip, setCanFlip] = useState(false);
  const [mirror, setMirror] = useState(false);
  const [error, setError] = useState("");
  const [canShare, setCanShare] = useState(false);

  useEffect(() => { setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function"); }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => () => { ticket.current++; stopCamera(); engineRef.current?.destroy(); engineRef.current = null; }, [stopCamera]);

  // Release the camera when the tab is hidden; the visitor restarts it with one tap.
  useEffect(() => {
    const onHide = () => { if (document.hidden && streamRef.current) { ticket.current++; engineRef.current?.stop(); stopCamera(); setMode("idle"); } };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stopCamera]);

  const getEngine = useCallback(() => {
    if (!enginePromise.current) {
      setLoad("loading");
      enginePromise.current = (async () => {
        const { NailEngine } = await import("@/lib/nailEngine");
        const e = new NailEngine(canvasRef.current!, setHint, (m) => setError(m));
        await e.init();
        engineRef.current = e;
        if (process.env.NODE_ENV !== "production") (window as unknown as { __nails?: NailEngine }).__nails = e;
        setLoad("ready");
        return e;
      })();
      enginePromise.current.catch(() => { enginePromise.current = null; setLoad("failed"); });
    }
    return enginePromise.current;
  }, []);

  useEffect(() => { engineRef.current?.setDesign(design); }, [design, load]);
  // the salon decides: always on, off, or the visitor's choice; and how strong
  const retouch = cfg.beautify === "on" || (cfg.beautify === "user" && beautify) ? cfg.level / 100 : 0;
  useEffect(() => { engineRef.current?.setBeautify(retouch); engineRef.current?.setAnimated(cfg.animated && retouch > 0); }, [retouch, cfg.animated, load]);

  const startCamera = useCallback(async (want: "environment" | "user") => {
    const id = ++ticket.current;
    setError(""); setHint("loading");
    if (!navigator.mediaDevices?.getUserMedia) { setError("This browser can't open the camera. Try a photo instead."); return; }
    engineRef.current?.stop(); stopCamera();
    setMode("camera");
    const enginePending = getEngine(); // model download starts while the visitor answers the permission prompt
    enginePending.catch(() => {});
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: want }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
      if (id !== ticket.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      const settings = stream.getVideoTracks()[0]?.getSettings() || {};
      const selfie = settings.facingMode ? settings.facingMode === "user" : true; // laptops report nothing: treat as a mirror
      setMirror(selfie); setFacing(selfie ? "user" : "environment");
      navigator.mediaDevices.enumerateDevices().then((d) => setCanFlip(d.filter((x) => x.kind === "videoinput").length > 1)).catch(() => {});
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      const e = await enginePending;
      if (id !== ticket.current) return;
      e.setSource(v, selfie); e.setCompare(false); e.start();
    } catch (err) {
      if (id !== ticket.current) return;
      stopCamera(); setMode("idle");
      const name = err instanceof DOMException ? err.name : "";
      setError(name === "NotAllowedError" ? "The camera is blocked for this site. Allow it in your browser settings, or try a photo instead."
        : name === "NotFoundError" || name === "OverconstrainedError" ? "We couldn't find a camera. Try a photo instead."
        : err instanceof Error && !name ? err.message : "The camera couldn't start. Try a photo instead.");
    }
  }, [getEngine, stopCamera]);

  const onPhoto = useCallback(async (file?: File | null) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    const id = ++ticket.current;
    setError(""); setHint("loading");
    try {
      const photo = await loadImage(file, 1600);
      if (id !== ticket.current) return;
      engineRef.current?.stop(); stopCamera();
      setMode("photo"); setMirror(false);
      const e = await getEngine();
      if (id !== ticket.current) return;
      e.setSource(photo, false); e.setCompare(false); e.start();
    } catch (err) {
      if (id !== ticket.current) return;
      setError(err instanceof Error ? err.message : "Couldn't read that photo.");
    }
  }, [getEngine, stopCamera]);

  const close = () => { ticket.current++; engineRef.current?.stop(); stopCamera(); setMode("idle"); setError(""); };
  const freeze = () => { engineRef.current?.stop(); setMode("frozen"); };
  const unfreeze = () => { engineRef.current?.start(); setMode("camera"); };

  const save = async (share: boolean) => {
    const blob = await engineRef.current?.snapshot();
    if (!blob) return;
    const name = `emily-nails-${design.id}.jpg`;
    const file = new File([blob], name, { type: "image/jpeg" });
    if (share && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: `${design.name} at Emily Nail Bar` }); return; } catch { return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const hold = {
    onPointerDown: () => engineRef.current?.setCompare(true), onPointerUp: () => engineRef.current?.setCompare(false),
    onPointerLeave: () => engineRef.current?.setCompare(false), onPointerCancel: () => engineRef.current?.setCompare(false),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); engineRef.current?.setCompare(true); } },
    onKeyUp: () => engineRef.current?.setCompare(false), onBlur: () => engineRef.current?.setCompare(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const active = mode !== "idle";
  const live = mode === "camera";
  const waiting = active && load !== "ready";
  const message = load === "failed" ? "" : waiting ? HINTS.loading : mode === "frozen" ? "" : HINTS[hint];
  const round = "grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60";

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_1fr] [&>*]:min-w-0">
      <div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
        <div className={`relative mx-auto aspect-[3/4] max-h-[74vh] w-full overflow-hidden rounded-xl2 border border-line ${active ? "bg-black" : "bg-surface"}`}>
          {/* raw camera shows until the painted view is ready */}
          <video ref={videoRef} playsInline muted className={`absolute inset-0 h-full w-full object-cover ${live && load !== "ready" ? "" : "invisible"} ${mirror ? "-scale-x-100" : ""}`} />
          <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${mode === "photo" ? "object-contain" : "object-cover"} ${active && load === "ready" ? "" : "invisible"}`} aria-label={`Your hand with ${design.name} nails`} />

          {!active && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center">
              <div>
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-soft text-accent" aria-hidden><HandIcon size={28} /></div>
                <div className="mt-4 font-display text-2xl">Try a colour on your own nails</div>
                <p className="mx-auto mt-2 max-w-xs text-sm text-muted">Hold your hand in front of the camera and tap through the shades. It all happens on your phone: nothing is uploaded.</p>
                <button onClick={() => startCamera(facing)} className="btn-primary mt-6 gap-2"><CameraIcon size={18} />Start camera</button>
                <div><button onClick={() => fileRef.current?.click()} className="mt-3 text-sm text-muted underline-offset-4 hover:text-accent hover:underline">or use a photo</button></div>
              </div>
            </div>
          )}

          {active && message && (
            <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-16" role="status" aria-live="polite">
              <span className="flex items-center gap-2 rounded-full bg-black/55 px-4 py-2 text-center text-sm font-medium text-white backdrop-blur">
                {waiting && <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white" />}{message}
              </span>
            </div>
          )}
          {active && load === "failed" && (
            <div className="absolute inset-0 grid place-items-center bg-black/60 p-8 text-center text-white">
              <div>
                <p className="text-sm">The try-on couldn&apos;t load. Check your connection and try again.</p>
                <button onClick={() => (mode === "photo" ? close() : startCamera(facing))} className="btn-primary mt-4">Try again</button>
              </div>
            </div>
          )}

          {active && (
            <>
              <button onClick={close} className={`${round} absolute right-3 top-3`} aria-label="Close"><CloseIcon size={20} /></button>
              {live && canFlip && <button onClick={() => startCamera(facing === "user" ? "environment" : "user")} className={`${round} absolute left-3 top-3`} aria-label="Switch camera"><FlipIcon /></button>}
              {load === "ready" && (
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/45 to-transparent p-4 pt-10">
                  <button {...hold} className="select-none rounded-full bg-black/45 px-3.5 py-2 text-xs text-white backdrop-blur [-webkit-touch-callout:none]">Hold for before</button>
                  {live && <button onClick={freeze} className="grid h-16 w-16 place-items-center rounded-full border-4 border-white/90 bg-white/25 backdrop-blur transition active:scale-95" aria-label="Take a picture"><span className="h-11 w-11 rounded-full bg-white" /></button>}
                  <button onClick={() => fileRef.current?.click()} className={round} aria-label="Use a photo"><PhotoIcon /></button>
                </div>
              )}
            </>
          )}
        </div>

        {(mode === "frozen" || mode === "photo") && load === "ready" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canShare && <button onClick={() => save(true)} className="btn-primary !py-2">Share</button>}
            <button onClick={() => save(false)} className={canShare ? "btn-ghost !py-2" : "btn-primary !py-2"}>Save picture</button>
            {mode === "frozen" ? <button onClick={unfreeze} className="btn-ghost !py-2">Back to camera</button> : <button onClick={() => startCamera(facing)} className="btn-ghost !py-2">Use camera</button>}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="text-sm font-semibold">Pick a shade</div>
          <div className="text-xs text-muted">{design.name}</div>
        </div>
        <div className="-mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
          {nailDesigns.map((d) => (
            <button key={d.id} onClick={() => setDesign(d)} aria-pressed={design.id === d.id} title={d.name}
              className={`flex w-[4.25rem] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl border p-2 text-center text-[11px] leading-tight transition sm:w-auto ${design.id === d.id ? "border-accent bg-surface ring-4 ring-accent/15" : "border-transparent hover:border-line"}`}>
              <NailSwatch d={d} />
              <span className="line-clamp-2 min-h-[2lh]">{d.name}</span>
            </button>
          ))}
        </div>

        {cfg.beautify === "user" && <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <span><span className="font-medium">Beautify</span><span className="block text-xs text-muted">Smoother, brighter skin on your hand</span></span>
          <input type="checkbox" checked={beautify} onChange={(e) => setBeautify(e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent))]" />
        </label>}

        <div className="card mt-5 flex items-center justify-between gap-4 p-5">
          <div>
            <div className="font-display text-xl">Love {design.name.toLowerCase()}?</div>
            <div className="text-sm text-muted">Mention it when you book and we&apos;ll have it ready.</div>
          </div>
          <Link href={`/book?service=${design.service}`} className="btn-primary shrink-0">Book</Link>
        </div>
        <p className="mt-4 text-xs text-muted">A preview only: colours vary with your screen and light. Nail detection by mnemic (<a className="underline" href="https://huggingface.co/mnemic/nails_seg_yolov8" target="_blank" rel="noreferrer">nails_seg_yolov8</a>, CC BY 4.0).</p>
      </div>
    </div>
  );
}

function NailSwatch({ d }: { d: NailDesign }) {
  const bg =
    d.finish === "french" ? `linear-gradient(180deg, ${d.accent} 0 16%, ${d.base} 24%)` :
    d.finish === "ombre" ? `linear-gradient(180deg, ${d.accent}, ${d.base} 70%)` :
    d.finish === "chrome" ? `linear-gradient(100deg, ${d.base}, ${d.accent} 28%, ${d.base} 52%, #fff 72%, ${d.base})` :
    d.finish === "cateye" ? `linear-gradient(125deg, ${d.base} 38%, ${d.accent} 52%, ${d.base} 66%)` :
    d.finish === "glitter" ? `radial-gradient(${d.accent} 1px, transparent 1.5px) 0 0/5px 5px, radial-gradient(#fff 1px, transparent 1.5px) 2px 3px/6px 6px, ${d.base}` :
    d.base;
  return (
    <span className="relative block h-11 w-7 overflow-hidden rounded-t-[14px] rounded-b-[9px] shadow-md ring-1 ring-black/10" style={{ background: bg }}>
      {d.finish !== "matte" && <span className="absolute left-1.5 top-2 h-5 w-[3px] rounded-full bg-white/45 blur-[0.5px]" />}
    </span>
  );
}
