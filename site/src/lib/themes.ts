// Colour themes, carried over from the app's palette options (Rose Gold, Lavender,
// Gold, Emerald, Sapphire, pastels, charcoal...). Values are "r g b" for Tailwind.
export type Theme = {
  id: string;
  name: string;
  mood: string;
  dark?: boolean;
  vars: { bg: string; surface: string; ink: string; muted: string; line: string; accent: string; "accent-ink": string; soft: string };
};

export const themes: Theme[] = [
  { id: "marble", name: "Blush Marble", mood: "The studio look: blush marble and burgundy", vars: { bg: "250 241 237", surface: "255 251 248", ink: "60 20 27", muted: "128 92 94", line: "235 214 205", accent: "96 23 29", "accent-ink": "255 247 244", soft: "240 220 211" } },
  { id: "rose-gold", name: "Rose Gold", mood: "Warm, soft and classic", vars: { bg: "253 248 245", surface: "255 255 255", ink: "43 31 33", muted: "120 99 101", line: "236 223 219", accent: "183 110 121", "accent-ink": "255 255 255", soft: "248 232 230" } },
  { id: "blush", name: "Pastel Pink", mood: "Sweet and playful", vars: { bg: "255 246 249", surface: "255 255 255", ink: "58 30 44", muted: "128 92 110", line: "245 220 232", accent: "219 92 146", "accent-ink": "255 255 255", soft: "255 226 238" } },
  { id: "lavender", name: "Lavender", mood: "Calm and dreamy", vars: { bg: "248 246 255", surface: "255 255 255", ink: "37 31 60", muted: "102 94 130", line: "228 222 245", accent: "124 92 196", "accent-ink": "255 255 255", soft: "236 230 255" } },
  { id: "champagne", name: "Gold", mood: "Elegant and luxe", vars: { bg: "251 248 241", surface: "255 255 255", ink: "38 33 24", muted: "112 102 82", line: "233 225 205", accent: "166 128 52", "accent-ink": "255 255 255", soft: "245 236 212" } },
  { id: "coral", name: "Coral", mood: "Sunny and fresh", vars: { bg: "255 249 246", surface: "255 255 255", ink: "51 30 24", muted: "125 96 86", line: "247 224 214", accent: "226 101 74", "accent-ink": "255 255 255", soft: "255 230 220" } },
  { id: "emerald", name: "Emerald", mood: "Natural and serene", vars: { bg: "245 250 247", surface: "255 255 255", ink: "22 40 32", muted: "84 110 98", line: "214 232 222", accent: "36 128 88", "accent-ink": "255 255 255", soft: "219 240 228" } },
  { id: "sapphire", name: "Sapphire", mood: "Crisp and modern", vars: { bg: "246 248 253", surface: "255 255 255", ink: "22 30 54", muted: "86 98 128", line: "220 227 243", accent: "40 84 190", "accent-ink": "255 255 255", soft: "224 233 252" } },
  { id: "noir", name: "Charcoal", mood: "Bold, after-dark", dark: true, vars: { bg: "22 20 22", surface: "34 31 34", ink: "244 238 236", muted: "176 164 164", line: "58 53 56", accent: "226 160 170", "accent-ink": "34 20 24", soft: "52 42 46" } },
  { id: "midnight", name: "Navy", mood: "Deep and polished", dark: true, vars: { bg: "14 21 38", surface: "22 31 52", ink: "236 240 250", muted: "160 172 200", line: "42 54 82", accent: "232 196 120", "accent-ink": "28 24 12", soft: "34 46 74" } },
];

export function themeCss(t: Theme) {
  return Object.entries(t.vars).map(([k, v]) => `--${k}:${v};`).join("");
}
