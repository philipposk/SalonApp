import { hairStyles, type HaircutColour } from "./tryon";
import type { HairGridSize } from "./hairGridSettings";

export const GRID_LOOK_IDS = ["buzz", "pixie", "bixie", "french-bob", "bob", "lob", "shag", "curls", "long-sleek", "beach-waves", "ponytail", "braided-bun", "curtain-bangs", "long-layers", "butterfly", "asymmetric"] as const;
export type GridLook = typeof GRID_LOOK_IDS[number];
export const gridLook = (id: GridLook) => hairStyles.find((look) => look.id === id)!;
export function layout(size: HairGridSize) {
  const [cols, rows] = size.split("x").map(Number);
  const width = 1024, height = size === "3x3" ? 1024 : 1536;
  return { cols, rows, width, height, count: cols * rows, providerSize: (height === 1024 ? "1024x1024" : "1024x1536") as "1024x1024" | "1024x1536" };
}
export function defaultLooks(size: HairGridSize): GridLook[] { return size === "2x3" ? ["pixie","french-bob","lob","shag","curls","long-sleek"] : size === "3x3" ? ["buzz","pixie","french-bob","bob","lob","shag","curls","long-sleek","beach-waves"] : GRID_LOOK_IDS.slice(0, 12); }
export function validLooks(size: HairGridSize, looks: unknown): looks is GridLook[] {
  return Array.isArray(looks) && looks.length === layout(size).count && new Set(looks).size === looks.length
    && looks.every((id) => typeof id === "string" && GRID_LOOK_IDS.some((x) => x === id));
}
// Always identify tiles by their requested position, never by OCR or a second model call.
export function gridPrompt(size: HairGridSize, looks: GridLook[], shade?: HaircutColour) {
  const { cols, rows } = layout(size);
  const instructions = looks.map((id, i) => `row ${Math.floor(i / cols) + 1}, column ${i % cols + 1}: ${gridLook(id).prompt}`);
  return [
    `Edit image one (the portrait). Deliver ONE photo contact sheet: exactly ${cols} columns and ${rows} rows, ${looks.length} equal portraits, no headers, lettering or labels.`,
    "Image two is a geometry guide, not a subject or a style: replace each grey rectangle with its portrait, preserve the thin white dividing lines at exactly their original positions. Fill every rectangle right to its edges; no margin.",
    "Repeat the SAME person in every cell: same facial proportions, skin, expression, pose, outfit, background, natural texture and lighting. Show their entire head including hair ends; consistent scale in all cells. Never retouch the face.",
    shade ? `For EVERY haircut, colour resulting hair ${shade.prompt}. Leave eyebrows, skin and clothes unchanged.` : "Keep the original hair colour in every cell.",
    ...instructions,
  ].join("\n");
}
// Exact integer bounds, avoiding accumulated crop errors when 1024 is divided by three.
export function tileRect(size: HairGridSize, index: number) {
  const { cols, width, rows, height } = layout(size);
  const x = index % cols, y = Math.floor(index / cols), pad = 5;
  const left = Math.round(x * width / cols) + (x ? pad : 0), top = Math.round(y * height / rows) + (y ? pad : 0);
  const right = Math.round((x + 1) * width / cols) - (x < cols - 1 ? pad : 0);
  const bottom = Math.round((y + 1) * height / rows) - (y < rows - 1 ? pad : 0);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
