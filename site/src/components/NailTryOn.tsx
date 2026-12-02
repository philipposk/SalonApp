"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { nailDesigns, type NailDesign, type NailShape } from "@/lib/tryon";
import { PhotoPicker, loadImage } from "./PhotoPicker";

const MODEL_LOCAL = "/mediapipe/hand_landmarker.task";
const MODEL_REMOTE = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// fingertip, previous joint, and how wide/long the nail is relative to that bone
const FINGERS = [
  { tip: 4, joint: 3, w: 0.66, l: 0.66, at: 0.58 }, // thumb
  { tip: 8, joint: 7, w: 0.64, l: 0.84, at: 0.56 },
  { tip: 12, joint: 11, w: 0.64, l: 0.84, at: 0.56 },
  { tip: 16, joint: 15, w: 0.64, l: 0.84, at: 0.56 },
  { tip: 20, joint: 19, w: 0.64, l: 0.86, at: 0.56 },
];

type Nail = { x: number; y: number; angle: number; w: number; h: number; seed: number };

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

function nailsFromHands(hands: NormalizedLandmark[][], W: number, H: number): Nail[] {
  const nails: Nail[] = [];
  hands.forEach((lm, hi) => {
    const P = (i: number) => ({ x: lm[i].x * W, y: lm[i].y * H });
    FINGERS.forEach((f, fi) => {
      const t = P(f.tip), j = P(f.joint);
      const dx = t.x - j.x, dy = t.y - j.y;
      const L = Math.hypot(dx, dy);
      if (L < 4) return;
      nails.push({
        x: j.x + dx * f.at, y: j.y + dy * f.at,
        angle: Math.atan2(dy, dx) - Math.PI / 2,
        w: L * f.w, h: L * f.l, seed: hi * 10 + fi + 1,
      });
    });
  });
  return nails;
}

function nailPath(ctx: CanvasRenderingContext2D, w: number, h: number, shape: NailShape) {
  // local space: x across the nail (-w/2..w/2), y from cuticle (-h/2) to free edge (+h/2)
  const a = w / 2, b = h / 2;
  ctx.beginPath();
  ctx.moveTo(-a, -b * 0.35);
  // cuticle: gentle curve
  ctx.bezierCurveTo(-a, -b * 1.05, a, -b * 1.05, a, -b * 0.35);
  if (shape === "square") {
    ctx.lineTo(a, b - a * 0.35);
    ctx.quadraticCurveTo(a, b, a - a * 0.35, b);
    ctx.lineTo(-a + a * 0.35, b);
    ctx.quadraticCurveTo(-a, b, -a, b - a * 0.35);
  } else if (shape === "almond") {
    ctx.bezierCurveTo(a, b * 0.55, a * 0.35, b * 1.05, 0, b * 1.25);
    ctx.bezierCurveTo(-a * 0.35, b * 1.05, -a, b * 0.55, -a, -b * 0.35);
  } else {
    ctx.lineTo(a, b * 0.35);
    ctx.bezierCurveTo(a, b * 1.15, -a, b * 1.15, -a, b * 0.35);
  }
  ctx.closePath();
}

function rand(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function drawNail(ctx: CanvasRenderingContext2D, n: Nail, d: NailDesign, shape: NailShape, scale: number) {
  const w = n.w * scale, h = n.h * scale * (shape === "almond" ? 1.05 : 1);
  ctx.save();
  ctx.translate(n.x, n.y);
  ctx.rotate(n.angle);
  // soft contact shadow
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.28)";
  ctx.shadowBlur = Math.max(2, w * 0.12);
  ctx.shadowOffsetY = w * 0.03;
  nailPath(ctx, w, h, shape);
  ctx.fillStyle = d.base;
  ctx.fill();
  ctx.restore();

  nailPath(ctx, w, h, shape);
  ctx.save();
  ctx.clip();
  const top = -h / 2, bot = h / 2 * (shape === "almond" ? 1.25 : 1.1);

  if (d.finish === "ombre" || d.finish === "french") {
    if (d.finish === "ombre") {
      const g = ctx.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, d.base); g.addColorStop(0.45, d.base); g.addColorStop(1, d.accent!);
      ctx.fillStyle = g; ctx.fillRect(-w, top, w * 2, bot - top);
    } else {
      ctx.fillStyle = d.accent!;
      ctx.beginPath();
      const s = h * 0.2;
      ctx.moveTo(-w, bot);
      ctx.lineTo(-w / 2, h * 0.08);
      ctx.quadraticCurveTo(0, h * 0.08 + s, w / 2, h * 0.08);
      ctx.lineTo(w, bot);
      ctx.closePath();
      ctx.fill();
    }
  } else if (d.finish === "chrome") {
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, "#7c818a"); g.addColorStop(0.22, "#f4f6f8"); g.addColorStop(0.45, "#a3a8b0");
    g.addColorStop(0.7, "#ffffff"); g.addColorStop(1, "#6f747c");
    ctx.fillStyle = g; ctx.fillRect(-w, top, w * 2, bot - top);
  } else if (d.finish === "cateye") {
    const g = ctx.createLinearGradient(-w / 2, top, w / 2, bot);
    g.addColorStop(0, d.base); g.addColorStop(0.42, d.base); g.addColorStop(0.55, d.accent!);
    g.addColorStop(0.68, d.base); g.addColorStop(1, d.base);
    ctx.fillStyle = g; ctx.fillRect(-w, top, w * 2, bot - top);
  } else if (d.finish === "glitter") {
    const r = rand(n.seed);
    const count = Math.round(w * h * 0.12);
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = r() > 0.5 ? d.accent! : (r() > 0.5 ? "#ffffff" : "#a8802f");
      ctx.globalAlpha = 0.5 + r() * 0.5;
      const sz = Math.max(0.6, w * (0.02 + r() * 0.04));
      ctx.fillRect((r() - 0.5) * w, top + r() * (bot - top), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // depth: darker towards the sides
  const side = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  side.addColorStop(0, "rgba(0,0,0,.22)"); side.addColorStop(0.25, "rgba(0,0,0,0)");
  side.addColorStop(0.75, "rgba(0,0,0,0)"); side.addColorStop(1, "rgba(0,0,0,.22)");
  ctx.fillStyle = side; ctx.fillRect(-w, top, w * 2, bot - top);

  // gloss highlight
  if (d.finish !== "matte") {
    ctx.globalAlpha = d.finish === "chrome" ? 0.35 : 0.55;
    const hl = ctx.createLinearGradient(-w * 0.3, 0, -w * 0.05, 0);
    hl.addColorStop(0, "rgba(255,255,255,0)"); hl.addColorStop(0.5, "rgba(255,255,255,.9)"); hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.ellipse(-w * 0.17, -h * 0.05, w * 0.09, h * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = "rgba(255,255,255,.06)"; ctx.fillRect(-w, top, w * 2, bot - top);
  }
  ctx.restore();

  // thin edge
  nailPath(ctx, w, h, shape);
  ctx.lineWidth = Math.max(0.6, w * 0.025);
  ctx.strokeStyle = "rgba(60,20,20,.25)";
  ctx.stroke();
  ctx.restore();
}

export function NailTryOn() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLCanvasElement | null>(null);
  const [nails, setNails] = useState<Nail[]>([]);
  const [design, setDesign] = useState<NailDesign>(nailDesigns[0]);
  const [shape, setShape] = useState<NailShape>("round");
  const [scale, setScale] = useState(1);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "nohand" | "error">("idle");
  const [error, setError] = useState("");

  // warm up the detector as soon as the tab opens
  useEffect(() => { getDetector().catch(() => {}); }, []);

  const uploadId = useRef(0);
  const onFile = useCallback(async (file: File) => {
    const id = ++uploadId.current; // ignore slower, older uploads
    setStatus("loading"); setError(""); setNails([]);
    try {
      const c = await loadImage(file, 1400);
      if (id !== uploadId.current) return;
      setImg(c);
      const det = await getDetector();
      if (id !== uploadId.current) return;
      const res = det.detect(c);
      const nails = nailsFromHands(res.landmarks, c.width, c.height);
      setNails(nails);
      setStatus(nails.length ? "ready" : "nohand");
    } catch (e) {
      if (id !== uploadId.current) return;
      setError(e instanceof Error ? e.message : "Something went wrong."); setStatus("error");
    }
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !img) return;
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    nails.forEach((n) => drawNail(ctx, n, design, shape, scale));
  }, [img, nails, design, shape, scale]);

  const save = () => {
    const cv = canvasRef.current; if (!cv) return;
    const a = document.createElement("a");
    a.download = `emily-nails-${design.id}.jpg`;
    a.href = cv.toDataURL("image/jpeg", 0.92);
    a.click();
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
      <div>
        {!img ? (
          <PhotoPicker onFile={onFile} title="Add a photo of your hand" tip="Back of the hand, fingers relaxed and slightly apart, good light. Your photo stays on your phone: nothing is uploaded." />
        ) : (
          <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
            <canvas ref={canvasRef} className="mx-auto block h-auto max-h-[70vh] w-auto max-w-full" aria-label={`Your hand with ${design.name} nails`} />
            {status === "loading" && <Overlay>Finding your nails…</Overlay>}
          </div>
        )}
        {img && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PhotoPicker compact onFile={onFile} title="New photo" />
            {status === "ready" && <button onClick={save} className="btn-ghost !py-2">Save picture</button>}
          </div>
        )}
        {status === "nohand" && <p className="mt-3 text-sm text-accent">We couldn&apos;t spot a hand in that photo. Try the back of your hand, closer to the camera, on a plain background.</p>}
        {status === "ready" && <p className="mt-3 text-sm text-muted">Nails look off? Use the size slider, or retake with the back of your hand facing the camera.</p>}
        {status === "error" && <p className="mt-3 text-sm text-accent">{error}</p>}
      </div>

      <div>
        <div className="mb-3 text-sm font-semibold">Pick a design</div>
        <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0">
          {nailDesigns.map((d) => (
            <button key={d.id} onClick={() => setDesign(d)}
              className={`card flex w-24 shrink-0 snap-start flex-col items-center gap-2 p-3 text-center text-xs transition sm:w-auto ${design.id === d.id ? "!border-accent ring-4 ring-accent/15" : "hover:border-accent"}`}>
              <NailSwatch d={d} />
              <span className="leading-tight">{d.name}</span>
            </button>
          ))}
        </div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-sm font-semibold">Shape</div>
            <div className="flex gap-2">
              {(["round", "square", "almond"] as const).map((s) => (
                <button key={s} onClick={() => setShape(s)} className={`chip !px-3.5 !py-1.5 capitalize ${shape === s ? "!border-accent !text-accent" : ""}`}>{s}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <div className="mb-2 text-sm font-semibold">Size</div>
            <input type="range" min={0.7} max={1.4} step={0.02} value={scale} onChange={(e) => setScale(+e.target.value)} className="w-full accent-[rgb(var(--accent))]" />
          </label>
        </div>
        <div className="card mt-6 flex items-center justify-between gap-4 p-5">
          <div>
            <div className="font-display text-xl">Love {design.name.toLowerCase()}?</div>
            <div className="text-sm text-muted">Mention it when you book and we&apos;ll have it ready.</div>
          </div>
          <Link href={`/book?service=${design.service}`} className="btn-primary shrink-0">Book</Link>
        </div>
      </div>
    </div>
  );
}

function NailSwatch({ d }: { d: NailDesign }) {
  const bg =
    d.finish === "french" ? `linear-gradient(180deg, ${d.base} 62%, ${d.accent} 63%)` :
    d.finish === "ombre" ? `linear-gradient(180deg, ${d.base} 30%, ${d.accent})` :
    d.finish === "chrome" ? "linear-gradient(90deg,#7c818a,#f4f6f8 25%,#a3a8b0 50%,#fff 72%,#6f747c)" :
    d.finish === "cateye" ? `linear-gradient(135deg, ${d.base} 40%, ${d.accent} 55%, ${d.base} 70%)` :
    d.finish === "glitter" ? `radial-gradient(${d.accent} 1px, transparent 1.5px) 0 0/5px 5px, radial-gradient(#fff 1px, transparent 1.5px) 2px 3px/6px 6px, ${d.base}` :
    d.base;
  return (
    <span className="relative block h-10 w-7 overflow-hidden rounded-t-[14px] rounded-b-[10px] shadow-md" style={{ background: bg }}>
      {d.finish !== "matte" && <span className="absolute left-1.5 top-1.5 h-5 w-1 rounded-full bg-white/50" />}
    </span>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 grid place-items-center bg-bg/60 text-sm font-medium backdrop-blur-sm">{children}</div>;
}
