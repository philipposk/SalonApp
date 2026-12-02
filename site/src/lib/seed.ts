import type { SalonSettings, Service, Staff, WeekHours } from "./types";

// Default content used until the Supabase tables are filled (and as demo data).
// Prices are starting points: the salon edits them from the staff page.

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
  phone: "",
  email: "info@emilysnailbar.gr",
  address: "Athens, Greece",
  map_url: "https://www.google.com/maps/search/?api=1&query=Emily+Nail+Bar",
  instagram: "https://www.instagram.com/emily_nail_bar/",
  facebook: "https://www.facebook.com/61550421523829/",
  tiktok: "https://www.tiktok.com/@emily_nail_bar_",
  hours: salonHours,
  booking_window_days: 60,
  slot_step_minutes: 15,
  default_theme: "rose-gold",
};

export const seedServices: Service[] = [
  { id: "manicure", category: "Hands", name: "Classic manicure", description: "Shaping, cuticle care and polish. The perfect regular refresh.", duration: 45, price: 15, sort: 1 },
  { id: "gel-nails", category: "Hands", name: "Gel manicure", description: "Long-lasting gel colour with a glossy finish that holds 2–3 weeks.", duration: 60, price: 22, popular: true, sort: 2 },
  { id: "russian-manicure", category: "Hands", name: "Russian manicure", description: "Precision dry cuticle work for the cleanest, longest-lasting result.", duration: 120, price: 30, popular: true, sort: 3 },
  { id: "acrylic-nails", category: "Extensions", name: "Acrylic extensions", description: "Strong, durable length and shape, finished in the colour of your choice.", duration: 90, price: 40, sort: 4 },
  { id: "dip-powder", category: "Extensions", name: "Dip powder", description: "Vibrant, chip-resistant colour that strengthens natural nails.", duration: 75, price: 30, sort: 5 },
  { id: "pedicure", category: "Feet", name: "Pedicure", description: "Exfoliation, shaping, cuticle care, polish and a relaxing foot massage.", duration: 60, price: 25, popular: true, sort: 6 },
  { id: "mani-pedi", category: "Feet", name: "Manicure & pedicure", description: "The full treat: complete hand and foot care in one visit.", duration: 105, price: 38, sort: 7 },
  { id: "mens-manicure", category: "Men", name: "Men's manicure", description: "Tidy shape, cuticle care and an optional matte or clear finish.", duration: 40, price: 15, sort: 8 },
  { id: "mens-pedicure", category: "Men", name: "Men's pedicure", description: "Foot care, nail shaping and massage.", duration: 55, price: 22, sort: 9 },
  { id: "haircut", category: "Hair", name: "Haircut & styling", description: "Consultation, cut and finish to get the look you want.", duration: 60, price: 25, sort: 10 },
  { id: "coiffure", category: "Hair", name: "Event hair styling", description: "Styling and finishing for weddings, parties and special days.", duration: 90, price: 40, sort: 11 },
  { id: "home-visit", category: "At home", name: "Home visit", description: "Any of our services at your place. Travel time included.", duration: 90, price: 50, sort: 12 },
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
    specialties: ["Acrylic", "Dip powder", "French"], service_ids: ["manicure", "gel-nails", "acrylic-nails", "dip-powder", "mens-manicure", "home-visit"],
    photo_url: null, gallery: [], instagram: null,
    hours: [null, null, staffHours[2], staffHours[3], staffHours[4], staffHours[5], staffHours[6]], sort: 2,
  },
  {
    id: "eleni", slug: "eleni", name: "Eleni", title: "Pedicure & care specialist",
    bio: "Eleni's pedicures are the most relaxing hour of the week. Ask her about seasonal colours.",
    specialties: ["Pedicure", "Spa care", "Men's care"], service_ids: ["manicure", "gel-nails", "pedicure", "mani-pedi", "mens-manicure", "mens-pedicure", "home-visit"],
    photo_url: null, gallery: [], instagram: null,
    hours: [null, staffHours[1], staffHours[2], staffHours[3], null, staffHours[5], staffHours[6]], sort: 3,
  },
  {
    id: "sofia", slug: "sofia", name: "Sofia", title: "Hair stylist",
    bio: "Sofia handles cuts and event styling, from everyday polish to wedding-day updos.",
    specialties: ["Cuts", "Updos", "Blow-dry"], service_ids: ["haircut", "coiffure"],
    photo_url: null, gallery: [], instagram: null,
    hours: [null, null, staffHours[2], staffHours[3], staffHours[4], staffHours[5], null], sort: 4,
  },
];
