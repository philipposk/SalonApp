import type { SalonSettings, Service, Staff, WeekHours } from "./types";

// Default content used until the Supabase tables are filled (and as demo data).
// Prices from the salon's own price list (Dec 2026). Durations are estimates; edit them from /admin.

const salonHours: WeekHours = [
  null,
  { open: "10:00", close: "20:00" },
  { open: "10:00", close: "20:00" },
  { open: "10:00", close: "20:00" },
  { open: "10:00", close: "20:00" },
  { open: "10:00", close: "20:00" },
  { open: "10:00", close: "16:00" },
];

export const seedSettings: SalonSettings = {
  name: "Emily Nail Bar",
  tagline: "Nails, done beautifully.",
  about:
    "A calm, bright little studio for hands and feet. We use professional-grade products, sterilise every tool, and take the time to get the shape, colour and finish exactly right.",
  phone: "+30 21 3099 0353",
  email: "",
  address: "Λεωφόρος Κύπρου 6, 162 32 Βύρωνας, Αθήνα",
  map_url: "https://www.google.com/maps/search/?api=1&query=Emily+Nail+Bar",
  instagram: "https://www.instagram.com/emily_nail_bar/",
  facebook: "https://www.facebook.com/61550421523829/",
  tiktok: "https://www.tiktok.com/@emily_nail_bar_",
  hours: salonHours,
  booking_window_days: 60,
  slot_step_minutes: 15,
  default_theme: "marble",
};

export const seedServices: Service[] = [
  { id: "mani-care", category: "Μανικιούρ", name: "Μανικιούρ μόνο περιποίηση", description: "Manicure, care only: shaping, cuticles and hand cream. No colour.", duration: 30, price: 10, sort: 1 },
  { id: "manicure", category: "Μανικιούρ", name: "Μανικιούρ απλή βαφή", description: "Manicure with classic polish.", duration: 40, price: 15, sort: 2 },
  { id: "gel-nails", category: "Μανικιούρ", name: "Μανικιούρ ημιμόνιμο", description: "Gel polish manicure that lasts 2–3 weeks.", duration: 60, price: 17, popular: true, sort: 3 },
  { id: "gel-reinforced", category: "Μανικιούρ", name: "Μανικιούρ ενισχυμένο ημιμόνιμο", description: "Gel manicure with a strengthening base for weak or short nails.", duration: 75, price: 20, popular: true, sort: 4 },
  { id: "builder", category: "Μανικιούρ", name: "Φυσική ενίσχυση", description: "Builder gel on your natural nails for strength and a perfect shape.", duration: 75, price: 25, sort: 5 },
  { id: "extensions-fill", category: "Μανικιούρ", name: "Συντήρηση τεχνητών", description: "Fill and rebalance of your existing extensions.", duration: 90, price: 30, sort: 6 },
  { id: "acrylic-nails", category: "Μανικιούρ", name: "Τοποθέτηση τεχνητών", description: "New set of extensions, shaped and finished in the colour you want.", duration: 120, price: 40, popular: true, sort: 7 },
  { id: "pedi-care", category: "Πεντικιούρ", name: "Πεντικιούρ μόνο περιποίηση", description: "Pedicure, care only: soak, shaping, cuticles and exfoliation.", duration: 40, price: 17, sort: 8 },
  { id: "pedicure", category: "Πεντικιούρ", name: "Πεντικιούρ απλή βαφή", description: "Pedicure with classic polish.", duration: 50, price: 19, sort: 9 },
  { id: "pedi-gel", category: "Πεντικιούρ", name: "Πεντικιούρ ημιμόνιμο", description: "Pedicure with gel polish that lasts for weeks.", duration: 60, price: 22, popular: true, sort: 10 },
  { id: "french-ombre", category: "Extra", name: "Γαλλικό ή ombré", description: "French tips or ombré, added to any manicure.", duration: 10, price: 2, sort: 11 },
  { id: "nail-art", category: "Extra", name: "Χτιστά σχέδια", description: "Built-up 3D designs, added to any manicure.", duration: 15, price: 5, sort: 12 },
  { id: "gel-removal", category: "Extra", name: "Αφαίρεση ημιμόνιμου", description: "Gentle removal of gel polish.", duration: 10, price: 5, sort: 13 },
  { id: "gel-removal-cut", category: "Extra", name: "Αφαίρεση ημιμόνιμου & κόψιμο νυχιών", description: "Gel removal plus trimming and shaping.", duration: 15, price: 10, sort: 14 },
  { id: "extensions-removal", category: "Extra", name: "Αφαίρεση τεχνητών νυχιών", description: "Safe removal of extensions.", duration: 20, price: 10, sort: 15 },
];

const staffHours: WeekHours = salonHours;

export const seedStaff: Staff[] = [
  {
    id: "emily", slug: "emily", name: "Emily", title: "Founder & nail artist",
    bio: "Emily opened the studio to create a place where every detail matters. She loves clean Russian manicures and soft, natural shapes.",
    specialties: ["Russian manicure", "Gel", "Nail art"], service_ids: [],
    photo_url: null, gallery: [], instagram: "https://www.instagram.com/emily_nail_bar/", hours: staffHours, sort: 1,
  },
  {
    id: "maria", slug: "maria", name: "Maria", title: "Senior nail technician",
    bio: "Maria is our extensions expert: sculpted acrylics, perfect apexes and long-lasting shape.",
    specialties: ["Acrylic", "Dip powder", "French"], service_ids: [],
    photo_url: null, gallery: [], instagram: null,
    hours: [null, null, staffHours[2], staffHours[3], staffHours[4], staffHours[5], staffHours[6]], sort: 2,
  },
  {
    id: "eleni", slug: "eleni", name: "Eleni", title: "Pedicure & care specialist",
    bio: "Eleni's pedicures are the most relaxing hour of the week. Ask her about seasonal colours.",
    specialties: ["Pedicure", "Spa care", "Men's care"], service_ids: [],
    photo_url: null, gallery: [], instagram: null,
    hours: [null, staffHours[1], staffHours[2], staffHours[3], null, staffHours[5], staffHours[6]], sort: 3,
  },
];
