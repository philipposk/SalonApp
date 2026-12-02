// Copies the MediaPipe hand-tracking runtime into public/ so the nail try-on
// works without third-party CDNs. Runs before dev/build. Model download is
// best-effort: if it fails the browser loads it from Google's model bucket.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "mediapipe");
mkdirSync(out, { recursive: true });
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) cpSync(join(src, f), join(out, f));

// ONNX Runtime (WebAssembly) for the nail segmentation model, served from our own origin.
const ortOut = join(root, "public", "ort");
mkdirSync(ortOut, { recursive: true });
const ortSrc = join(root, "node_modules", "onnxruntime-web", "dist");
for (const f of ["ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) cpSync(join(ortSrc, f), join(ortOut, f));

const model = join(out, "hand_landmarker.task");
if (!existsSync(model)) {
  try {
    const r = await fetch("https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task");
    if (!r.ok) throw new Error(String(r.status));
    writeFileSync(model, Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.warn("[mediapipe] model not downloaded, the browser will fetch it remotely:", e.message);
  }
}
