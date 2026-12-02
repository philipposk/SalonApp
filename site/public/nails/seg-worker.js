/* Nail segmentation worker. Runs the YOLOv8-seg nail model with ONNX Runtime (WebAssembly).
   in : { type: "init" } | { type: "run", id, data: ArrayBuffer (RGBA, 640x640) , conf }
   out: { type: "ready" } | { type: "error", message } |
        { type: "result", id, ms, nails: [{ score, x, y, w, h, mw, mh, mask: Uint8Array }] }
   Boxes are in the 640 px input space. Each mask covers its box at 1/4 resolution (mw x mh). */
importScripts("/ort/ort.wasm.min.js");

const S = 640, P = 160, NM = 32;
let session = null;

async function init() {
  ort.env.wasm.wasmPaths = "/ort/";
  // threads need cross-origin isolation; fall back to one thread without it
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  session = await ort.InferenceSession.create("/models/nails-int8.onnx", { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
}

function iou(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return i / (a.w * a.h + b.w * b.h - i + 1e-6);
}

async function run(id, buf, conf) {
  const t0 = performance.now();
  const rgba = new Uint8ClampedArray(buf);
  const input = new Float32Array(3 * S * S);
  const n = S * S;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    input[i] = rgba[j] / 255; input[n + i] = rgba[j + 1] / 255; input[2 * n + i] = rgba[j + 2] / 255;
  }
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, S, S]) });
  const o0 = out[session.outputNames[0]].data; // [1, 37, 8400]
  const proto = out[session.outputNames[1]].data; // [1, 32, 160, 160]
  const A = 8400;
  let cand = [];
  for (let a = 0; a < A; a++) {
    const score = o0[4 * A + a];
    if (score < conf) continue;
    const w = o0[2 * A + a], h = o0[3 * A + a];
    cand.push({ a, score, x: o0[a] - w / 2, y: o0[A + a] - h / 2, w, h });
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) { if (keep.length >= 12) break; if (!keep.some((k) => iou(k, c) > 0.45)) keep.push(c); }

  const nails = [], transfer = [];
  const PP = P * P;
  for (const k of keep) {
    // mask window: the box at prototype resolution, with a 1 px margin
    const mx0 = Math.max(0, Math.floor(k.x / 4) - 1), my0 = Math.max(0, Math.floor(k.y / 4) - 1);
    const mx1 = Math.min(P, Math.ceil((k.x + k.w) / 4) + 1), my1 = Math.min(P, Math.ceil((k.y + k.h) / 4) + 1);
    const mw = mx1 - mx0, mh = my1 - my0;
    if (mw < 2 || mh < 2) continue;
    const coef = new Float32Array(NM);
    for (let c = 0; c < NM; c++) coef[c] = o0[(5 + c) * A + k.a];
    const mask = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const pi = (my0 + y) * P + mx0 + x;
        let v = 0;
        for (let c = 0; c < NM; c++) v += coef[c] * proto[c * PP + pi];
        mask[y * mw + x] = 255 / (1 + Math.exp(-v));
      }
    }
    nails.push({ score: k.score, x: mx0 * 4, y: my0 * 4, w: mw * 4, h: mh * 4, mw, mh, mask });
    transfer.push(mask.buffer);
  }
  postMessage({ type: "result", id, ms: performance.now() - t0, nails }, transfer);
}

let chain = Promise.resolve();
onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    chain = chain.then(init).then(() => postMessage({ type: "ready" })).catch((err) => postMessage({ type: "error", message: String(err && err.message || err) }));
  } else if (m.type === "run") {
    chain = chain.then(() => run(m.id, m.data, m.conf || 0.35)).catch((err) => postMessage({ type: "error", id: m.id, message: String(err && err.message || err) }));
  }
};
