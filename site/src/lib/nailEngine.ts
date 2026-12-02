// Live nail try-on engine (browser only).
//
// 1. MediaPipe hand landmarks give every fingertip's position, direction and size on each frame.
// 2. A nail segmentation model (YOLOv8-seg, in a worker) finds the real nail outlines. It is slower
//    than the camera, so each outline is stored in its finger's own coordinate frame ("patch") and
//    re-drawn every frame from the newest landmarks. The polish stays locked to the nail in between.
// 3. A WebGL shader paints the polish: it keeps the photo's own light and shadow, adds a curved-surface
//    highlight, and handles the finishes (gloss, matte, chrome, glitter, French, ombre, cat eye).

import type { HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { NailDesign, NailFinish } from "./tryon";

export type Hint = "loading" | "nohand" | "closer" | "farther" | "nonails" | "dark" | "ok";
type Source = HTMLVideoElement | HTMLCanvasElement;

const MODEL_LOCAL = "/mediapipe/hand_landmarker.task";
const MODEL_REMOTE = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const TIPS = [4, 8, 12, 16, 20], DIPS = [3, 7, 11, 15, 19], PIPS = [2, 6, 10, 14, 18];
const SEG = 640; // model input
// canonical nail patch: p runs along the finger (in bone lengths, 0 = fingertip landmark), q across it
const PW = 224, PH = 140, P0 = -1.7, P1 = 1.5, Q0 = -1, Q1 = 1;
const SLOTS = 15; // 10 tracked fingers + up to 5 untracked nails in a photo
const FINISH: Record<NailFinish, number> = { gloss: 0, matte: 1, chrome: 2, glitter: 3, french: 4, ombre: 5, cateye: 6 };

type Frame = { ox: number; oy: number; ax: number; ay: number; bx: number; by: number }; // origin, along axis, across axis (px)
type Pt = { x: number; y: number; z: number };
type Finger = {
  frame: Frame | null;
  acc: HTMLCanvasElement; // accumulated nail mask (alpha) in patch space
  patch: HTMLCanvasElement; // mask + nail-relative coordinates, ready to draw
  has: boolean; miss: number; fade: number; width: number;
};
type Hand = { id: number; pts: Pt[]; raw: Pt[]; seen: number; fingers: Finger[]; fast: number };
type Pending = { id: number; frames: (Frame | null)[]; cx: number; cy: number; size: number };

function mk(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

function frameOf(p: Pt[], f: number, prevWidth: number): { frame: Frame; width: number } | null {
  const t = p[TIPS[f]], d = p[DIPS[f]];
  const dx = t.x - d.x, dy = t.y - d.y, len2 = Math.hypot(dx, dy);
  if (len2 < 2) return null;
  const len3 = Math.hypot(dx, dy, t.z - d.z);
  // the bone is rigid: its true length changes slowly, so smooth it hard to keep the nail width steady
  const width = prevWidth ? prevWidth + (len3 - prevWidth) * 0.25 : len3;
  const along = Math.max(len2, width * 0.4);
  const ux = dx / len2, uy = dy / len2;
  return { frame: { ox: t.x, oy: t.y, ax: ux * along, ay: uy * along, bx: -uy * width, by: ux * width }, width };
}

function convexHull(p: [number, number][]): [number, number][] {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const q of s) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (let i = s.length - 1; i >= 0; i--) { const q = s[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}


// patch pixel -> source pixel
function patchMatrix(f: Frame) {
  const sp = (P1 - P0) / PW, sq = (Q1 - Q0) / PH;
  return new DOMMatrix([f.ax * sp, f.ay * sp, f.bx * sq, f.by * sq, f.ox + f.ax * P0 + f.bx * Q0, f.oy + f.ay * P0 + f.by * Q0]);
}

const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv; uniform float uMirror;
void main(){ vUv = aPos*0.5+0.5; vUv.y = 1.0-vUv.y; if(uMirror>0.5) vUv.x = 1.0-vUv.x; gl_Position = vec4(aPos,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uVideo, uMask;
uniform vec3 uA, uB;
uniform int uFinish;
uniform float uOpacity, uBeautify, uCompare, uMirror;
uniform float uAngles[${SLOTS}];
const vec3 LUM = vec3(0.299,0.587,0.114);
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 src = texture(uVideo, vUv).rgb;
  // light hand beautify: soften skin texture a little, keep edges
  float cb = dot(src, vec3(-0.169,-0.331,0.5))+0.5, cr = dot(src, vec3(0.5,-0.419,-0.081))+0.5;
  float skin = smoothstep(0.52,0.56,cr)*smoothstep(0.72,0.66,cr)*smoothstep(0.30,0.36,cb)*smoothstep(0.52,0.48,cb);
  vec3 soft = textureLod(uVideo, vUv, 2.2).rgb;
  vec3 base = mix(src, mix(src, soft, 0.5)*1.025+0.008, skin*uBeautify);
  vec4 m = texture(uMask, vUv);
  float a = smoothstep(0.38,0.62,m.a);
  if (a < 0.003 || uCompare > 0.5) { o = vec4(base,1.); return; }
  vec3 q = m.rgb/max(m.a,0.02);
  int slot = clamp(int(q.r*16.0+0.5)-1, 0, ${SLOTS - 1});
  float u = clamp(q.g*2.0-1.0,-1.,1.), v = clamp(q.b,0.,1.);
  float ang = uAngles[slot];
  vec2 e1 = vec2(cos(ang), sin(ang)), e2 = vec2(-e1.y, e1.x);

  // the photo's own light on the nail: local brightness and fine shading
  float L = dot(src, LUM);
  float Lavg = max(dot(textureLod(uVideo, vUv, 4.5).rgb, LUM), 0.04);
  float ambient = clamp(0.42 + Lavg*1.05, 0.4, 1.12);
  float shade = clamp(L/Lavg, 0.6, 1.45);

  // curved nail surface
  vec3 n = vec3(u*0.9, (v-0.55)*0.45, 0.); n.z = sqrt(max(0.04, 1.0-dot(n.xy,n.xy)));
  vec3 Ls = normalize(vec3(uMirror>0.5 ? 0.5 : -0.5, -0.62, 0.62));
  vec3 Ll = vec3(dot(Ls.xy,e2), dot(Ls.xy,e1), Ls.z);
  vec3 H = normalize(Ll+vec3(0.,0.,1.));
  float ndh = max(dot(n,H),0.);
  float ends = smoothstep(0.04,0.22,v)*smoothstep(1.0,0.82,v);
  float diffuse = 0.80+0.20*max(dot(n,Ll),0.);
  float ao = mix(0.60,1.0,smoothstep(0.05,0.55,n.z))*mix(0.82,1.0,smoothstep(0.0,0.14,v));

  vec3 c = uA; float gloss = 1.0; float keep = 0.45;
  if (uFinish == 1) { gloss = 0.0; keep = 0.3; }
  else if (uFinish == 2) {
    float r = n.x*1.5 + n.y*0.7;
    float env = 0.5 + 0.5*cos(r*3.3 + 0.5);
    env = mix(env, 1.0, smoothstep(0.75,1.0,n.z)*0.35);
    c = mix(uA*0.48, uB, clamp(env,0.,1.)); gloss = 1.25; keep = 0.25;
  } else if (uFinish == 3) {
    vec2 g = gl_FragCoord.xy*0.42 + float(slot)*7.3;
    float h1 = hash(floor(g)), h2 = hash(floor(g*0.47)+11.0);
    float sp = step(0.86,h1)*(0.45+0.55*hash(floor(g)+3.1)) + step(0.93,h2)*0.45;
    c = mix(uA*0.84, uB, clamp(sp,0.,1.)) + vec3(1.0)*step(0.985,h1)*0.45; keep = 0.3;
  } else if (uFinish == 4) {
    float edge = 0.70 + 0.11*u*u;
    c = mix(uA, uB, smoothstep(edge-0.035, edge+0.035, v));
  } else if (uFinish == 5) {
    c = mix(uA, uB, smoothstep(0.30,0.92,v));
  } else if (uFinish == 6) {
    float band = exp(-pow((u*0.75 + (v-0.5)*1.15)/0.26, 2.0));
    c = uA*(0.75+0.25*hash(floor(gl_FragCoord.xy*0.5))) + uB*band*0.85; gloss = 1.15;
  }

  vec3 rgb = c * ambient * mix(1.0, shade, keep) * diffuse * ao;
  float spec = pow(ndh, 46.0)*0.62*ends + pow(ndh, 9.0)*0.10;
  float real = smoothstep(1.15,1.5,L/Lavg)*L*0.5; // highlights already in the photo
  rgb += vec3(1.0,0.99,0.97)*(spec*ambient + real)*gloss;
  o = vec4(mix(base, rgb, a*uOpacity), 1.);
}`;

function hex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  // sRGB -> roughly linear-ish is skipped on purpose: we shade in display space like the camera image
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class NailEngine {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private uni: Record<string, WebGLUniformLocation | null> = {};
  private texVideo: WebGLTexture; private texMask: WebGLTexture;
  private maskCv = mk(2, 2); private maskCtx: CanvasRenderingContext2D;
  private segCv = mk(SEG, SEG); private segCtx: CanvasRenderingContext2D;
  private tmp = mk(PW, PH); private tmpCtx: CanvasRenderingContext2D;
  private det: HandLandmarker | null = null;
  private worker: Worker | null = null; private workerReady = false;
  private pending: Pending | null = null; private segId = 0; private segRuns = 0;
  private img: Source | null = null; private grab = mk(2, 2); private grabCtx = this.grab.getContext("2d", { alpha: false })!;
  private src: Source | null = null; private mirror = false; private still = false; private stillDone = false;
  private hands: Hand[] = [];
  private free: { f: Finger; slot: number }[] = []; // photo only: nails whose finger wasn't tracked
  private raf = 0; private running = false;
  private design: NailDesign | null = null;
  private beautify = 1; private compare = false;
  private hint: Hint = "loading"; private hintSince = 0; private lastHand = 0; private lastNails = 0; private handSince = 0;
  private lumCv = mk(16, 16); private lumCtx: CanvasRenderingContext2D; private lumAt = 0; private lum = 128;
  private lastVideoTime = -1;
  public segMs = 0; public nailCount = 0;

  constructor(private canvas: HTMLCanvasElement, private onHint: (h: Hint) => void, private onError: (m: string) => void) {
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This browser can't show the live preview.");
    this.gl = gl;
    const sh = (type: number, text: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    this.prog = p; gl.useProgram(p);
    for (const n of ["uVideo", "uMask", "uA", "uB", "uFinish", "uOpacity", "uBeautify", "uCompare", "uMirror", "uAngles"]) this.uni[n] = gl.getUniformLocation(p, n);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit: number, mip: boolean) => {
      const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.texVideo = tex(0, true); this.texMask = tex(1, false);
    gl.uniform1i(this.uni.uVideo, 0); gl.uniform1i(this.uni.uMask, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.maskCtx = this.maskCv.getContext("2d", { willReadFrequently: false })!;
    this.segCtx = this.segCv.getContext("2d", { willReadFrequently: true })!;
    this.tmpCtx = this.tmp.getContext("2d", { willReadFrequently: true })!;
    this.lumCtx = this.lumCv.getContext("2d", { willReadFrequently: true })!;
  }

  /** Loads hand tracking and the nail model. Safe to call once; rejects if neither can start. */
  async init() {
    const tracking = (async () => {
      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      for (const [m, d] of [[MODEL_LOCAL, "GPU"], [MODEL_LOCAL, "CPU"], [MODEL_REMOTE, "CPU"]] as const) {
        try {
          this.det = await HandLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: m, delegate: d }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
          return;
        } catch { /* try next */ }
      }
      throw new Error("Hand tracking could not start on this device.");
    })();
    const model = new Promise<void>((ok, no) => {
      const w = new Worker("/nails/seg-worker.js");
      this.worker = w;
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === "ready") { this.workerReady = true; ok(); }
        else if (m.type === "error") { if (!this.workerReady) no(new Error("The nail finder could not start on this device.")); this.pending = null; }
        else if (m.type === "result") this.onSeg(m);
      };
      w.onerror = () => { if (!this.workerReady) no(new Error("The nail finder could not start on this device.")); };
      w.postMessage({ type: "init" });
    });
    await Promise.all([tracking, model]);
  }

  setDesign(d: NailDesign) { this.design = d; }
  setBeautify(on: boolean) { this.beautify = on ? 1 : 0; }
  setCompare(on: boolean) { this.compare = on; }

  /** A playing <video> (live camera) or a canvas holding a photo. */
  setSource(src: Source, mirror: boolean) {
    this.src = src; this.img = null; this.mirror = mirror; this.still = !(src instanceof HTMLVideoElement);
    this.stillDone = false; this.hands = []; this.free = []; this.pending = null; this.segRuns = 0; this.lastVideoTime = -1;
    this.lastHand = this.lastNails = this.handSince = 0;
    this.det?.setOptions({ runningMode: this.still ? "IMAGE" : "VIDEO" }).catch(() => {});
  }

  start() { if (this.running) return; this.running = true; const tick = () => { if (!this.running) return; this.raf = requestAnimationFrame(tick); try { this.step(); } catch (e) { this.running = false; this.onError(e instanceof Error ? e.message : "Something went wrong."); } }; tick(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  destroy() { this.stop(); this.worker?.terminate(); this.worker = null; this.det?.close(); this.det = null; }

  snapshot(type = "image/jpeg", quality = 0.92): Promise<Blob | null> {
    return new Promise((ok) => this.canvas.toBlob(ok, type, quality));
  }

  private setHint(h: Hint, now: number) {
    if (h === this.hint) return;
    // don't flicker between messages
    if (now - this.hintSince < 500 && this.hint !== "loading") return;
    this.hint = h; this.hintSince = now; this.onHint(h);
  }

  private size(): [number, number] {
    const s = this.src!;
    return s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : [s.width, s.height];
  }

  private step() {
    const src = this.src, det = this.det;
    if (!src || !det) return;
    const [W, H] = this.size();
    if (!W || !H) return;
    const now = performance.now();
    if (src instanceof HTMLVideoElement && src.readyState < 2) return;

    // 1. landmarks
    if (!this.still) {
      const v = src as HTMLVideoElement;
      if (v.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = v.currentTime;
        // Freeze this camera frame: tracking, nail outlines and the picture on screen must all come
        // from the very same frame, or the colour trails behind a moving hand.
        const g = this.grab;
        if (g.width !== W || g.height !== H) { g.width = W; g.height = H; }
        this.grabCtx.drawImage(v, 0, 0, W, H);
        this.img = g;
        this.track(det.detectForVideo(g, now).landmarks, W, H, now);
      }
    } else if (!this.stillDone) {
      this.img = src;
      this.track(det.detect(src as HTMLCanvasElement).landmarks, W, H, now);
      this.stillDone = true;
    }

    if (!this.img) return;

    // 2. ask for fresh nail outlines whenever the worker is free
    const stillNeeds = this.still ? this.segRuns < 2 : true;
    if (this.workerReady && !this.pending && (this.hands.length || (this.still && this.stillDone)) && stillNeeds && !this.hands.some((h) => now - h.fast < 300)) this.requestSeg(W, H);

    // 3. draw
    this.render(W, H);
    this.guide(W, H, now);
  }

  private track(found: NormalizedLandmark[][], W: number, H: number, now: number) {
    const diag = Math.hypot(W, H);
    const taken = new Set<Hand>();
    for (const lm of found) {
      const raw: Pt[] = lm.map((p) => ({ x: p.x * W, y: p.y * H, z: p.z * W }));
      let best: Hand | null = null, bd = diag * 0.3;
      for (const h of this.hands) {
        if (taken.has(h)) continue;
        const d = Math.hypot(h.raw[0].x - raw[0].x, h.raw[0].y - raw[0].y);
        if (d < bd) { bd = d; best = h; }
      }
      if (!best) {
        const used = new Set(this.hands.map((h) => h.id));
        const id = [0, 1].find((i) => !used.has(i));
        if (id === undefined) continue;
        best = { id, pts: raw.map((p) => ({ ...p })), raw, seen: now, fast: 0, fingers: TIPS.map(() => ({ frame: null, acc: mk(PW, PH), patch: mk(PW, PH), has: false, miss: 0, fade: 0, width: 0 })) };
        this.hands.push(best);
      } else if (this.still) {
        best.pts = raw.map((p) => ({ ...p }));
      } else {
        // A hand that jumps between two frames is being swept past the camera: the tracker is
        // unreliable for a moment, so the colour is hidden rather than shown in the wrong place.
        const hs = Math.hypot(raw[9].x - raw[0].x, raw[9].y - raw[0].y) || 1;
        let jump = 0;
        for (const t of TIPS) jump = Math.max(jump, Math.hypot(raw[t].x - best.raw[t].x, raw[t].y - best.raw[t].y) / hs);
        if (jump > 0.16) best.fast = now;
        // adaptive smoothing: steady when still, immediate when moving
        for (let i = 0; i < raw.length; i++) {
          const p = best.pts[i], r = raw[i];
          const k = Math.min(1, Math.max(0.45, Math.hypot(r.x - p.x, r.y - p.y) / (diag * 0.012)));
          p.x += (r.x - p.x) * k; p.y += (r.y - p.y) * k; p.z += (r.z - p.z) * 0.4;
        }
      }
      best.raw = raw; best.seen = now; taken.add(best);
      for (let f = 0; f < 5; f++) {
        const fr = frameOf(best.pts, f, best.fingers[f].width);
        best.fingers[f].frame = fr ? fr.frame : null;
        if (fr) best.fingers[f].width = fr.width;
      }
    }
    this.hands = this.hands.filter((h) => taken.has(h) || (!this.still && now - h.seen < 250));
    if (found.length) { this.lastHand = now; if (!this.handSince) this.handSince = now; } else this.handSince = 0;
  }

  private requestSeg(W: number, H: number) {
    // look only at the fingertips: the nails then fill more of the model's 640 px input
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, bone = 0;
    for (const h of this.hands) {
      for (const i of [...TIPS, ...DIPS, ...PIPS]) { const p = h.raw[i]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      for (const f of h.fingers) bone = Math.max(bone, f.width);
    }
    let size = Math.max(x1 - x0, y1 - y0) + bone * 2.2;
    let cx = (x0 + x1) / 2 - size / 2, cy = (y0 + y1) / 2 - size / 2;
    if (!this.hands.length) { size = Math.max(W, H); cx = (W - size) / 2; cy = (H - size) / 2; } // photo without a tracked hand: whole picture
    const c = this.segCtx;
    c.fillStyle = "rgb(114,114,114)"; c.fillRect(0, 0, SEG, SEG);
    c.imageSmoothingQuality = "high";
    c.drawImage(this.img!, cx, cy, size, size, 0, 0, SEG, SEG);
    const data = c.getImageData(0, 0, SEG, SEG).data.buffer;
    // remember where every finger was in this exact frame (unsmoothed), keyed by slot
    const frames: (Frame | null)[] = Array(SLOTS).fill(null);
    for (const h of this.hands) for (let f = 0; f < 5; f++) { const fr = frameOf(h.raw, f, h.fingers[f].width); frames[h.id * 5 + f] = fr ? fr.frame : null; }
    this.pending = { id: ++this.segId, frames, cx, cy, size };
    this.worker!.postMessage({ type: "run", id: this.pending.id, data, conf: 0.3 }, [data]);
  }

  private onSeg(m: { id: number; ms: number; nails: { score: number; x: number; y: number; w: number; h: number; mw: number; mh: number; mask: Uint8Array }[] }) {
    const pend = this.pending;
    if (!pend || pend.id !== m.id) return;
    this.pending = null; this.segRuns++; this.segMs = m.ms; this.nailCount = m.nails.length;
    const k = pend.size / SEG;
    // each detected nail -> its mask canvas and centre in source pixels
    const nails = m.nails.map((n) => {
      const cv = mk(n.mw, n.mh), ctx = cv.getContext("2d")!, id = ctx.createImageData(n.mw, n.mh);
      let sx = 0, sy = 0, sw = 0;
      for (let i = 0; i < n.mask.length; i++) {
        const a = n.mask[i]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = a;
        if (a > 127) { sx += i % n.mw; sy += (i / n.mw) | 0; sw++; }
      }
      ctx.putImageData(id, 0, 0);
      const s = (n.w / n.mw) * k;
      return { cv, sw, sxx: 0, syy: 0, sxy: 0, mask: n.mask, mw: n.mw, cx: pend.cx + n.x * k + (sx / Math.max(1, sw) + 0.5) * s, cy: pend.cy + n.y * k + (sy / Math.max(1, sw) + 0.5) * s, mat: new DOMMatrix([s, 0, 0, s, pend.cx + n.x * k, pend.cy + n.y * k]) };
    }).filter((n) => n.sw >= 4).filter((n, i, all) => {
      // the model sometimes reports one nail twice (a box inside a box): keep the first, stronger one
      for (let j = 0; j < i; j++) if (Math.hypot(n.cx - all[j].cx, n.cy - all[j].cy) < Math.sqrt(Math.max(n.sw, all[j].sw)) * n.mat.a * 0.6) return false;
      return true;
    });
    this.nailCount = nails.length;

    // match nails to fingertips, closest pairs first, one nail per finger
    const pairs: { n: number; slot: number; d: number }[] = [];
    pend.frames.forEach((fr, slot) => {
      if (!fr) return;
      const along = Math.hypot(fr.ax, fr.ay), across = Math.hypot(fr.bx, fr.by);
      const px = fr.ox - fr.ax * 0.2, py = fr.oy - fr.ay * 0.2; // a nail sits just behind the tip landmark
      nails.forEach((n, i) => { const d = Math.hypot(n.cx - px, n.cy - py); if (d < Math.max(along, across) * 0.95) pairs.push({ n: i, slot, d }); });
    });
    pairs.sort((a, b) => a.d - b.d);
    const usedN = new Set<number>(), usedS = new Set<number>();
    for (const p of pairs) {
      if (usedN.has(p.n) || usedS.has(p.slot)) continue;
      usedN.add(p.n); usedS.add(p.slot);
      const hand = this.hands.find((h) => h.id === ((p.slot / 5) | 0));
      if (hand) this.learn(hand.fingers[p.slot % 5], pend.frames[p.slot]!, nails[p.n], p.slot);
    }
    for (const h of this.hands) h.fingers.forEach((f, i) => { const slot = h.id * 5 + i; if (!pend.frames[slot]) return; if (usedS.has(slot)) f.miss = 0; else f.miss++; });
    if (this.still) {
      // A photo doesn't move, so nails on fingers the tracker missed can simply be painted where they are.
      this.free = [];
      let hx = 0, hy = 0, hn = 0;
      for (const h of this.hands) { hx += h.raw[9].x; hy += h.raw[9].y; hn++; }
      nails.forEach((n, i) => {
        if (usedN.has(i) || this.free.length >= SLOTS - 10) return;
        // principal axis of the mask gives the nail's direction and size
        let sxx = 0, syy = 0, sxy = 0, mx = 0, my = 0, c = 0;
        for (let j = 0; j < n.mask.length; j++) if (n.mask[j] > 127) { mx += j % n.mw; my += (j / n.mw) | 0; c++; }
        mx /= c; my /= c;
        for (let j = 0; j < n.mask.length; j++) if (n.mask[j] > 127) { const dx = (j % n.mw) - mx, dy = ((j / n.mw) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), s = n.mat.a;
        const lam = (sxx + syy) / 2 / c + Math.hypot((sxx - syy) / 2, sxy) / c;
        const L = Math.max(6, Math.sqrt(lam) * 2.6 * s);
        let ux = Math.cos(th), uy = Math.sin(th);
        // tips point away from the palm when we know where it is, otherwise up
        if (hn ? (n.cx - hx / hn) * ux + (n.cy - hy / hn) * uy < 0 : uy > 0) { ux = -ux; uy = -uy; }
        const frame: Frame = { ox: n.cx + ux * L * 0.2, oy: n.cy + uy * L * 0.2, ax: ux * L, ay: uy * L, bx: -uy * L, by: ux * L };
        const f: Finger = { frame, acc: mk(PW, PH), patch: mk(PW, PH), has: false, miss: 0, fade: 1, width: L };
        const slot = 10 + this.free.length;
        this.learn(f, frame, n, slot);
        if (f.has) this.free.push({ f, slot });
      });
      if (this.free.length) this.lastNails = performance.now();
    }
    if (usedS.size) this.lastNails = performance.now();
  }

  /** Blend a fresh outline into the finger's patch and rebuild its nail-relative coordinates. */
  private learn(f: Finger, at: Frame, nail: { cv: HTMLCanvasElement; mat: DOMMatrix }, slot: number) {
    const toPatch = patchMatrix(at).inverse().multiply(nail.mat);
    const t = this.tmpCtx;
    t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, PW, PH);
    t.setTransform(toPatch); t.imageSmoothingEnabled = true; t.imageSmoothingQuality = "high";
    t.drawImage(nail.cv, 0, 0);
    const a = f.acc.getContext("2d")!;
    const k = f.has && !this.still ? 0.55 : f.has ? 0.5 : 1;
    a.globalCompositeOperation = "destination-out"; a.globalAlpha = k; a.fillRect(0, 0, PW, PH);
    a.globalCompositeOperation = "lighter"; a.drawImage(this.tmp, 0, 0);
    a.globalCompositeOperation = "source-over"; a.globalAlpha = 1;

    // Clean outline: the model's mask is coarse, and a nail is a smooth convex shape. Take the
    // sub-pixel 50% contour, wrap it in its convex hull, round the corners and refill it.
    const d = a.getImageData(0, 0, PW, PH).data;
    const al = (x: number, y: number) => d[(y * PW + x) * 4 + 3];
    const pts: [number, number][] = [];
    const T = 127.5;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW - 1; x++) {
      const p = al(x, y), q = al(x + 1, y);
      if ((p > T) !== (q > T)) pts.push([x + 0.5 + (T - p) / (q - p), y + 0.5]);
    }
    for (let x = 0; x < PW; x++) for (let y = 0; y < PH - 1; y++) {
      const p = al(x, y), q = al(x, y + 1);
      if ((p > T) !== (q > T)) pts.push([x + 0.5, y + 0.5 + (T - p) / (q - p)]);
    }
    if (pts.length < 8) return;
    const hull = convexHull(pts);
    if (hull.length < 4) return;
    // Smooth closed curve: radius of the hull around its centre, sampled by angle, low-passed
    // (first harmonics only) and pulled in slightly so the colour never spills onto skin.
    let cx = 0, cy = 0;
    for (const [x, y] of hull) { cx += x; cy += y; }
    cx /= hull.length; cy /= hull.length;
    const N = 96, rad = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2, dx = Math.cos(th), dy = Math.sin(th);
      let best = 0;
      for (let j = 0; j < hull.length; j++) {
        const p = hull[j], q = hull[(j + 1) % hull.length];
        const ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-6) continue;
        const tt = ((p[0] - cx) * ey - (p[1] - cy) * ex) / den, ss = ((p[0] - cx) * dy - (p[1] - cy) * dx) / den;
        if (tt > 0 && ss >= -1e-3 && ss <= 1 + 1e-3 && tt > best) best = tt;
      }
      rad[i] = best;
    }
    const HARM = 5, co = new Float32Array(HARM + 1), si = new Float32Array(HARM + 1);
    for (let k = 0; k <= HARM; k++) for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2 * k;
      co[k] += rad[i] * Math.cos(th); si[k] += rad[i] * Math.sin(th);
    }
    const curve: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      let r0 = co[0] / N;
      for (let k = 1; k <= HARM; k++) r0 += (2 / N) * (co[k] * Math.cos(k * th) + si[k] * Math.sin(k * th));
      r0 *= 0.95;
      curve.push([cx + Math.cos(th) * r0, cy + Math.sin(th) * r0]);
    }
    const sc = this.tmpCtx;
    sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, PW, PH);
    sc.fillStyle = "#fff"; sc.beginPath(); curve.forEach(([x, y], i) => (i ? sc.lineTo(x, y) : sc.moveTo(x, y))); sc.closePath(); sc.fill();
    const m = sc.getImageData(0, 0, PW, PH).data;
    // exact (sub-pixel) top and bottom of the curve in every column, and its extent along the finger
    let fx0 = Infinity, fx1 = -Infinity;
    const lo = new Float32Array(PW).fill(Infinity), hi = new Float32Array(PW).fill(-Infinity);
    for (let i = 0; i < N; i++) {
      const p = curve[i], q = curve[(i + 1) % N];
      fx0 = Math.min(fx0, p[0]); fx1 = Math.max(fx1, p[0]);
      const xa = Math.min(p[0], q[0]), xb = Math.max(p[0], q[0]);
      for (let x = Math.max(0, Math.ceil(xa - 0.5)); x <= Math.min(PW - 1, Math.floor(xb - 0.5)); x++) {
        const y = p[1] + ((x + 0.5 - p[0]) / (q[0] - p[0] || 1e-6)) * (q[1] - p[1]);
        if (y < lo[x]) lo[x] = y; if (y > hi[x]) hi[x] = y;
      }
    }
    const len = fx1 - fx0;
    if (len < 6) return;
    const xa = Math.max(0, Math.ceil(fx0 - 0.5)), xb = Math.min(PW - 1, Math.floor(fx1 - 0.5));
    const out = f.patch.getContext("2d")!, od = out.createImageData(PW, PH), o = od.data;
    const r = Math.round(((slot + 1) / 16) * 255);
    for (let x = Math.max(0, xa - 2); x <= Math.min(PW - 1, xb + 2); x++) {
      const xi = Math.min(xb, Math.max(xa, x));
      if (!(hi[xi] > lo[xi])) continue;
      // across-coordinate uses the nail's own width at this point, so the side walls shade evenly
      const mid = (lo[xi] + hi[xi]) / 2, half = Math.max(2.5, (hi[xi] - lo[xi]) / 2);
      for (let y = 0; y < PH; y++) {
        const i = (y * PW + x) * 4;
        if (!m[i + 3]) continue;
        o[i] = r;
        o[i + 1] = Math.max(0, Math.min(255, ((y + 0.5 - mid) / half * 0.5 + 0.5) * 255));
        o[i + 2] = Math.max(0, Math.min(255, ((x + 0.5 - fx0) / len) * 255));
        o[i + 3] = m[i + 3];
      }
    }
    out.putImageData(od, 0, 0);
    f.has = true;
  }

  private render(W: number, H: number) {
    const gl = this.gl, cv = this.canvas;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ms = Math.min(1, 1024 / Math.max(W, H));
    const mw = Math.round(W * ms), mh = Math.round(H * ms);
    if (this.maskCv.width !== mw || this.maskCv.height !== mh) { this.maskCv.width = mw; this.maskCv.height = mh; }
    const c = this.maskCtx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, mw, mh);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    const angles = new Float32Array(SLOTS);
    const draw = (f: Finger, slot: number, hide = false) => {
      const want = f.has && f.frame && !hide && (this.still || f.miss < 2) ? 1 : 0;
      f.fade += (want - f.fade) * (this.still ? 1 : want ? 0.35 : 0.6);
      if (!f.frame || !f.has || f.fade < 0.02) return;
      angles[slot] = Math.atan2(f.frame.ay, f.frame.ax);
      c.setTransform(new DOMMatrix([ms, 0, 0, ms, 0, 0]).multiply(patchMatrix(f.frame)));
      c.globalAlpha = Math.min(1, f.fade);
      c.drawImage(f.patch, 0, 0);
    };
    const now = performance.now();
    for (const h of this.hands) h.fingers.forEach((f, i) => draw(f, h.id * 5 + i, now - h.fast < 220));
    for (const x of this.free) draw(x.f, x.slot);
    c.globalAlpha = 1;

    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texVideo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img!);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.maskCv);
    const d = this.design;
    const A = hex(d?.base || "#b3121f"), B = hex(d?.accent || "#ffffff");
    gl.uniform3f(this.uni.uA, A[0], A[1], A[2]); gl.uniform3f(this.uni.uB, B[0], B[1], B[2]);
    gl.uniform1i(this.uni.uFinish, FINISH[d?.finish || "gloss"]);
    gl.uniform1f(this.uni.uOpacity, d?.sheer ?? 0.96);
    gl.uniform1f(this.uni.uBeautify, this.beautify); gl.uniform1f(this.uni.uCompare, this.compare ? 1 : 0);
    gl.uniform1f(this.uni.uMirror, this.mirror ? 1 : 0);
    gl.uniform1fv(this.uni.uAngles, angles);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private guide(W: number, H: number, now: number) {
    if (now - this.lumAt > 700) {
      this.lumAt = now;
      this.lumCtx.drawImage(this.img!, 0, 0, 16, 16);
      const d = this.lumCtx.getImageData(0, 0, 16, 16).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      this.lum = s / 256;
    }
    if (!this.hands.length && !this.free.length) { if (this.still ? this.segRuns >= 2 : now - this.lastHand > 600) this.setHint("nohand", now); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const h of this.hands) for (const p of h.raw) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const rel = Math.max(x1 - x0, y1 - y0) / Math.min(W, H);
    const painted = this.free.length > 0 || this.hands.some((h) => h.fingers.some((f) => f.has && f.fade > 0.5));
    if (this.lum < 42) this.setHint("dark", now);
    else if (!this.still && rel < 0.42) this.setHint("closer", now);
    else if (!this.still && rel > 1.25) this.setHint("farther", now);
    else if (!painted && this.segRuns > 0 && (this.still ? this.segRuns >= 2 : now - Math.max(this.lastNails, this.handSince) > 1800)) this.setHint("nonails", now);
    else if (painted) this.setHint("ok", now);
  }
}
