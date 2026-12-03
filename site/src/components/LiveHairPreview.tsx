"use client";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_HAIR_FIT, LIVE_HAIR_STYLES, drawLiveHair, faceHairPose, manualHairPose, smoothHairPose,
  type HairFit, type HairPose, type LiveHairStyleId,
} from "@/lib/liveHair";
import { useGreekAddress, useLang } from "./Lang";
import { loadImage } from "./PhotoPicker";

const copy = {
  en: {
    title: "Live style preview",
    note: "Experimental filter. It follows your head but doesn’t remove your hair.",
    camera: "Start camera", stop: "Stop camera", photo: "Choose photo", clear: "Remove photo",
    guides: "Hairstyle", working: "Loading face tracking…", looking: "Look straight ahead in good light.",
    manual: "Face not found. Use the sliders below to fit the style.",
    manualOffline: "Face tracking unavailable. Try a photo and adjust the style manually.",
    manualCamera: "Tracking unavailable. The live overlay is fixed; a photo is easier to adjust.",
    blocked: "Couldn’t open the camera. Check your camera permission or choose a photo.",
    badPhoto: "Couldn’t open this photo. Try a JPG, PNG or screenshot.",
    position: "Adjust fit", x: "Left / right", y: "Up / down", scale: "Size", reset: "Reset fit",
    frame: "Hairstyle overlay preview",
  },
  el: {
    title: "Ζωντανή δοκιμή χτενίσματος",
    note: "Πειραματικό φίλτρο που ακολουθεί το κεφάλι. Δεν αφαιρεί τα μαλλιά.",
    camera: "Άνοιγμα κάμερας", stop: "Κλείσιμο κάμερας", photo: "Επιλογή φωτογραφίας", clear: "Αφαίρεση φωτογραφίας",
    guides: "Χτένισμα", working: "Φόρτωση ανίχνευσης προσώπου…", looking: "Κοιτάξτε ευθεία σε καλό φωτισμό.",
    manual: "Δεν εντοπίστηκε πρόσωπο. Ρυθμίστε την εφαρμογή παρακάτω.",
    manualOffline: "Η ανίχνευση δεν είναι διαθέσιμη. Δοκιμάστε μια φωτογραφία και ρυθμίστε το χτένισμα χειροκίνητα.",
    manualCamera: "Η ανίχνευση δεν είναι διαθέσιμη. Το χτένισμα μένει ακίνητο στην κάμερα. Δοκιμάστε με φωτογραφία.",
    blocked: "Η κάμερα δεν άνοιξε. Ελέγξτε την άδεια της κάμερας ή επιλέξτε φωτογραφία.",
    badPhoto: "Δεν άνοιξε η φωτογραφία. Δοκιμάστε JPG, PNG ή screenshot.",
    position: "Ρύθμιση εφαρμογής", x: "Αριστερά / δεξιά", y: "Πάνω / κάτω", scale: "Μέγεθος", reset: "Επαναφορά ρύθμισης",
    frame: "Προεπισκόπηση χτενίσματος",
  },
};

async function loadTracker(mode: "IMAGE" | "VIDEO"): Promise<FaceLandmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  // Use same-origin, pinned assets copied by the existing build. No CDN fallback.
  // This build copies the SIMD JS/WASM pair only; devices without it still get manual fit.
  return vision.FaceLandmarker.createFromOptions({
    wasmLoaderPath: "/mediapipe/vision_wasm_internal.js", wasmBinaryPath: "/mediapipe/vision_wasm_internal.wasm",
  }, {
    baseOptions: { modelAssetPath: "/models/face-landmarker-v1.task", delegate: "CPU" },
    runningMode: mode,
    numFaces: 1,
    minFaceDetectionConfidence: .55,
    minFacePresenceConfidence: .55,
    minTrackingConfidence: .5,
  });
}

type Message = "working" | "looking" | "manual" | "manualOffline" | "manualCamera" | "blocked" | "badPhoto";
type Visual = "empty" | "photo" | "camera";

export function LiveHairPreview() {
  const lang = useLang();
  const address = useGreekAddress();
  const t = lang === "el" && address === "singular" ? {
    ...copy.el,
    looking: "Κοίταξε ευθεία σε καλό φωτισμό.",
    manual: "Δεν εντοπίστηκε πρόσωπο. Ρύθμισε την εφαρμογή παρακάτω.",
    manualOffline: "Η ανίχνευση δεν είναι διαθέσιμη. Δοκίμασε μια φωτογραφία και ρύθμισε το χτένισμα χειροκίνητα.",
    manualCamera: "Η ανίχνευση δεν είναι διαθέσιμη. Το χτένισμα μένει ακίνητο στην κάμερα. Δοκίμασε με φωτογραφία.",
    blocked: "Η κάμερα δεν άνοιξε. Έλεγξε την άδεια της κάμερας ή επίλεξε φωτογραφία.",
    badPhoto: "Δεν άνοιξε η φωτογραφία. Δοκίμασε JPG, PNG ή screenshot.",
  } : copy[lang];
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const tracker = useRef<FaceLandmarker | null>(null);
  const raf = useRef(0);
  const version = useRef(0);
  const photo = useRef<{ image: HTMLCanvasElement; pose: HairPose | null } | null>(null);
  const selection = useRef<{ style: LiveHairStyleId; fit: HairFit }>({ style: "bob", fit: DEFAULT_HAIR_FIT });
  const [style, setStyle] = useState<LiveHairStyleId>("bob");
  const [fit, setFit] = useState(DEFAULT_HAIR_FIT);
  const [visual, setVisual] = useState<Visual>("empty");
  const [message, setMessage] = useState<Message | null>(null);
  const [ready, setReady] = useState(false);

  function release() {
    version.current++;
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) { video.current.pause(); video.current.srcObject = null; }
    tracker.current?.close();
    tracker.current = null;
    photo.current = null;
  }

  function clear() {
    release();
    setVisual("empty");
    setMessage(null);
    setReady(false);
  }

  function drawPhoto() {
    const source = photo.current;
    const target = canvas.current;
    if (!source || !target) return;
    if (target.width !== source.image.width || target.height !== source.image.height) {
      target.width = source.image.width;
      target.height = source.image.height;
    }
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(source.image, 0, 0);
    drawLiveHair(ctx, selection.current.style, source.pose ?? manualHairPose(target.width, target.height), selection.current.fit);
  }

  useEffect(() => {
    selection.current = { style, fit };
    drawPhoto();
  }, [style, fit]);

  useEffect(() => {
    const stopWhenHidden = (event: Event) => {
      // Only clear live camera activity. An uploaded photo may stay around as the user swaps apps.
      if ((event.type === "pagehide" || document.hidden) && stream.current) clear();
    };
    document.addEventListener("visibilitychange", stopWhenHidden);
    window.addEventListener("pagehide", stopWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      window.removeEventListener("pagehide", stopWhenHidden);
      release();
    };
  }, []);

  async function onFile(file: File) {
    clear();
    const id = version.current;
    setMessage("working");
    let image: HTMLCanvasElement;
    try {
      image = await loadImage(file, 800);
    } catch {
      if (id === version.current) setMessage("badPhoto");
      return;
    }
    if (id !== version.current) return;
    setVisual("photo");
    photo.current = { image, pose: null };
    drawPhoto();
    setReady(true);
    let task: FaceLandmarker | null = null;
    try {
      task = await loadTracker("IMAGE");
      if (id !== version.current) return;
      const pose = faceHairPose(task.detect(image).faceLandmarks[0], image.width, image.height);
      photo.current = { image, pose };
      setMessage(pose ? null : "manual");
      drawPhoto();
    } catch {
      if (id === version.current) setMessage("manualOffline");
    } finally { task?.close(); }
  }

  async function startCamera() {
    clear();
    const id = version.current;
    setVisual("camera");
    setMessage("working");
    try {
      const feed = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 540 } },
      });
      if (id !== version.current || document.hidden) {
        feed.getTracks().forEach(track => track.stop());
        if (id === version.current) clear();
        return;
      }
      stream.current = feed;
      const player = video.current;
      if (!player) throw new Error("Missing camera player");
      player.srcObject = feed;
      await player.play();
      if (id !== version.current) return;
      const target = canvas.current;
      const ctx = target?.getContext("2d", { alpha: false });
      if (!target || !ctx) throw new Error("No 2D canvas");
      let trackUnavailable = false;
      let active = true;
      let status: Message | null = "working";
      let lastTime = -1;
      let lastScan = -Infinity;
      let seenAt = -Infinity;
      let pose: HairPose | null = null;

      function statusTo(next: Message | null) {
        if (next !== status) { status = next; setMessage(next); }
      }

      function frame(now: number) {
        if (id !== version.current || !player || !target || !ctx || !active) return;
        const width = player.videoWidth, height = player.videoHeight;
        if (width && height && player.readyState >= 2 && lastTime !== player.currentTime) {
          lastTime = player.currentTime;
          const downscale = Math.min(1, 800 / Math.max(width, height));
          const w = Math.round(width * downscale), h = Math.round(height * downscale);
          if (target.width !== w || target.height !== h) {
            target.width = w; target.height = h; pose = null;
          }
          // Mirror only the presentation. Landmarks are mirrored explicitly for a true camera fit.
          ctx.setTransform(-1, 0, 0, 1, w, 0);
          ctx.drawImage(player, 0, 0, w, h);
          ctx.setTransform(1, 0, 0, 1, 0, 0);

          if (tracker.current && now - lastScan > 50) {
            lastScan = now;
            try {
              const next = faceHairPose(tracker.current.detectForVideo(player, now).faceLandmarks[0], w, h, true);
              if (next) { pose = smoothHairPose(pose, next); seenAt = now; }
              else if (now - seenAt > 200) pose = null;
              statusTo(pose ? null : "looking");
            } catch {
              tracker.current.close(); tracker.current = null; trackUnavailable = true;
              pose = null;
            }
          }
          if (trackUnavailable) statusTo("manualCamera");
          const overlay = pose ?? (trackUnavailable ? manualHairPose(w, h) : null);
          if (overlay) drawLiveHair(ctx, selection.current.style, overlay, selection.current.fit);
        }
        raf.current = requestAnimationFrame(frame);
      }

      feed.getVideoTracks().forEach(track => track.addEventListener("ended", () => {
        if (id !== version.current) return;
        active = false;
        clear();
        setMessage("blocked");
      }, { once: true }));
      setReady(true);
      raf.current = requestAnimationFrame(frame);
      try {
        const task = await loadTracker("VIDEO");
        if (id !== version.current || !active) { task.close(); return; }
        tracker.current = task;
      } catch {
        if (id === version.current && active) {
          trackUnavailable = true;
          statusTo("manualCamera");
        }
      }
    } catch {
      if (id === version.current) { clear(); setMessage("blocked"); }
    }
  }

  return (
    <section aria-labelledby="live-hair-title" className="space-y-4">
      <div>
        <h2 id="live-hair-title" className="font-display text-2xl">{t.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.note}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr] [&>*]:min-w-0">
        <div>
          <div className="overflow-hidden rounded-xl2 border border-line bg-soft" hidden={!ready}>
            <canvas ref={canvas} role="img" aria-label={t.frame} className="mx-auto block h-auto max-h-[58vh] w-auto max-w-full" />
          </div>
          <video ref={video} playsInline muted aria-hidden="true" className="pointer-events-none absolute h-px w-px opacity-0" />
          <div className="mt-3 flex flex-wrap gap-2">
            {visual !== "camera"
              ? <button type="button" className="btn-primary !py-2" onClick={startCamera}>{t.camera}</button>
              : <button type="button" className="btn-ghost !py-2" onClick={clear}>{t.stop}</button>}
            <input ref={input} type="file" accept="image/*" className="hidden" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void onFile(file);
            }} />
            <button type="button" className="btn-ghost !py-2" onClick={() => input.current?.click()}>{t.photo}</button>
            {visual === "photo" && <button type="button" className="btn-ghost !py-2" onClick={clear}>{t.clear}</button>}
          </div>
          <p role="status" className="mt-1 text-sm text-muted">{message ? t[message] : ""}</p>
        </div>
        <div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t.guides}</legend>
            <div className="flex flex-wrap gap-2">
              {LIVE_HAIR_STYLES.map(wig => (
                <button key={wig.id} type="button" className={style === wig.id ? "btn-primary !py-2" : "btn-ghost !py-2"}
                  aria-pressed={style === wig.id} onClick={() => setStyle(wig.id)}>
                  {wig.style[lang]}
                </button>
              ))}
            </div>
          </fieldset>
          {ready && <details open={message === "manual" || message === "manualOffline" || message === "manualCamera"} className="mt-4 rounded-lg border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium">{t.position}</summary>
            {(["x", "y", "scale"] as const).map(key => (
              <label key={key} className="mt-2 block text-sm">
                {t[key]}
                <input type="range" min={key === "scale" ? 45 : -100} max={key === "scale" ? 175 : 100} value={fit[key]}
                  onChange={event => setFit({ ...fit, [key]: Number(event.target.value) })} className="block w-full accent-accent" />
              </label>
            ))}
            <button type="button" className="btn-ghost mt-2 !py-2" onClick={() => setFit(DEFAULT_HAIR_FIT)}>{t.reset}</button>
          </details>}
        </div>
      </div>
    </section>
  );
}
