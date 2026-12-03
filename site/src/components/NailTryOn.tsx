"use client";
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
  const [beautify, setBeautify] = useState(true);
  const [tab, setTab] = useState<Tab>("shade");
  const [shapeId, setShapeId] = useState<NailShape>("natural");
  const [lengthId, setLengthId] = useState<NailLength>("natural");
  const lengthControlId = useId();
  const lengthRailRef = useRef<HTMLDivElement>(null);
  const lengthScrollTimer = useRef<ReturnType<typeof setTimeout>>();
  const lengthSync = useRef<{ tab: Tab; shapeId: NailShape } | null>(null);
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
  const centerLength = (id: NailLength) => {
    const rail = lengthRailRef.current;
    const stop = rail?.querySelector<HTMLElement>(`[data-length="${id}"]`);
    if (rail && stop) rail.scrollLeft += stop.getBoundingClientRect().left + stop.offsetWidth / 2 -
      rail.getBoundingClientRect().left - rail.clientWidth / 2;
  };
  useEffect(() => {
    // When the shape or tab changes, center the effective selection. Normal
    // swipe updates must not interfere with the browser's own snap scrolling.
    if (lengthSync.current?.tab === tab && lengthSync.current.shapeId === shapeId) return;
    lengthSync.current = { tab, shapeId };
    if (tab === "shape") centerLength(length.id);
  }, [tab, shapeId, length.id]);
  useEffect(() => () => clearTimeout(lengthScrollTimer.current), []);

  const setLengthStop = (index: number) => {
    const next = lengths[Math.max(firstAllowedLength, Math.min(index, lengths.length - 1))];
    setLengthId(next.id);
    centerLength(next.id);
  };
  const pickShape = (s: (typeof shapes)[number]) => {
    setShapeId(s.id);
    // a pointed or coffin tip needs some length to be filed from
    if (length.cm < s.min) setLengthId((lengths.find((l) => l.cm >= s.min) ?? length).id);
  };
  const look: NailLook = { tip: shape.tip, round: shape.round, cm: length.cm, art: arts.some((a) => a.id === art) ? art : "none", charm: charms.some((c) => c.id === charm) ? charm : "none", artColour: (artColours.find((c) => c.id === colour) ?? artColours[0]).hex, accent };
  const lookKey = JSON.stringify(look);
  const nm = (kind: string, o: { id: string; name: string }) => nameOf(t, kind ? `${kind}:${o.id}` : o.id, o.name);
  const dn = nm("", design);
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
      if (mode === "camera" || mode === "frozen") {
        ticket.current++;
        stopCamera(); setMode("idle");
      }
    } else if (mode === "photo" && !document.hidden) engineRef.current?.start();
  }, [visible, mode, stopCamera]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        engineRef.current?.stop();
        if (mode === "camera" || mode === "frozen") {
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
        : err instanceof Error && !name ? err.message : tr.current.errStart);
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
      setError(err instanceof Error ? err.message : tr.current.errPhoto);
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
    const blob = await engine.snapshot();
    engine.setCompare(compare);
    if (mode === "frozen") engine.redrawSnapshot();
    if (!blob) return;
    const name = `emily-nails-${design.id}.jpg`;
    const file = new File([blob], name, { type: "image/jpeg" });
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
                  <button type="button" onClick={() => fileRef.current?.click()} aria-label={t.usePhoto} className="btn-ghost min-h-11 gap-2"><PhotoIcon />{lang === "el" ? "Φωτογραφία" : "Photo"}</button>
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
                  <span id={`${lengthControlId}-label`} className="text-xs font-medium text-muted">{t.length}</span>
                  <span className="text-xs font-medium tabular-nums text-ink">
                    {length.cm === 0 ? nm("length", length) : `+${length.cm.toLocaleString(lang === "el" ? "el-GR" : "en-GB")} cm`}
                  </span>
                </div>
                <div ref={lengthRailRef} role="listbox" aria-labelledby={`${lengthControlId}-label`}
                  aria-activedescendant={`${lengthControlId}-${length.id}`}
                  aria-describedby={shape.min > 0 ? `${lengthControlId}-minimum` : undefined}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    const next = e.key === "ArrowLeft" ? lengthIndex - 1 : e.key === "ArrowRight" ? lengthIndex + 1
                      : e.key === "Home" ? firstAllowedLength : e.key === "End" ? lengths.length - 1 : null;
                    if (next === null) return;
                    e.preventDefault();
                    setLengthStop(next);
                  }}
                  onScroll={() => {
                    clearTimeout(lengthScrollTimer.current);
                    lengthScrollTimer.current = setTimeout(() => {
                      const rail = lengthRailRef.current;
                      if (!rail) return;
                      const bounds = rail.getBoundingClientRect();
                      const center = bounds.left + rail.clientWidth / 2;
                      const stops = Array.from(rail.querySelectorAll<HTMLElement>("[data-length]"));
                      const nearest = stops.reduce<HTMLElement | null>((best, stop) => {
                        const distance = (item: HTMLElement) => Math.abs(item.getBoundingClientRect().left + item.offsetWidth / 2 - center);
                        return !best || distance(stop) < distance(best) ? stop : best;
                      }, null);
                      if (nearest?.dataset.length) setLengthId(nearest.dataset.length as NailLength);
                    }, 120);
                  }}
                  className="my-1 flex min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg border border-line bg-surface [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-scrollbar]:hidden">
                  <div className="w-[calc(50%-2rem)] shrink-0" aria-hidden="true" />
                  {lengths.slice(firstAllowedLength).map((stop, i) => (
                    <div id={`${lengthControlId}-${stop.id}`} role="option" aria-selected={stop.id === length.id} key={stop.id} data-length={stop.id}
                      aria-label={`${nm("length", stop)}, ${stop.cm.toLocaleString(lang === "el" ? "el-GR" : "en-GB")} cm`}
                      onClick={() => setLengthStop(i + firstAllowedLength)}
                      className="flex h-12 w-16 shrink-0 cursor-pointer snap-center select-none flex-col items-center justify-center gap-1 text-[11px] tabular-nums text-muted aria-selected:font-semibold aria-selected:text-accent">
                      <span className={`w-px bg-current ${stop.id === length.id ? "h-3 opacity-100" : "h-2 opacity-50"}`} aria-hidden="true" />
                      <span aria-hidden="true">{stop.cm.toLocaleString(lang === "el" ? "el-GR" : "en-GB")}</span>
                    </div>
                  ))}
                  <div className="w-[calc(50%-2rem)] shrink-0" aria-hidden="true" />
                </div>
                <div aria-hidden="true" className="flex justify-between gap-2 text-xs tabular-nums text-muted">
                  <span>{firstAllowedLength === 0 ? `0 · ${nm("length", lengths[0])}` : `+${lengths[firstAllowedLength].cm.toLocaleString(lang === "el" ? "el-GR" : "en-GB")} cm`}</span>
                  <span>+{longest.toLocaleString(lang === "el" ? "el-GR" : "en-GB")} cm</span>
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
                : charms.map((c) => <button key={c.id} onClick={() => setCharm(c.id)} aria-pressed={look.charm === c.id} data-id={c.id} className={`${chip} ${look.charm === c.id ? chipOn : chipOff}`}>{nm("charm", c)}</button>)}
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
