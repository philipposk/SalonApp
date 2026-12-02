// Presets for the virtual try-on. Nails are drawn in the browser (free).
// Hairstyles are made by an image-editing AI on the server (a few cents each).

export type NailFinish = "gloss" | "matte" | "chrome" | "glitter" | "french" | "ombre" | "cateye";

export type NailDesign = {
  id: string;
  name: string;
  finish: NailFinish;
  base: string; // main colour
  accent?: string; // tip / glitter / second colour
  service: string; // service id to book this look
};

export const nailDesigns: NailDesign[] = [
  { id: "classic-red", name: "Classic red", finish: "gloss", base: "#b3121f", service: "gel-nails" },
  { id: "milky-pink", name: "Milky pink", finish: "gloss", base: "#f0c4c6", service: "gel-nails" },
  { id: "french", name: "French tips", finish: "french", base: "#f3d3cc", accent: "#fbfaf7", service: "gel-nails" },
  { id: "babyboomer", name: "Baby boomer", finish: "ombre", base: "#efc2bb", accent: "#fbf6f2", service: "acrylic-nails" },
  { id: "cherry-wine", name: "Cherry wine", finish: "gloss", base: "#5a0f1e", service: "gel-nails" },
  { id: "chrome", name: "Silver chrome", finish: "chrome", base: "#c9ccd2", accent: "#ffffff", service: "gel-nails" },
  { id: "gold-glitter", name: "Gold glitter", finish: "glitter", base: "#d8b35f", accent: "#fff3c4", service: "gel-nails" },
  { id: "lavender", name: "Lavender haze", finish: "gloss", base: "#b9a3e3", service: "gel-nails" },
  { id: "cat-eye", name: "Emerald cat eye", finish: "cateye", base: "#0d3b2e", accent: "#6fe0b3", service: "gel-nails" },
  { id: "black-matte", name: "Black matte", finish: "matte", base: "#1b1a1d", service: "gel-nails" },
  { id: "coral", name: "Summer coral", finish: "gloss", base: "#f36b5a", service: "manicure" },
  { id: "nude", name: "Soft nude", finish: "gloss", base: "#d9a58f", service: "russian-manicure" },
];

export type NailShape = "round" | "square" | "almond";

export type HairStyle = {
  id: string;
  name: string;
  hint: string;
  swatch: string; // CSS background for the card
  prompt: string;
};

const KEEP =
  "Keep the person's face, identity, skin tone, expression, pose, clothing, lighting and background exactly the same. " +
  "Only change the hair. Make it look like a real, natural photograph, not an illustration.";

export const hairStyles: HairStyle[] = [
  { id: "long-layers", name: "Long layers", hint: "Soft, face-framing", swatch: "linear-gradient(160deg,#6b4a3a,#a9785a)", prompt: "Give this person long, layered hair with soft face-framing layers, keeping their natural hair colour." },
  { id: "curtain-bangs", name: "Curtain bangs", hint: "Parted fringe", swatch: "linear-gradient(160deg,#4a3328,#8a6249)", prompt: "Give this person shoulder-length hair with soft curtain bangs parted in the middle, keeping their natural hair colour." },
  { id: "bob", name: "Sleek bob", hint: "Chin length", swatch: "linear-gradient(160deg,#1f1b1a,#4b3d36)", prompt: "Give this person a sleek, glossy chin-length bob, keeping their natural hair colour." },
  { id: "pixie", name: "Pixie cut", hint: "Short & chic", swatch: "linear-gradient(160deg,#3a2a22,#6e5242)", prompt: "Give this person a short, textured pixie cut, keeping their natural hair colour." },
  { id: "beach-waves", name: "Beach waves", hint: "Loose & effortless", swatch: "linear-gradient(160deg,#8b6b4a,#d3b07c)", prompt: "Give this person loose, effortless beach waves at mid-back length, keeping their natural hair colour." },
  { id: "curls", name: "Big curls", hint: "Volume & bounce", swatch: "linear-gradient(160deg,#2e211b,#7a5640)", prompt: "Give this person voluminous, bouncy defined curls at shoulder length, keeping their natural hair colour." },
  { id: "balayage", name: "Caramel balayage", hint: "Sun-kissed colour", swatch: "linear-gradient(160deg,#5a3e2b,#c89a62 70%,#e6c48f)", prompt: "Keep this person's current haircut and length but colour it with a natural caramel-honey balayage, darker at the roots." },
  { id: "copper", name: "Copper red", hint: "Warm & bold", swatch: "linear-gradient(160deg,#7a2f14,#c4602d)", prompt: "Keep this person's current haircut and length but colour it a rich, glossy copper red." },
  { id: "platinum", name: "Platinum blonde", hint: "Icy & bright", swatch: "linear-gradient(160deg,#cfc6b8,#f4efe6)", prompt: "Keep this person's current haircut and length but colour it an icy platinum blonde." },
  { id: "updo", name: "Event updo", hint: "Elegant bun", swatch: "linear-gradient(160deg,#3b2b23,#9b7457)", prompt: "Style this person's hair into an elegant, polished low bun updo with a few soft face-framing strands, keeping their natural hair colour." },
];

export const hairPrompt = (s: HairStyle) => `${s.prompt} ${KEEP}`;

// Defaults; the server can override them with TRYON_PER_VISITOR_DAY / TRYON_DAILY_CAP.
export const TRYON_PER_VISITOR_DAY = 5;
export const TRYON_DAILY_CAP = 40;
