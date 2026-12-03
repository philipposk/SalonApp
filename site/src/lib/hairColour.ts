export const hairColours = [
  { id: "copper", hex: "#b65c39", rgb: [182, 92, 57] },
  { id: "chestnut", hex: "#75452e", rgb: [117, 69, 46] },
  { id: "honey", hex: "#c99654", rgb: [201, 150, 84] },
  { id: "platinum", hex: "#d8d1c1", rgb: [216, 209, 193] },
  { id: "burgundy", hex: "#742c46", rgb: [116, 44, 70] },
  { id: "espresso", hex: "#352723", rgb: [53, 39, 35] },
] as const;
export type HairColour = typeof hairColours[number];
export type HairMask = { w: number; h: number; values: Float32Array; mean: number };

let loader: Promise<import("@mediapipe/tasks-vision").ImageSegmenter> | undefined;
function segmenter() {
  loader ??= import("@mediapipe/tasks-vision").then(async ({ FilesetResolver, ImageSegmenter }) => {
    const wasm = await FilesetResolver.forVisionTasks("/mediapipe");
    return ImageSegmenter.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: "/models/hair-segmenter-v1.tflite", delegate: "CPU" },
      runningMode: "IMAGE",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  }).catch((e) => { loader = undefined; throw e; });
  return loader;
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export async function detectHair(canvas: HTMLCanvasElement): Promise<HairMask | null> {
  const net = await segmenter();
  let mask: Omit<HairMask, "mean"> | null = null;
  const extracted = () => mask;
  net.segment(canvas, ({ confidenceMasks }) => {
    const hair = confidenceMasks?.[1];
    if (!hair) return;
    const values = new Float32Array(hair.getAsFloat32Array());
    mask = { w: hair.width, h: hair.height, values };
  });
  // MediaPipe callback mode owns the texture and invalidates it after the callback.
  const output = extracted();
  if (!output) return null;
  const { w, h, values } = output;
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  let hairCount = 0, hairLight = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!(values[y * w + x] > 0.66)) continue;
      const i = 4 * (Math.min(canvas.height - 1, Math.floor((y + 0.5) * canvas.height / h)) * canvas.width + Math.min(canvas.width - 1, Math.floor((x + 0.5) * canvas.width / w)));
      hairLight += luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
      hairCount++;
    }
  }
  if (hairCount < w * h * 0.008 || hairCount > w * h * 0.88) return null;
  return { ...output, mean: hairLight / hairCount };
}

export function paintHair(source: HTMLCanvasElement, { w, h, values, mean }: HairMask, colour: HairColour): string {
  const canvas = document.createElement("canvas");
  const width = canvas.width = source.width, height = canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  for (let y = 0; y < height; y++) {
    const my = Math.max(0, Math.min(h - 1, (y + 0.5) * h / height - 0.5));
    const iy = Math.floor(my), sy = my - iy, jy = Math.min(iy + 1, h - 1);
    for (let x = 0; x < width; x++) {
      const mx = Math.max(0, Math.min(w - 1, (x + 0.5) * w / width - 0.5));
      const ix = Math.floor(mx), sx = mx - ix, jx = Math.min(ix + 1, w - 1);
      const p = (values[iy * w + ix] * (1 - sx) + values[iy * w + jx] * sx) * (1 - sy) +
        (values[jy * w + ix] * (1 - sx) + values[jy * w + jx] * sx) * sy;
      if (p <= 0.48) continue;
      const a = Math.min(1, (p - 0.48) / 0.42);
      const alpha = a * a * (3 - 2 * a) * 0.88;
      const i = 4 * (y * width + x);
      const light = luminance(data[i], data[i + 1], data[i + 2]);
      const detail = (light - mean) * 0.84;
      for (let c = 0; c < 3; c++) {
        const tint = Math.max(0, Math.min(255, colour.rgb[c] + detail));
        data[i + c] = data[i + c] * (1 - alpha) + tint * alpha;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}
