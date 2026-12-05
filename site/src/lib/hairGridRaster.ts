// Server-only. The provider is asked for one JPEG; reject all other formats and sizes.
import { decode, encode } from "jpeg-js";
import { layout, tileRect } from "./hairGrid";
import type { HairGridSize } from "./hairGridSettings";

const guides = new Map<HairGridSize, Buffer>();
export function gridGuide(size: HairGridSize): Buffer {
  const prior = guides.get(size); if (prior) return prior;
  const { width, height, count } = layout(size);
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < count; i++) {
    const { x, y, w, h } = tileRect(size, i);
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        const off = (yy * width + xx) * 4;
        pixels[off] = pixels[off+1] = pixels[off+2] = 146;
      }
    }
  }
  const bytes = encode({ width, height, data: pixels }, 85).data;
  guides.set(size, bytes); return bytes;
}
export function validGridRaster(image: string, size: HairGridSize, lookCount = layout(size).lookCount): boolean {
  const prefix = "data:image/jpeg;base64,";
  if (typeof image !== "string" || image.length > 4_000_000 || !image.startsWith(prefix)) return false;
  const bytes = Buffer.from(image.slice(prefix.length), "base64");
  if (bytes.length < 20 || bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) return false;
  try {
    const { width, height, data } = decode(bytes, { useTArray: true, tolerantDecoding: false, formatAsRGBA: true,
      maxResolutionInMP: 1.7, maxMemoryUsageInMB: 100 });
    const spec = layout(size);
    if (width !== spec.width || height !== spec.height || !Number.isInteger(lookCount)
        || lookCount > spec.lookCount || lookCount < (size === "4x5" ? 1 : spec.lookCount)) return false;
    const light = (x: number,y: number) => {
      const o = 4*(y*width+x);
      return Math.min(data[o],data[o+1],data[o+2]) >= 225;
    };
    // Reject a portrait or a board whose separators are shifted away from the mapped tile boundaries.
    for (const axis of ["x","y"] as const) {
      const n = axis === "x" ? spec.cols : spec.rows, len = axis === "x" ? width : height;
      const cross = axis === "x" ? height : width;
      for (let j = 1; j < n; j++) {
        const boundary = Math.round(j * len / n); let best = 0;
        for (let delta = -3; delta <= 3; delta++) {
          let pass = 0, samples = 0;
          for (let pos = 8; pos < cross-8; pos += 9) {
            samples++; if (axis === "x" ? light(boundary+delta,pos) : light(pos,boundary+delta)) pass++;
          }
          best = Math.max(best, pass/samples);
        }
        if (best < .85) return false;
      }
    }
    // Requested portraits (including the original) need actual variation. The
    // trailing guide cells may be blank for partial 4×5 selections.
    for (let i = 0; i < lookCount + spec.originalOffset; i++) {
      const r = tileRect(size,i); let min=255,max=0;
      for (let y = r.y+8; y < r.y+r.h-8; y+=15) for (let x = r.x+8; x < r.x+r.w-8; x+=15) {
        const off = (y*width+x)*4, l=(data[off]+data[off+1]+data[off+2])/3;
        min=Math.min(min,l); max=Math.max(max,l);
      }
      if (max-min<28) return false;
    }
    return true; // Geometry & basic content only; not a semantic hairstyle/identity check.
  } catch { return false; }
}
