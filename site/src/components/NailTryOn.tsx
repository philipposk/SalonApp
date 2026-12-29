"use client";
import { inApp, sharePicture } from "@/lib/app";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { artColours, nailArts, nailCharms, nailDesigns, nailLengths, nailShapes, type NailArt, type NailCharm, type NailDesign, type NailLength, type NailLook, type NailShape } from "@/lib/tryon";
import type { Hint, NailEngine } from "@/lib/nailEngine";
import type { tryOnCfg } from "@/lib/types";
import { loadImage } from "./PhotoPicker";
import { CameraIcon, CloseIcon, HandIcon } from "./Icons";
import { useLang, useTryOnT } from "./Lang";
import { nameOf } from "@/lib/tryonText";
import { nailBookingHref } from "@/lib/tryOnBooking";

// Live nail try-on: the camera feed (or a photo) is tracked and painted in the browser by NailEngine.
// Nothing leaves the visitor's phone.

type Mode = "idle" | "camera" | "photo" | "frozen";
type Load = "none" | "loading" | "ready" | "failed";
type Tab = "shade" | "shape" | "art" | "extras";

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const FlipIcon = () => (<svg {...icon}><path d="M4 9a8 8 0 0 1 14.2-3.6L20 7.5M20 4v3.5h-3.5M20 15a8 8 0 0 1-14.2 3.6L4 16.5M4 20v-3.5h3.5" /></svg>);
const PhotoIcon = () => (<svg {...icon}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17 4.6-4.2 3.3 2.9 2.7-2.3 4.4 3.8" /></svg>);

const LightIcon = () => (<svg {...icon}><path d="M7 3h10v5l-3 3v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-9L7 8V3Zm0 5h10m-5 5v2" /></svg>);

type TorchSettings = MediaTrackConstraintSet & { torch: boolean };

function hasTorch(track: MediaStreamTrack | undefined) {
  try {
    if (!track || track.getSettings().facingMode === "user") return false;
    const torch = (track.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean | boolean[] }) | undefined)?.torch;
    return torch === true || (Array.isArray(torch) && torch.includes(true));
  } catch { return false; }
}

async function setTrackLight(track: MediaStreamTrack, torch: boolean) {
  const constraints = track.getConstraints();
  await track.applyConstraints({ ...constraints, advanced: [
    ...(constraints.advanced ?? []).filter((c) => !("torch" in c)), { torch } as TorchSettings,
  ] });
}

export function NailTryOn({ cfg, visible = true }: { cfg: ReturnType<typeof tryOnCfg>; visible?: boolean }) {
  const lang = useLang(); const t = useTryOnT();
  const HINTS: Record<Hint, string> = t.hints;
  const tr = useRef(t); tr.current = t; // newest words for callbacks
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<NailEngine | null>(null);
  const enginePromise = useRef<Promise<NailEngine> | null>(null);
  const lifecycle = useRef(0); // invalidates lazy imports/initialisation on unmount
  const panelVisible = useRef(visible);
  panelVisible.current = visible;
  const streamRef = useRef<MediaStream | null>(null);
  const ticket = useRef(0); // newest start wins
  const torchRequest = useRef<MediaStreamTrack | null>(null);

  const [mode, setMode] = useState<Mode>("idle");
  const [load, setLoad] = useState<Load>("none");
  const [hint, setHint] = useState<Hint>("loading");
  const [design, setDesign] = useState<NailDesign>(nailDesigns[0]);
  const [customBase, setCustomBase] = useState("#a85a79");
  const isCustom = design.id.startsWith("custom-");
  const customLabel = lang === "el" ? "Δικό σου χρώμα" : "Custom colour";
  const pickCustom = (hex: string) => {
    if (!/^#[a-f0-9]{6}$/i.test(hex)) return;
    const base = hex.toLowerCase();
    setCustomBase(base);
    // Only the base polish changes; shape, length, art and charms are independent.
    setDesign({ ...nailDesigns[0], id: `custom-${base.slice(1)}`, base, name: base.toUpperCase(), look: `Glossy polish ${base}` });
  };
  const [beautify, setBeautify] = useState(true);
  const [tab, setTab] = useState<Tab>("shade");
  const [shapeId, setShapeId] = useState<NailShape>("natural");
  const [lengthId, setLengthId] = useState<NailLength>("natural");
  const lengthControlId = useId();
  const [art, setArt] = useState<NailArt>("none");
  const [charm, setCharm] = useState<NailCharm>("none");
  const [colour, setColour] = useState(artColours[0].id);
  const [accent, setAccent] = useState(false);

  // what the salon offers (Admin > Salon info)
  const lengths = nailLengths
    .map((l) => (l.id === "natural" ? l : { ...l, cm: cfg.lengths[l.id] ?? 0 }))
    .filter((l) => l.id === "natural" || l.cm > 0)
    .sort((a, b) => a.cm - b.cm);
  const longest = Math.max(...lengths.map((l) => l.cm));
  const shapes = nailShapes.filter((s) => s.id === "natural" || (!cfg.no_shapes.includes(s.id) && s.min <= longest));
  const arts = nailArts.filter((a) => a.id === "none" || !cfg.no_arts.includes(a.id));
  const charms = nailCharms.filter((c) => c.id === "none" || !cfg.no_charms.includes(c.id));
  const shape = shapes.find((s) => s.id === shapeId) ?? shapes[0];
  const firstAllowedLength = lengths.findIndex((l) => l.cm >= shape.min);
  const lengthIndex = Math.max(firstAllowedLength, lengths.findIndex((l) => l.id === lengthId));
  const length = lengths[lengthIndex] ?? lengths[0];
  const lastLengthIndex = lengths.length - 1;
  const lengthPosition = (index: number) => index / Math.max(1, lastLengthIndex) * 100;
  const formatLength = (cm: number) => cm.toLocaleString(lang === "el" ? "el-GR" : "en-GB");
  const selectedLength = `${length.cm > 0 ? "+" : ""}${formatLength(length.cm)} cm`;
  // Leave the entire scale in place when a shape needs extra length. Shorten
  // only the native input's track so the pointer and thumb match eligible ticks.
  const lengthStart = `calc((100% - 1rem) * ${lengthPosition(firstAllowedLength) / 100})`;
  const pickShape = (s: (typeof shapes)[number]) => {
    setShapeId(s.id);
    // a pointed or coffin tip needs some length to be filed from
    if (length.cm < s.min) setLengthId((lengths.find((l) => l.cm >= s.min) ?? length).id);
  };
  const look: NailLook = { tip: shape.tip, round: shape.round, cm: length.cm, art: arts.some((a) => a.id === art) ? art : "none", charm: charms.some((c) => c.id === charm) ? charm : "none", artColour: (artColours.find((c) => c.id === colour) ?? artColours[0]).hex, accent };
  const lookKey = JSON.stringify(look);
  const nm = (kind: string, o: { id: string; name: string }) => nameOf(t, kind ? `${kind}:${o.id}` : o.id, o.name);
  const dn = isCustom ? `${customLabel} ${design.name}` : nm("", design);
  const tabs: Tab[] = ["shade"];
  if (shapes.length > 1 || lengths.length > 1) tabs.push("shape");
  if (arts.length > 1) tabs.push("art");
  if (charms.length > 1) tabs.push("extras");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [canFlip, setCanFlip] = useState(false);
  const [canLight, setCanLight] = useState(false);
  const [lightOn, setLightOn] = useState(false);
  const [compare, setCompare] = useState(false);
  const [lightBusy, setLightBusy] = useState(false);
  const [lightFailed, setLightFailed] = useState(false);
  const lightLabel = lang === "el" ? "Φως κάμερας" : "Camera light";
  const [mirror, setMirror] = useState(false);
  const [error, setError] = useState("");
  const [canShare, setCanShare] = useState(false);

  useEffect(() => { setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function"); }, []);

  const stopCamera = useCallback((reset = true) => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    torchRequest.current = null;
    if (reset) {
      setCanLight(false); setLightOn(false); setLightBusy(false); setLightFailed(false);
    }
  }, []);

  useEffect(() => () => {
    lifecycle.current++;
    ticket.current++;
    stopCamera(false);
    engineRef.current?.destroy();
    engineRef.current = null;
    enginePromise.current = null;
  }, [stopCamera]);

  // Keep uploaded photos in the studio, but suspend them when not visible.
  useEffect(() => {
    if (!visible) {
      engineRef.current?.stop();
      if (mode === "camera") { // a captured picture stays: its camera is already off
        ticket.current++;
        stopCamera(); setMode("idle");
      }
    } else if (mode === "photo" && !document.hidden) engineRef.current?.start();
  }, [visible, mode, stopCamera]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        engineRef.current?.stop();
        if (mode === "camera") { // a captured picture stays: its camera is already off
          ticket.current++;
          stopCamera(); setMode("idle");
        }
      } else if (visible && mode === "photo") engineRef.current?.start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [visible, mode, stopCamera]);

  const getEngine = useCallback(() => {
    if (!enginePromise.current) {
      const session = lifecycle.current;
      setLoad("loading");
      enginePromise.current = (async () => {
        const { NailEngine } = await import("@/lib/nailEngine");
        if (lifecycle.current !== session || !canvasRef.current) throw new Error("Nail studio closed.");
        const e = new NailEngine(canvasRef.current, setHint, (message) => setError(message));
        try {
          await e.init();
          if (lifecycle.current !== session) throw new Error("Nail studio closed.");
        } catch (error) {
          e.destroy();
          throw error;
        }
        engineRef.current = e;
        if (process.env.NODE_ENV !== "production") (window as unknown as { __nails?: NailEngine }).__nails = e;
        setLoad("ready");
        return e;
      })();
      enginePromise.current.catch(() => {
        if (lifecycle.current === session) { enginePromise.current = null; setLoad("failed"); }
      });
    }
    return enginePromise.current;
  }, []);

  useEffect(() => { engineRef.current?.setDesign(design); }, [design, load]);
  useEffect(() => { engineRef.current?.setLook(look); }, [lookKey, load]);
  // the salon decides: always on, off, or the visitor's choice; and how strong
  const retouch = cfg.beautify === "on" || (cfg.beautify === "user" && beautify) ? cfg.level / 100 : 0;
  useEffect(() => { engineRef.current?.setBeautify(retouch); engineRef.current?.setAnimated(cfg.animated && retouch > 0); }, [retouch, cfg.animated, load]);

  const startCamera = useCallback(async (want: "environment" | "user") => {
    const id = ++ticket.current;
    setError(""); setHint("loading"); setCompare(false);
    if (!navigator.mediaDevices?.getUserMedia) { setError(tr.current.errNoCamera); return; }
    engineRef.current?.stop(); stopCamera();
    setMode("camera");
    const enginePending = getEngine(); // model download starts while the visitor answers the permission prompt
    enginePending.catch(() => {});
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: want }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
      if (id !== ticket.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];
      const settings = videoTrack?.getSettings() || {};
      const selfie = settings.facingMode ? settings.facingMode === "user" : true; // laptops report nothing: treat as a mirror
      setMirror(selfie); setFacing(selfie ? "user" : "environment");
      navigator.mediaDevices.enumerateDevices().then((d) => setCanFlip(d.filter((x) => x.kind === "videoinput").length > 1)).catch(() => {});
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      if (id !== ticket.current) return;
      setCanLight(hasTorch(videoTrack));
      const e = await enginePending;
      if (id !== ticket.current) return;
      e.setSource(v, selfie); e.setCompare(false); e.start();
    } catch (err) {
      if (id !== ticket.current) return;
      stopCamera(); setMode("idle");
      const name = err instanceof DOMException ? err.name : "";
      setError(name === "NotAllowedError" ? tr.current.errBlocked
        : name === "NotFoundError" || name === "OverconstrainedError" ? tr.current.errNotFound
        : tr.current.errStart);
    }
  }, [getEngine, stopCamera]);

  const onPhoto = useCallback(async (file?: File | null) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    const id = ++ticket.current;
    setError(""); setHint("loading"); setCompare(false);
    try {
      const photo = await loadImage(file, 1600);
      if (id !== ticket.current) return;
      engineRef.current?.stop(); stopCamera();
      setMode("photo"); setMirror(false);
      const e = await getEngine();
      if (id !== ticket.current) return;
      e.setSource(photo, false); e.setCompare(false);
      if (panelVisible.current && !document.hidden) e.start();
    } catch (err) {
      if (id !== ticket.current) return;
      setError(tr.current.errPhoto);
    }
  }, [getEngine, stopCamera]);

  const close = () => { ticket.current++; engineRef.current?.stop(); stopCamera(); setMode("idle"); setError(""); setCompare(false); };
  const toggleLight = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || track.readyState !== "live" || !canLight || torchRequest.current) return;
    const next = !lightOn;
    torchRequest.current = track;
    setLightBusy(true); setLightFailed(false);
    try {
      await setTrackLight(track, next);
      if (torchRequest.current === track) setLightOn(next);
    } catch { if (torchRequest.current === track) setLightFailed(true); }
    finally {
      if (torchRequest.current === track) {
        torchRequest.current = null;
        setLightBusy(false);
      }
    }
  };

  const freeze = () => {
    if (torchRequest.current) return;
    engineRef.current?.stop();
    stopCamera(); // The frozen frame is already in the engine, so no camera or LED stays on.
    setMode("frozen");
  };
  const unfreeze = () => { void startCamera(facing); };

  useEffect(() => {
    const engine = engineRef.current;
    engine?.setCompare(compare);
    if (mode === "frozen") engine?.redrawSnapshot();
  }, [compare, mode, design, lookKey, retouch, load]);

  const save = async (share: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    // Export the design even when previewing the original.
    engine.setCompare(false); engine.redrawSnapshot();
    const blob = await engine.snapshot("image/png");
    engine.setCompare(compare);
    if (mode === "frozen") engine.redrawSnapshot();
    if (!blob) return;
    const name = `emily-nails-${design.id}.png`;
    const file = new File([blob], name, { type: "image/png" });
    if (inApp()) { const url = URL.createObjectURL(blob); await sharePicture(url, name).catch(() => {}); URL.revokeObjectURL(url); return; }
    if (share && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: t.shareTitle(dn) }); return; } catch { return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };


  const active = mode !== "idle";
  const live = mode === "camera";
  const waiting = active && load !== "ready";
  const message = load === "failed" ? "" : waiting ? HINTS.loading : mode === "frozen" ? "" : HINTS[hint];
  const chip = "min-h-11 rounded-full border px-4 text-sm transition";
  const chipOn = "border-accent bg-accent text-accent-ink", chipOff = "border-line bg-surface hover:border-accent";
  const round = "grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.08fr_1fr] lg:gap-8 [&>*]:min-w-0">
      <div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
        <div className={`relative mx-auto w-full overflow-hidden rounded-[1.65rem] border border-line shadow-sm ${active ? "h-[clamp(16rem,48svh,32rem)] bg-black sm:h-[clamp(23rem,57svh,38rem)]" : "min-h-52 bg-gradient-to-br from-surface to-soft sm:min-h-64"}`}>
          {/* raw camera shows until the painted view is ready */}
          <video ref={videoRef} playsInline muted className={`absolute inset-0 h-full w-full object-cover ${live && load !== "ready" ? "" : "invisible"} ${mirror ? "-scale-x-100" : ""}`} />
          <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${mode === "photo" ? "object-contain" : "object-cover"} ${active && load === "ready" ? "" : "invisible"}`} data-nails aria-label={t.canvasAlt(dn)} />

          {!active && (
            <div className="absolute inset-0 grid place-items-center p-4 text-center sm:p-8">
              <div>
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-soft text-accent" aria-hidden><HandIcon size={28} /></div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => startCamera(facing)} aria-label={t.startCamera} className="btn-primary min-h-11 gap-2"><CameraIcon size={17} />{lang === "el" ? "Ζωντανά" : "Live"}</button>
                  <button type="button" data-studio-add-photo onClick={() => fileRef.current?.click()} aria-label={t.usePhoto} className="btn-ghost min-h-11 gap-2"><PhotoIcon />{lang === "el" ? "Φωτογραφία" : "Photo"}</button>
                </div>
              </div>
            </div>
          )}

          {live && lightFailed && <p role="status" className="absolute inset-x-16 top-20 rounded-full bg-black/70 px-3 py-2 text-center text-xs text-white">
            {lang === "el" ? "Δεν ήταν δυνατή η αλλαγή του φωτός." : "Couldn’t change the camera light."}
          </p>}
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
                <p className="text-sm">{t.loadFail}</p>
                <button onClick={() => (mode === "photo" ? close() : startCamera(facing))} className="btn-primary mt-4">{t.tryAgain}</button>
              </div>
            </div>
          )}

          {active && (
            <>
              <button onClick={close} className={`${round} absolute right-3 top-3`} aria-label={lang === "el" ? "Κλείσιμο κάμερας ή φωτογραφίας" : "Close camera or photo"}><CloseIcon size={20} /></button>
              {live && (canFlip || canLight) && (
                <div className="absolute left-3 top-3 grid gap-2">
                  {canFlip && <button type="button" onClick={() => startCamera(facing === "user" ? "environment" : "user")} className={round} aria-label={t.switchCamera}><FlipIcon /></button>}
                  {canLight && <button type="button" onClick={toggleLight} disabled={lightBusy} aria-pressed={lightOn}
                    aria-label={lightLabel} title={lightLabel}
                    className={`${round} disabled:opacity-70 ${lightOn ? "!bg-white !text-black" : ""}`}><LightIcon /></button>}
                </div>
              )}
              {load === "ready" && (
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/45 to-transparent p-4 pt-10">
                  <button type="button" onClick={() => setCompare(!compare)} aria-pressed={compare} className="min-h-11 select-none rounded-full bg-black/55 px-3.5 py-2 text-xs text-white backdrop-blur">
                    {compare ? (lang === "el" ? "Μετά" : "After") : (lang === "el" ? "Πριν" : "Before")}
                  </button>
                  {live && <button onClick={freeze} disabled={lightBusy} className="grid h-16 w-16 place-items-center rounded-full border-4 border-white/90 bg-white/25 backdrop-blur transition active:scale-95" aria-label={t.takePicture}><span className="h-11 w-11 rounded-full bg-white" /></button>}
                  <button onClick={() => fileRef.current?.click()} className={round} aria-label={t.usePhoto}><PhotoIcon /></button>
                </div>
              )}
            </>
          )}
        </div>

        {(mode === "frozen" || mode === "photo") && load === "ready" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canShare && <button onClick={() => save(true)} className="btn-primary !py-2">{t.share}</button>}
            <button onClick={() => save(false)} className={canShare ? "btn-ghost !py-2" : "btn-primary !py-2"}>{t.save}</button>
            {mode === "frozen" ? <button onClick={unfreeze} disabled={lightBusy} className="btn-ghost !py-2">{t.backToCamera}</button> : <button onClick={() => startCamera(facing)} className="btn-ghost !py-2">{t.useCamera}</button>}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        {tabs.length > 1 && (
          <div className="mb-4 flex gap-1 rounded-full border border-line bg-surface p-1 text-sm" role="tablist" aria-label={t.tabsLabel}>
            {tabs.map((id) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`min-h-10 flex-1 rounded-full px-2 transition ${tab === id ? "bg-accent font-medium text-accent-ink" : "text-muted hover:text-ink"}`}>{t.tabs[id]}</button>
            ))}
          </div>
        )}
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="text-sm font-semibold">{t.heads[tab]}</div>
        </div>

        {tab === "shade" && (
          <div className="-mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
            <label title={customLabel}
              className={`relative flex w-[4.25rem] shrink-0 snap-start cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 text-center text-[11px] leading-tight focus-within:ring-2 focus-within:ring-accent sm:w-auto ${isCustom ? "border-accent bg-surface ring-4 ring-accent/15" : "border-transparent hover:border-line"}`}>
              <span aria-hidden className="h-10 w-7 rounded-[45%_45%_38%_38%] border border-line" style={{ background: isCustom ? customBase : "conic-gradient(#db8585,#ecdc9d,#a7d6b3,#99bedc,#c5a1d0,#db8585)" }}/>
              <span>{customLabel}</span>
              <input type="color" aria-label={customLabel} data-nail-custom-colour value={customBase}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onInput={(e) => pickCustom(e.currentTarget.value)} onChange={(e) => pickCustom(e.currentTarget.value)} />
            </label>
            {nailDesigns.map((d) => (
              <button key={d.id} onClick={() => setDesign(d)} aria-pressed={design.id === d.id} title={nm("", d)} data-id={d.id}
                className={`flex w-[4.25rem] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl border p-2 text-center text-[11px] leading-tight transition sm:w-auto ${design.id === d.id ? "border-accent bg-surface ring-4 ring-accent/15" : "border-transparent hover:border-line"}`}>
                <NailSwatch d={d} />
                <span className="line-clamp-2 min-h-[2lh]">{nm("", d)}</span>
              </button>
            ))}
          </div>
        )}

        {tab === "shape" && (
          <div className="grid gap-5">
            {shapes.length > 1 && (
              <div className="-mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
                {shapes.map((s) => (
                  <button key={s.id} onClick={() => pickShape(s)} aria-pressed={shape.id === s.id} title={nm("shape", s)} data-id={s.id}
                    className={`flex w-[4.5rem] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl border p-2 text-center text-[11px] leading-tight transition sm:w-auto ${shape.id === s.id ? "border-accent bg-surface ring-4 ring-accent/15" : "border-transparent hover:border-line"}`}>
                    <ShapeIcon tip={s.tip} round={s.round} fill={design.base} />
                    <span>{nm("shape", s)}</span>
                  </button>
                ))}
              </div>
            )}
            {lengths.length > 1 && (
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={lengthControlId} className="text-xs font-medium text-muted">{t.length}</label>
                  <span className="text-xs font-semibold tabular-nums text-ink">{selectedLength}</span>
                </div>
                <div data-nail-length-ruler className="mt-1 rounded-xl border border-line bg-surface px-4">
                  <div className="relative h-12">
                    {/* The range's 1rem thumb sits half a thumb in from either end. */}
                    <div className="pointer-events-none absolute inset-x-2 top-0 h-full" aria-hidden="true">
                      <div className="absolute inset-x-0 top-[15px] h-0.5 rounded-full bg-muted/40" />
                      <div className="absolute top-[15px] h-0.5 rounded-full bg-accent"
                        style={{ left: `${lengthPosition(firstAllowedLength)}%`, width: `${lengthPosition(lengthIndex - firstAllowedLength)}%` }} />
                      {lengths.map((stop, index) => (
                        <span key={stop.id} className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                          style={{ left: `${lengthPosition(index)}%` }}>
                          <span className={index === lengthIndex ? "mt-1.5 h-[19px] w-0.5 rounded-full bg-accent" :
                            `mt-2.5 h-[11px] w-px rounded-full bg-muted ${index < firstAllowedLength ? "opacity-35" : ""}`} />
                          <span className={`mt-1 text-[11px] tabular-nums ${index === lengthIndex ? "font-bold text-accent" : index < firstAllowedLength ? "text-muted/45" : "text-muted"}`}>
                            {formatLength(stop.cm)}
                          </span>
                        </span>
                      ))}
                    </div>
                    <input id={lengthControlId} type="range" min={firstAllowedLength} max={lastLengthIndex}
                      step={1} value={lengthIndex} disabled={firstAllowedLength === lastLengthIndex}
                      aria-valuetext={length.cm === 0 ? `${nm("length", length)}, ${selectedLength}` : selectedLength}
                      aria-describedby={shape.min > 0 ? `${lengthControlId}-minimum` : undefined}
                      onChange={(event) => {
                        const next = lengths[event.currentTarget.valueAsNumber];
                        if (next && next.cm >= shape.min) setLengthId(next.id);
                      }}
                      style={{ width: `calc(100% - ${lengthStart})` }}
                      className="nail-length-range absolute right-0 top-0 m-0 h-12 cursor-pointer rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default" />
                  </div>
                </div>
                {shape.min > 0 && <p id={`${lengthControlId}-minimum`} className="mt-2 text-xs text-muted">{t.needsLength(nm("shape", shape))}</p>}
              </div>
            )}
          </div>
        )}

        {(tab === "art" || tab === "extras") && (
          <div className="grid gap-5">
            <div className="flex flex-wrap gap-2">
              {tab === "art"
                ? arts.map((a) => <button key={a.id} type="button" onClick={() => setArt(a.id)} aria-pressed={look.art === a.id}
                  aria-label={nm("art", a)} title={nm("art", a)} data-id={a.id}
                  className={`grid h-14 w-12 place-items-center rounded-lg border transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${look.art === a.id ? "border-accent bg-surface ring-2 ring-accent/20" : "border-transparent hover:border-line"}`}>
                  <ArtSwatch art={a.id} ink={look.artColour} darkInk={colour === "black" || colour === "red"} />
                </button>)
                : charms.map((c) => <button key={c.id} type="button" onClick={() => setCharm(c.id)} aria-pressed={look.charm === c.id}
                  aria-label={nm("charm",c)} title={nm("charm",c)} data-id={c.id}
                  className={`grid h-14 w-12 place-items-center rounded-lg border transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${look.charm===c.id?"border-accent bg-surface ring-2 ring-accent/20":"border-transparent hover:border-line"}`}>
                  <CharmSwatch charm={c.id}/>
                </button>)}
            </div>
            {tab === "art" && look.art !== "none" && (
              <div>
                <div className="mb-2 text-xs font-medium text-muted">{t.colour}</div>
                <div className="flex flex-wrap gap-2.5">
                  {artColours.map((c) => (
                    <button key={c.id} onClick={() => setColour(c.id)} aria-pressed={colour === c.id} aria-label={nm("colour", c)} title={nm("colour", c)}
                      className={`h-11 w-11 rounded-full border border-black/15 transition ${colour === c.id ? "ring-4 ring-accent/40" : ""}`} style={{ background: c.hex }} />
                  ))}
                </div>
              </div>
            )}
            {(look.art !== "none" || look.charm !== "none") && (
              <div className="flex gap-2">
                <button onClick={() => setAccent(false)} aria-pressed={!accent} className={`${chip} ${!accent ? chipOn : chipOff}`}>{t.everyNail}</button>
                <button onClick={() => setAccent(true)} aria-pressed={accent} className={`${chip} ${accent ? chipOn : chipOff}`}>{t.ringOnly}</button>
              </div>
            )}
          </div>
        )}

        {cfg.beautify === "user" && <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <span><span className="font-medium">{t.beautify}</span><span className="block text-xs text-muted">{t.beautifySub}</span></span>
          <input type="checkbox" checked={beautify} onChange={(e) => setBeautify(e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent))]" />
        </label>}

        <div className="mt-4 flex justify-end">
          <Link className="btn-primary w-full justify-center sm:w-auto" href={nailBookingHref(
            length.cm > 0 ? "acrylic-nails" : design.service,
            { design: design.id, shape: shape.id, length: length.id, art: look.art, charm: look.charm, artColour: colour, accent },
          )}>{t.book}</Link>
        </div>
      </div>
    </div>
  );
}

/** Lightweight relief references; actual highlights come from the hand image. */
function CharmSwatch({charm}:{charm:NailCharm}){
 const shine=useId();
 const shell="M14 35C12 28 3 19 5 13C6 8 10 5 14 5C18 5 22 8 23 13C25 19 16 28 14 35Z";
 const petal=charm==="lilac-flower"?"#B6A1DA":"#E68FA9";
 const shade=charm==="lilac-flower"?"#77618E":"#935870";
 return <svg width="30" height="46" viewBox="0 0 28 44" aria-hidden="true" focusable="false">
  <defs><radialGradient id={shine} cx=".3" cy=".24" r=".75"><stop stopColor="#FFF"/><stop offset="1" stopColor="#9E83A0"/></radialGradient></defs>
  <rect x="3" y="2" width="22" height="40" rx="9" fill="#EEE5E4" stroke="#E8DADB"/>
  {charm==="none" && <path d="M8 27l12-10" stroke="#8E7C80"/>}
  {charm==="gems" && <g fill={`url(#${shine})`} stroke="#7D7893" strokeWidth=".7"><path d="M14 13l6 7-6 7-6-7zM7 25l3 3-3 3-3-3zM21 25l3 3-3 3-3-3z"/></g>}
  {charm==="pearls" && <g fill={`url(#${shine})`} stroke="#9E8596" strokeWidth=".5"><circle cx="14" cy="14" r="3.1"/><circle cx="14" cy="23" r="3.1"/><circle cx="14" cy="32" r="3.1"/></g>}
  {charm==="drops" && <g fill={`url(#${shine})`} fillOpacity=".53" stroke="#AD8E9B" strokeWidth=".45"><circle cx="10" cy="13" r="2"/><circle cx="18" cy="21" r="3.5"/><circle cx="10" cy="28" r="2.7"/></g>}
  {charm==="bows" && <g stroke="#975970" strokeWidth=".6" strokeLinejoin="round"><path fill="#E397AC" d="M14 21C9 14 5 15 5 19C5 23 9 23 14 21C19 14 23 15 23 19C23 23 19 23 14 21Z"/><path fill="#CA7D99" d="M13 21l-5 9 5-2 2-7 5 8-5-2-2-6Z"/><circle fill="#F2B1C2" cx="14" cy="21" r="2.1"/></g>}
  {(charm==="raised-flower"||charm==="lilac-flower")&&<g><g fill={petal} stroke={shade} strokeWidth=".5">
   {[0,72,144,216,288].map(deg=><ellipse key={deg} cx="14" cy="16.5" rx="3" ry="5.4" transform={`rotate(${deg} 14 21)`}/>)}
  </g><circle cx="14" cy="21" r="2.7" fill="#E9CA8F" stroke="#A28054" strokeWidth=".5"/></g>}
  {charm==="shell" && <g><path d={shell} fill="#E9D1C0" stroke="#AE9694" strokeWidth=".65"/><path d="M14 33Q12 21 7 15M14 33Q12 19 11 10M14 34V8M14 33Q16 19 17 10M14 33Q16 21 21 15" fill="none" stroke="#FCF4EA" strokeWidth="1.15" strokeLinecap="round"/></g>}
 </svg>;
}

/** The nail engine uses WebGL; these lightweight SVGs mirror its motif choices. */
function ArtSwatch({ art, ink, darkInk }: { art: NailArt; ink: string; darkInk: boolean }) {
  const clip = useId();
  const nail = "M3 15C3 7 8 3 14 3s11 4 11 12v18c0 5-4 8-11 8S3 38 3 33Z";
  const heart = "M0 5C-3 3-7 0-7-3s4-5 7-1c3-4 7-2 7 1s-4 6-7 8Z";
  const spark = "M0-6 1.5-1.5 5 0 1.5 1.5 0 6-1.5 1.5-5 0-1.5-1.5Z";
  return (
    <svg width="30" height="46" viewBox="0 0 28 44" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><path d={nail} /></clipPath></defs>
      <path d={nail} fill={darkInk ? "#edbcc7" : "#805064"} stroke="rgba(0,0,0,.2)" />
      <g fill={ink} clipPath={`url(#${clip})`}>
        {art === "french" && <path d="M1 0h26v12C20 19 8 19 1 12Z" />}
        {art === "dots" && [8, 15, 22, 29, 36].map((y, i) => <g key={y}>{(i % 2 ? [6, 14, 22] : [10, 18]).map((x) => <circle key={x} cx={x} cy={y} r={1.6} />)}</g>)}
        {art === "hearts" && <><path d={heart} transform="translate(14 24)" /><path d={heart} transform="translate(19 13) scale(.5)" /></>}
        {art === "lines" && <path d="M1 19l26 11M1 23l26 11M1 14l26 11" fill="none" stroke={ink} strokeWidth="1.25" />}
        {art === "flowers" && [[16, 20, 1], [10, 30, .68]].map(([x, y, scale]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
            {[0, 72, 144, 216, 288].map((angle) => <ellipse key={angle} cx={0} cy={-3} rx={1.7} ry={2.6} transform={`rotate(${angle})`} />)}
            <circle r={1.65} fill="#edb833" />
          </g>
        ))}
        {art === "stars" && <><path d={spark} transform="translate(13 23)" /><path d={spark} transform="translate(20 13) scale(.48)" /><path d={spark} transform="translate(9 33) scale(.52)" /></>}
      </g>
      <path d="M8 16v13" stroke="white" opacity=".27" strokeLinecap="round" />
    </svg>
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

/** A little outline of a filed nail: tip width and corner roundness as in nailShapes. */
function ShapeIcon({ tip, round, fill }: { tip: number; round: number; fill: string }) {
  const own = tip === 0, top = own ? 13 : 3, tw = 9 * (own ? 0.9 : tip), r = Math.min(tw, own ? 7 : round * tw + 0.6);
  const d = `M3 37 Q3 41 12 41 Q21 41 21 37 L21 20 L${12 + tw} ${top + r} Q${12 + tw} ${top} ${12 + tw - r} ${top} L${12 - tw + r} ${top} Q${12 - tw} ${top} ${12 - tw} ${top + r} L3 20 Z`;
  return (<svg width="28" height="44" viewBox="0 0 24 44" aria-hidden><path d={d} fill={fill} stroke="rgba(0,0,0,.18)" strokeWidth="1" /><path d="M8 34 V22" stroke="rgba(255,255,255,.5)" strokeWidth="2" strokeLinecap="round" /></svg>);
}
