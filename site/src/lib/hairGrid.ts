import { hairStyles, type HaircutColour } from "./tryon";
import type { HairGridSize } from "./hairGridSettings";

export const GRID_LOOK_IDS = ["buzz", "pixie", "bixie", "french-bob", "bob", "lob", "shag", "curls", "long-sleek", "beach-waves", "ponytail", "braided-bun", "curtain-bangs", "long-layers", "butterfly", "asymmetric", "low-fade", "classic-taper", "bridal-half-up"] as const;
export type GridLook = typeof GRID_LOOK_IDS[number];
export const gridLook = (id: GridLook) => hairStyles.find((look) => look.id === id)!;
export function layout(size: HairGridSize) {
  const [cols, rows] = size.split("x").map(Number);
  const width = 1024, height = size === "3x3" ? 1024 : 1536;
  const count = cols * rows, originalOffset = size === "4x5" ? 1 : 0;
  return { cols, rows, width, height, count, lookCount: count - originalOffset, originalOffset, providerSize: (height === 1024 ? "1024x1024" : "1024x1536") as "1024x1024" | "1024x1536" };
}
export function defaultLooks(size: HairGridSize): GridLook[] { return size === "4x5" ? [...GRID_LOOK_IDS] : size === "2x3" ? ["pixie","french-bob","lob","shag","curls","long-sleek"] : size === "3x3" ? ["buzz","pixie","french-bob","bob","lob","shag","curls","long-sleek","beach-waves"] : GRID_LOOK_IDS.slice(0, 12); }
export function validLooks(size: HairGridSize, looks: unknown): looks is GridLook[] {
  const { lookCount } = layout(size);
  return Array.isArray(looks) && looks.length >= (size === "4x5" ? 1 : lookCount) && looks.length <= lookCount && new Set(looks).size === looks.length
    && looks.every((id) => typeof id === "string" && GRID_LOOK_IDS.some((x) => x === id));
}
// Always identify tiles by their requested position, never by OCR or a second model call.
export function gridPrompt(size: HairGridSize, looks: GridLook[], shade?: HaircutColour) {
  const { cols, rows, count, originalOffset } = layout(size);
  const position = (i: number) => `row ${Math.floor(i / cols) + 1}, column ${i % cols + 1}`;
  const used = looks.length + originalOffset;
  const instructions = looks.map((id, i) => `${position(i + originalOffset)}: ${gridLook(id).prompt}`);
  return [
    `Edit image one (the portrait). Deliver ONE photo contact sheet: exactly ${cols} columns and ${rows} rows, ${count} equal cells, no headers, lettering or labels.`,
    "Image two is a geometry guide, not a subject or a style: preserve every thin white dividing line at its original position, including around empty cells. Fill each requested portrait rectangle right to its edges; no margin.",
    "Repeat the SAME person in every portrait: same facial proportions, skin, expression, pose, outfit, background, natural texture and lighting. Show their entire head including hair ends; consistent scale in all cells. Never retouch the face.",
    ...(originalOffset ? ["row 1, column 1: the ORIGINAL, unchanged input photograph, including the original hair length, style, colour and face. Do not apply a haircut or dye to this cell."] : []),
    shade ? `For every requested restyle only, colour the resulting hair ${shade.prompt}. Leave eyebrows, skin and clothes unchanged.` : "Keep the original hair colour in every cell.",
    ...instructions,
    ...(used < count ? [`Leave the remaining ${count - used} cells (starting at ${position(used)} and continuing in reading order) flat neutral grey, with no person, text or decoration. Do not add any other looks.`] : []),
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
