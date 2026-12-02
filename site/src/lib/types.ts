export type Service = {
  id: string;
  category: "Hands" | "Feet" | "Extensions" | "Men" | "Hair" | "At home";
  name: string;
  description: string;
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
  default_theme: string;
};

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
