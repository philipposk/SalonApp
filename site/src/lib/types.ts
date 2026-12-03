export type Service = {
  id: string;
  category: string;
  name: string;
  description: string;
  name_en?: string | null;
  description_en?: string | null;
  duration: number; // minutes
  price: number; // EUR, "from" price
  popular?: boolean;
  sort?: number;
};

export type DayHours = { open: string; close: string } | null; // null = day off
export type WeekHours = DayHours[]; // index 0 = Sunday ... 6 = Saturday

export type Staff = {
  id: string;
  slug: string;
  name: string;
  title: string;
  bio: string;
  specialties: string[];
  service_ids: string[]; // empty = can do every service
  photo_url: string | null;
  gallery: string[];
  instagram: string | null;
  hours: WeekHours;
  email?: string | null;
  is_admin?: boolean;
  active?: boolean;
  listed?: boolean;
  sort?: number;
};

export type SalonSettings = {
  name: string;
  tagline: string;
  about: string;
  phone: string;
  email: string;
  address: string;
  map_url: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  hours: WeekHours;
  booking_window_days: number;
  slot_step_minutes: number;
  default_theme: string; // older single setting, still read as the light theme when `themes` is empty
  themes?: import("./themes").ThemeSettings; // Admin > Themes
  club?: Partial<import("./club").ClubCfg>;
  verify_email?: boolean; // admin switch: email code before a website booking counts
  tryon?: TryOnCfg; // nail try-on: hand retouch and what the salon offers
  mail?: { client?: boolean; salon?: boolean }; // booking emails (sent by the database); both on unless switched off
  home_fx?: HomeFx; // admin switch: what floats and falls over the home page
  simple?: boolean; // admin switch: simple mode (on unless switched off) hides the shop, club, gift cards and hair try-on
};
export const isSimple = (s?: { simple?: boolean }) => s?.simple !== false;

/**
 * Nail try-on. Hand retouch ("beautify"): `user` shows visitors a switch; level is 0-100.
 * What the salon offers: `shapes`, `arts`, `charms` list what is switched OFF (so new options show
 * up by themselves); `lengths` holds each length's cm past the nail tip, 0 = not offered.
 */
export type TryOnCfg = { beautify?: "on" | "off" | "user"; level?: number; animated?: boolean; no_shapes?: string[]; no_arts?: string[]; no_charms?: string[]; lengths?: Record<string, number> };
export const defaultLengths: Record<string, number> = { short: 0.3, medium: 0.7, long: 1.2, xl: 1.8 };
export const tryOnCfg = (s?: { tryon?: TryOnCfg }) => {
  const t = s?.tryon ?? {};
  const level = typeof t.level === "number" && isFinite(t.level) ? Math.max(0, Math.min(100, t.level)) : 60;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const lengths: Record<string, number> = {};
  for (const k of Object.keys(defaultLengths)) { const v = t.lengths?.[k]; lengths[k] = typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(4, v)) : defaultLengths[k]; }
  return { beautify: t.beautify === "off" || t.beautify === "user" ? t.beautify : ("on" as const), level, animated: !!t.animated, no_shapes: list(t.no_shapes), no_arts: list(t.no_arts), no_charms: list(t.no_charms), lengths };
};

// Home page effects. Any mix can be on; all off leaves only the marble.
export type HomeFx = {
  nails?: boolean; // floating nail tips
  pearls?: boolean; // floating pearls
  glitter?: boolean; // falling glitter (sticks to the nails it lands on)
  snow?: boolean; // falling snow
  nail_shape?: "natural" | "pointy"; // pointy almond tips are the Halloween look
  hero_nails?: boolean; // two big 3D nails at the top of the home page
};
export const defaultHomeFx: Required<HomeFx> = { hero_nails: true, nails: true, pearls: false, glitter: true, snow: false, nail_shape: "natural" };

export type Busy = { staff_id: string; starts_at: string; ends_at: string };

export type BookingRequest = {
  service_ids: string[];
  staff_id: string | "any";
  starts_at: string; // ISO
  name: string;
  phone: string;
  email: string;
  notes: string;
};

export type BookingResult =
  | { ok: true; id: string; staff_id: string; staff_name: string; starts_at: string; ends_at: string; token?: string; demo?: boolean }
  | { ok: false; error: string };

export type Product = {
  id: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  name_en?: string | null;
  description_en?: string | null;
  price: number;
  image: string | null;
  in_stock: boolean;
  active?: boolean;
  sort?: number;
};

export type CartLine = { id: string; qty: number };
