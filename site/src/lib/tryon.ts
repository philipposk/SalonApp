// Presets for the virtual try-on. Nails are tracked and painted live in the browser
// (see nailEngine.ts). Hairstyles are made by an image-editing AI on the server.

export type NailFinish = "gloss" | "matte" | "chrome" | "glitter" | "french" | "ombre" | "cateye";

export type NailDesign = {
  id: string;
  name: string;
  finish: NailFinish;
  base: string; // main colour (swatch)
  accent?: string; // tip / glitter / second colour (swatch)
  service: string; // service id to book this look
  sheer?: number; // how much of the natural nail shows through (opacity 0..1, default 1 = fully opaque)
  look: string; // what the manicure looks like, for the image model
};

export const nailDesigns: NailDesign[] = [
  { id: "classic-red", name: "Classic red", finish: "gloss", base: "#b3121f", service: "gel-nails", look: "an opaque classic true-red gel polish (colour close to #b3121f) with a high-gloss top coat" },
  { id: "milky-pink", name: "Milky pink", finish: "gloss", base: "#f0c4c6", sheer: 0.95, service: "gel-nails", look: "a sheer milky baby-pink gel polish (colour close to #f0c4c6), slightly translucent, with a glossy top coat" },
  { id: "french", name: "French tips", finish: "french", base: "#f1cdc6", accent: "#fbfaf7", sheer: 0.95, service: "gel-nails", look: "a classic French manicure: a sheer natural pink base with a thin, crisp, soft-white smile line on the free edge of each nail, glossy top coat" },
  { id: "babyboomer", name: "Baby boomer", finish: "ombre", base: "#efc2bb", accent: "#fbf6f2", sheer: 0.96, service: "acrylic-nails", look: "a baby boomer ombre: soft nude pink at the cuticle fading smoothly into milky white at the tip, with no hard line, glossy top coat" },
  { id: "cherry-wine", name: "Cherry wine", finish: "gloss", base: "#5a0f1e", service: "gel-nails", look: "an opaque deep cherry-wine burgundy gel polish (colour close to #5a0f1e) with a high-gloss top coat" },
  { id: "chrome", name: "Silver chrome", finish: "chrome", base: "#c9ccd2", accent: "#ffffff", service: "gel-nails", look: "a mirror silver chrome powder finish that reflects the surroundings like polished metal" },
  { id: "gold-glitter", name: "Gold glitter", finish: "glitter", base: "#d8b35f", accent: "#fff3c4", service: "gel-nails", look: "a dense, fine champagne-gold glitter gel polish that sparkles in the light, sealed under a smooth glossy top coat" },
  { id: "lavender", name: "Lavender haze", finish: "gloss", base: "#b9a3e3", service: "gel-nails", look: "an opaque pastel lavender gel polish (colour close to #b9a3e3) with a glossy top coat" },
  { id: "cat-eye", name: "Emerald cat eye", finish: "cateye", base: "#0d3b2e", accent: "#6fe0b3", service: "gel-nails", look: "a deep emerald-green magnetic cat-eye gel polish with a bright, velvety light-green shimmer band running diagonally across each nail, glossy top coat" },
  { id: "black-matte", name: "Black matte", finish: "matte", base: "#1b1a1d", service: "gel-nails", look: "an opaque black polish with a velvety matte top coat, with no shine or reflections" },
  { id: "coral", name: "Summer coral", finish: "gloss", base: "#f36b5a", service: "manicure", look: "an opaque bright summer coral polish (colour close to #f36b5a) with a glossy top coat" },
  { id: "nude", name: "Soft nude", finish: "gloss", base: "#d9a58f", service: "gel-reinforced", look: "a soft, warm nude-beige gel polish (colour close to #d9a58f) with a glossy top coat and a very clean cuticle line" },
  { id: "hot-pink", name: "Hot pink", finish: "gloss", base: "#e2206f", service: "gel-nails", look: "an opaque vivid hot-pink gel polish (colour close to #e2206f) with a glossy top coat" },
  { id: "dusty-rose", name: "Dusty rose", finish: "gloss", base: "#c98089", service: "gel-nails", look: "an opaque dusty rose gel polish (colour close to #c98089) with a glossy top coat" },
  { id: "peach", name: "Peach sorbet", finish: "gloss", base: "#f7a98a", service: "manicure", look: "an opaque soft peach polish (colour close to #f7a98a) with a glossy top coat" },
  { id: "baby-blue", name: "Baby blue", finish: "gloss", base: "#a9cdea", service: "gel-nails", look: "an opaque pastel baby-blue gel polish (colour close to #a9cdea) with a glossy top coat" },
  { id: "sage", name: "Sage green", finish: "gloss", base: "#9db59a", service: "gel-nails", look: "an opaque muted sage-green gel polish (colour close to #9db59a) with a glossy top coat" },
  { id: "navy", name: "Midnight navy", finish: "gloss", base: "#14213f", service: "gel-nails", look: "an opaque deep navy gel polish (colour close to #14213f) with a high-gloss top coat" },
  { id: "chocolate", name: "Chocolate", finish: "gloss", base: "#4a2a20", service: "gel-nails", look: "an opaque rich chocolate-brown gel polish (colour close to #4a2a20) with a high-gloss top coat" },
  { id: "black-gloss", name: "Black gloss", finish: "gloss", base: "#121114", service: "gel-nails", look: "an opaque jet-black gel polish with a mirror-like glossy top coat" },
  { id: "rose-chrome", name: "Rose chrome", finish: "chrome", base: "#e3a9a4", accent: "#fff1ec", service: "gel-nails", look: "a mirror rose-gold chrome powder finish that reflects the surroundings like polished metal" },
  { id: "pink-glitter", name: "Pink glitter", finish: "glitter", base: "#e79ab4", accent: "#ffe3ee", service: "gel-nails", look: "a dense, fine pink glitter gel polish that sparkles in the light, sealed under a smooth glossy top coat" },
  { id: "ruby-cat-eye", name: "Ruby cat eye", finish: "cateye", base: "#4d0a18", accent: "#ff7a8f", service: "gel-nails", look: "a deep ruby-red magnetic cat-eye gel polish with a bright velvety shimmer band running diagonally across each nail, glossy top coat" },
  { id: "white", name: "Milk white", finish: "gloss", base: "#f6f1ea", service: "gel-nails", look: "an opaque soft milk-white gel polish with a glossy top coat" },
];

export type NailShape = "natural" | "round" | "oval" | "square" | "squoval" | "almond" | "coffin" | "stiletto";
export type NailLength = "natural" | "short" | "medium" | "long" | "xl";

/**
 * Shapes the live try-on can draw. `tip` is the width of the free edge and `round` how round its
 * corners are (both 0..1); `min` is the shortest added length (cm) the shape can be filed from.
 */
export const nailShapes: { id: NailShape; name: string; tip: number; round: number; min: number }[] = [
  { id: "natural", name: "My own", tip: 0, round: 0, min: 0 },
  { id: "round", name: "Round", tip: 0.9, round: 0.85, min: 0 },
  { id: "oval", name: "Oval", tip: 0.7, round: 1, min: 0 },
  { id: "square", name: "Square", tip: 1, round: 0.1, min: 0 },
  { id: "squoval", name: "Squoval", tip: 0.96, round: 0.34, min: 0 },
  { id: "almond", name: "Almond", tip: 0.36, round: 1, min: 0.3 },
  { id: "coffin", name: "Coffin", tip: 0.52, round: 0.2, min: 0.6 },
  { id: "stiletto", name: "Stiletto", tip: 0.09, round: 1, min: 0.6 },
];
/** Lengths: how far the nail is built out past the visitor's own nail tip, in cm (the salon can change these). */
export const nailLengths: { id: NailLength; name: string; cm: number }[] = [
  { id: "natural", name: "My own", cm: 0 }, { id: "short", name: "Short", cm: 0.3 }, { id: "medium", name: "Medium", cm: 0.7 },
  { id: "long", name: "Long", cm: 1.2 }, { id: "xl", name: "Extra long", cm: 1.8 },
];

export type NailArt = "none" | "french" | "dots" | "hearts" | "lines" | "flowers" | "stars";
export type NailCharm = "none" | "gems" | "pearls" | "drops" | "bows" | "raised-flower" | "lilac-flower" | "shell";
export const nailArts: { id: NailArt; name: string }[] = [
  { id: "none", name: "None" }, { id: "french", name: "French tip" }, { id: "dots", name: "Dots" }, { id: "hearts", name: "Hearts" },
  { id: "lines", name: "Lines" }, { id: "flowers", name: "Flowers" }, { id: "stars", name: "Stars" },
];
export const nailCharms: { id: NailCharm; name: string }[] = [
  { id: "none", name: "None" }, { id: "gems", name: "Crystals" }, { id: "pearls", name: "Pearls" }, { id: "drops", name: "Dew drops" },
  { id: "bows", name: "Raised bows" }, { id: "raised-flower", name: "Raised pink flowers" },
  { id: "lilac-flower", name: "Raised lilac flowers" }, { id: "shell", name: "Shell ridges" },
];
export const artColours: { id: string; name: string; hex: string }[] = [
  { id: "white", name: "White", hex: "#fbfaf7" }, { id: "black", name: "Black", hex: "#17161a" }, { id: "gold", name: "Gold", hex: "#d9b25c" },
  { id: "silver", name: "Silver", hex: "#cfd2d8" }, { id: "red", name: "Red", hex: "#c2182b" }, { id: "pink", name: "Pink", hex: "#f29bb8" },
];
/** Everything on top of the shade: what the live engine draws. */
export type NailLook = { tip: number; round: number; cm: number; art: NailArt; charm: NailCharm; artColour: string; accent: boolean };

const SHAPE: Record<NailShape, string> = {
  natural: "",
  round: "softly rounded tips",
  oval: "oval tips, narrower than the nail bed and evenly rounded",
  squoval: "square tips with clearly rounded corners (squoval)",
  stiletto: "stiletto tips that taper to a sharp point",
  square: "square tips with straight sides and slightly softened corners",
  almond: "almond-shaped tips that taper to a soft rounded point",
  coffin: "coffin (ballerina) shaped tips that taper and end in a flat edge",
};
const LENGTH: Record<NailLength, string> = {
  natural: "",
  short: "short, ending just past the fingertip",
  medium: "medium length, extending about 5 mm past the fingertip",
  long: "long, extending about 12 mm past the fingertip",
  xl: "extra long, extending about 20 mm past the fingertip",
};

export function nailPrompt(d: NailDesign, shape: NailShape, length: NailLength) {
  const grows = length === "medium" || length === "long" || length === "xl";
  const parts: string[] = [];
  if (shape === "natural" && length === "natural") {
    parts.push("Keep each nail's current shape and length exactly as it is; only the surface of the nail changes.");
  } else {
    parts.push(length === "natural" ? "Keep each nail at its current length." : `Make every nail ${LENGTH[length]}.`);
    parts.push(shape === "natural" ? "Keep the current shape of each nail's tip." : `Give every nail ${SHAPE[shape]}, filed evenly so all nails match.`);
    if (grows) parts.push("The added length is a professionally built extension that grows naturally out of the real nail bed, in the direction and perspective of each finger.");
  }
  const form = parts.join(" ");
  return (
    "Edit this photo so the person has a fresh, professional salon manicure. " +
    `Every visible fingernail is finished with ${d.look}. ${form} ` +
    "The colour sits only on the nail plate: it follows each nail's real outline, curvature and perspective, leaves a hair-thin clean gap at the cuticle and never spills onto the skin. " +
    "Light the nails like the rest of the photo, with believable highlights, soft shadows at the side walls and the same sharpness, grain and depth of field as the original. " +
    "Any nail that is hidden, cropped or seen from the palm side stays as it is. " +
    "Do not change anything else: the hand, the number and position of fingers, skin tone and texture, rings and jewellery, sleeves, background, framing and lighting stay pixel-for-pixel the same. " +
    "The result must look like an unedited real photograph of real nails, never a drawing, sticker or 3D render."
  );
}

export type HairStyle = {
  id: string;
  name: string;
  hint: string;
  swatch: string; // CSS background for the card
  prompt: string;
};

export const haircutColours = [
  { id: "silver", hex: "#c0c0c0", name: "Silver", nameEl: "Ασημί", prompt: "a cool metallic silver-grey with natural shadow roots, bright silver highlights and dimensional strands" },
  { id: "copper", hex: "#a95032", name: "Copper", nameEl: "Χάλκινο", prompt: "a natural warm copper with reddish-gold highlights" },
  { id: "chestnut", hex: "#704634", name: "Chestnut", nameEl: "Καστανό", prompt: "a rich chestnut brown with subtle warm undertones" },
  { id: "honey", hex: "#bc8a50", name: "Honey blonde", nameEl: "Μελί ξανθό", prompt: "a warm honey blonde with soft golden tones" },
  { id: "platinum", hex: "#d9d2c5", name: "Platinum blonde", nameEl: "Πλατινέ ξανθό", prompt: "a cool platinum blonde with soft neutral shadows" },
  { id: "burgundy", hex: "#6b2337", name: "Burgundy", nameEl: "Βυσσινί", prompt: "a deep burgundy wine shade with restrained red-violet undertones" },
  { id: "espresso", hex: "#34251f", name: "Espresso", nameEl: "Εσπρέσο", prompt: "a deep espresso brown that retains fine strand definition" },
] as const;
export type HaircutColour = { id: string; hex: string; name: string; nameEl: string; prompt: string };

// Preset IDs remain stable. Only canonical six-digit sRGB reaches custom prompts and booking notes.
export function resolveHaircutColour(value: unknown): HaircutColour | undefined {
  const preset = haircutColours.find(({ id }) => id === value);
  if (preset) return preset;
  if (typeof value !== "string" || value.length !== 7 || !/^#[0-9a-f]{6}$/i.test(value)) return undefined;
  const hex = value.toUpperCase();
  return { id: hex, hex, name: hex, nameEl: hex,
    prompt: `to match the selected sRGB dye shade ${hex} in naturally lit midtones, with realistic highlights and shadows` };
}

const KEEP_FRAME =
  "Keep precisely the same person, face, facial features, skin colour and texture, expression, pose, crop, camera angle, perspective, subject position and scale, lighting, clothing, accessories and background. " +
  "No zoom, recentering, cropping, skin smoothing, makeup, beauty filter, retouching or restyling of the photo. If there are plain padding borders, keep them exactly where they are. ";
const NATURAL_HAIR =
  "Match the original natural hair colour, highlights, strand detail and density. Keep the look's requested styling, and preserve the original texture wherever the styling does not change it. Match the original sharpness, grain and lighting. ";
const ONLY_HAIR =
  "Change only the haircut or styling and the pixels it covers or exposes. If old hair is removed, reconstruct only the newly exposed neck, ears, clothing or background in place; leave the visible areas untouched. " +
  "Return one realistic photograph: no text, collage, overlay, or drawn hair.";
const COLOUR_STYLE_IDS = new Set(["balayage", "copper", "platinum"]);

export const hairStyles: HairStyle[] = [
  { id: "long-layers", name: "Long layers", hint: "Soft, face-framing", swatch: "linear-gradient(160deg,#6b4a3a,#a9785a)", prompt: "Give this person long, layered hair with soft face-framing layers." },
  { id: "curtain-bangs", name: "Curtain bangs", hint: "Parted fringe", swatch: "linear-gradient(160deg,#4a3328,#8a6249)", prompt: "Give this person shoulder-length hair with soft curtain bangs parted in the middle." },
  { id: "bob", name: "Sleek bob", hint: "Chin length", swatch: "linear-gradient(160deg,#1f1b1a,#4b3d36)", prompt: "Give this person a sleek, glossy chin-length bob." },
  { id: "french-bob", name: "French bob", hint: "Soft ends & wispy bangs", swatch: "linear-gradient(155deg,#302125,#785454)", prompt: "Change only the haircut to a natural chin-length French blunt bob with softly curved ends and eyebrow-grazing wispy bangs. Remove old hair below the jaw and reconstruct only the newly exposed shirt and background." },
  { id: "pixie", name: "Pixie cut", hint: "Short & chic", swatch: "linear-gradient(160deg,#3a2a22,#6e5242)", prompt: "Give this person a short, textured pixie cut. Remove the old hair length; do not hide it behind the neck." },
  { id: "beach-waves", name: "Beach waves", hint: "Loose & effortless", swatch: "linear-gradient(160deg,#8b6b4a,#d3b07c)", prompt: "Give this person loose, effortless beach waves at mid-back length, falling naturally where visible in the existing frame." },
  { id: "curls", name: "Big curls", hint: "Volume & bounce", swatch: "linear-gradient(160deg,#2e211b,#7a5640)", prompt: "Give this person voluminous, bouncy defined curls at shoulder length." },
  { id: "buzz", name: "Buzz cut", hint: "", swatch: "#574741", prompt: "Give this person an even, very short buzz cut with a visible natural hairline." },
  { id: "shag", name: "Layered shag", hint: "", swatch: "#574741", prompt: "Give this person a tousled shag with choppy layers and a feathery fringe." },
  { id: "lob", name: "Blunt lob", hint: "", swatch: "#574741", prompt: "Give this person a blunt collarbone-length long bob with a clean straight baseline." },
  { id: "butterfly", name: "Butterfly layers", hint: "", swatch: "#574741", prompt: "Give this person long butterfly layers with a bouncy blowout and curved face-framing wings." },
  { id: "asymmetric", name: "Asymmetric bob", hint: "", swatch: "#574741", prompt: "Give this person a sharply asymmetric bob, cropped above one ear and angled below the opposite jaw." },
  { id: "bixie", name: "Asymmetric bixie", hint: "", swatch: "#574741", prompt: "Give this person a layered asymmetrical pixie-bob hybrid, tucked at one ear." },
  { id: "long-sleek", name: "Long & sleek", hint: "", swatch: "#574741", prompt: "Give this person long, straight sleek hair with a center part and blunt ends." },
  { id: "ponytail", name: "High ponytail", hint: "", swatch: "#574741", prompt: "Give this person a sleek high ponytail with a long, visible tail falling beside one shoulder." },
  { id: "braided-bun", name: "Braided bun", hint: "", swatch: "#574741", prompt: "Give this person a braided low bun, with visible braids and soft face-framing strands." },
  { id: "low-fade", name: "Low fade", hint: "Short textured crop", swatch: "#574741", prompt: "Give this person a short textured crop with a crisp low skin fade around the ears, blending into a slightly longer forward-combed top." },
  { id: "classic-taper", name: "Classic taper", hint: "Side-parted", swatch: "#574741", prompt: "Give this person a classic scissor taper with softly tapered sides (no skin fade), a defined side part and a longer swept-back top." },
  { id: "bridal-half-up", name: "Bridal half-up", hint: "Twists & soft waves", swatch: "#574741", prompt: "Style this person's hair long and half-up for a wedding, with crown volume, loosely twisted side sections pinned back, and long waves left loose over the shoulders. No veil or accessories." },
  { id: "balayage", name: "Caramel balayage", hint: "Sun-kissed colour", swatch: "linear-gradient(160deg,#5a3e2b,#c89a62 70%,#e6c48f)", prompt: "Keep this person's current haircut and length but colour it with a natural caramel-honey balayage, darker at the roots." },
  { id: "copper", name: "Copper red", hint: "Warm & bold", swatch: "linear-gradient(160deg,#7a2f14,#c4602d)", prompt: "Keep this person's current haircut and length but colour it a rich, glossy copper red." },
  { id: "platinum", name: "Platinum blonde", hint: "Icy & bright", swatch: "linear-gradient(160deg,#cfc6b8,#f4efe6)", prompt: "Keep this person's current haircut and length but colour it an icy platinum blonde." },
  { id: "updo", name: "Event updo", hint: "Elegant bun", swatch: "linear-gradient(160deg,#3b2b23,#9b7457)", prompt: "Style this person's hair into an elegant, polished low bun updo with a few soft face-framing strands." },
];

export function hairPrompt(s: HairStyle, colour?: HaircutColour) {
  if (COLOUR_STYLE_IDS.has(s.id)) return `${KEEP_FRAME}${s.prompt} Change only the hair colour and keep its existing shape and texture. Return one realistic photograph.`;
  if (!colour) return `${KEEP_FRAME}${s.prompt} ${NATURAL_HAIR}${ONLY_HAIR}`;
  const cut = s.prompt.replace(/^Change only the haircut to /, "Change the haircut to ");
  return `${KEEP_FRAME}${cut} Colour only the resulting hair ${colour.prompt}, from roots to ends, in the same edit. ` +
    "Keep believable strand detail, density, highlights and shadows; match the original sharpness, grain and lighting. Do not recolour brows, lashes, skin or any other part of the photograph. " +
    ONLY_HAIR.replace("the haircut or styling", "the haircut, styling and hair colour");
}

// Defaults; the server can override them with TRYON_PER_VISITOR_DAY / TRYON_DAILY_CAP.
export const TRYON_PER_VISITOR_DAY = 8;
export const TRYON_DAILY_CAP = 40;
