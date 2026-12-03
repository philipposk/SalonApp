import type { Product, SalonSettings, Service, Staff, WeekHours } from "./types";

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
  show_staff_socials: true,
  facebook: "https://www.facebook.com/61550421523829/",
  tiktok: "https://www.tiktok.com/@emily_nail_bar_",
  hours: salonHours,
  booking_window_days: 60,
  slot_step_minutes: 15,
  default_theme: "marble",
};

export const seedServices: Service[] = [
  { id: "mani-care", category: "Μανικιούρ", name: "Μανικιούρ μόνο περιποίηση", description: "Περιποίηση χεριών: λίμα, πετσάκια και κρέμα, χωρίς χρώμα.", name_en: "Manicure, care only", description_en: "Manicure, care only: shaping, cuticles and hand cream. No colour.", duration: 30, price: 10, sort: 1 },
  { id: "manicure", category: "Μανικιούρ", name: "Μανικιούρ απλή βαφή", description: "Μανικιούρ με κλασική βαφή.", name_en: "Manicure with polish", description_en: "Manicure with classic polish.", duration: 40, price: 15, sort: 2 },
  { id: "gel-nails", category: "Μανικιούρ", name: "Μανικιούρ ημιμόνιμο", description: "Ημιμόνιμο που κρατά 2 με 3 εβδομάδες.", name_en: "Gel manicure", description_en: "Gel polish manicure that lasts 2–3 weeks.", duration: 60, price: 17, popular: true, sort: 3 },
  { id: "gel-reinforced", category: "Μανικιούρ", name: "Μανικιούρ ενισχυμένο ημιμόνιμο", description: "Ημιμόνιμο με ενισχυμένη βάση για αδύναμα ή κοντά νύχια.", name_en: "Reinforced gel manicure", description_en: "Gel manicure with a strengthening base for weak or short nails.", duration: 75, price: 20, popular: true, sort: 4 },
  { id: "builder", category: "Μανικιούρ", name: "Φυσική ενίσχυση", description: "Builder gel στο φυσικό νύχι για αντοχή και τέλειο σχήμα.", name_en: "Natural nail strengthening", description_en: "Builder gel on your natural nails for strength and a perfect shape.", duration: 75, price: 25, sort: 5 },
  { id: "extensions-fill", category: "Μανικιούρ", name: "Συντήρηση τεχνητών", description: "Συμπλήρωση και διόρθωση των τεχνητών νυχιών σας.", name_en: "Extensions refill", description_en: "Fill and rebalance of your existing extensions.", duration: 90, price: 30, sort: 6 },
  { id: "acrylic-nails", category: "Μανικιούρ", name: "Τοποθέτηση τεχνητών", description: "Νέο σετ τεχνητών νυχιών, στο σχήμα και το χρώμα που θέλετε.", name_en: "New set of extensions", description_en: "New set of extensions, shaped and finished in the colour you want.", duration: 120, price: 40, popular: true, sort: 7 },
  { id: "pedi-care", category: "Πεντικιούρ", name: "Πεντικιούρ μόνο περιποίηση", description: "Περιποίηση ποδιών: μπάνιο, λίμα, πετσάκια και απολέπιση.", name_en: "Pedicure, care only", description_en: "Pedicure, care only: soak, shaping, cuticles and exfoliation.", duration: 40, price: 17, sort: 8 },
  { id: "pedicure", category: "Πεντικιούρ", name: "Πεντικιούρ απλή βαφή", description: "Πεντικιούρ με κλασική βαφή.", name_en: "Pedicure with polish", description_en: "Pedicure with classic polish.", duration: 50, price: 19, sort: 9 },
  { id: "pedi-gel", category: "Πεντικιούρ", name: "Πεντικιούρ ημιμόνιμο", description: "Πεντικιούρ με ημιμόνιμο που κρατά εβδομάδες.", name_en: "Gel pedicure", description_en: "Pedicure with gel polish that lasts for weeks.", duration: 60, price: 22, popular: true, sort: 10 },
  { id: "french-ombre", category: "Extra", name: "Γαλλικό ή ombré", description: "Γαλλικό ή ombré, σε οποιοδήποτε μανικιούρ.", name_en: "French or ombré", description_en: "French tips or ombré, added to any manicure.", duration: 10, price: 2, sort: 11 },
  { id: "nail-art", category: "Extra", name: "Χτιστά σχέδια", description: "Χτιστά 3D σχέδια, σε οποιοδήποτε μανικιούρ.", name_en: "3D nail art", description_en: "Built-up 3D designs, added to any manicure.", duration: 15, price: 5, sort: 12 },
  { id: "gel-removal", category: "Extra", name: "Αφαίρεση ημιμόνιμου", description: "Απαλή αφαίρεση ημιμόνιμου.", name_en: "Gel removal", description_en: "Gentle removal of gel polish.", duration: 10, price: 5, sort: 13 },
  { id: "gel-removal-cut", category: "Extra", name: "Αφαίρεση ημιμόνιμου & κόψιμο νυχιών", description: "Αφαίρεση ημιμόνιμου, κόψιμο και σχήμα.", name_en: "Gel removal and trim", description_en: "Gel removal plus trimming and shaping.", duration: 15, price: 10, sort: 14 },
  { id: "extensions-removal", category: "Extra", name: "Αφαίρεση τεχνητών νυχιών", description: "Ασφαλής αφαίρεση τεχνητών νυχιών.", name_en: "Extensions removal", description_en: "Safe removal of extensions.", duration: 20, price: 10, sort: 15 },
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

// Starter shop catalogue (prices are estimates until the salon edits them in /admin).
const p = (id: string, name: string, brand: string, category: string, description: string, price: number, name_en: string, description_en: string): Product =>
  ({ id, name, brand, category, description, price, name_en: name_en === name ? null : name_en, description_en, image: null, in_stock: true });
export const seedProducts: Product[] = [
  p("opi-big-red-apple", "Nail Lacquer Big Red Apple 15ml", "OPI", "Νύχια", "Το κλασικό κόκκινο της OPI, με μεγάλη διάρκεια.", 13.2, "Nail Lacquer Big Red Apple 15ml", "The classic true red in OPI's long-wear lacquer."),
  p("opi-infinite-bubble-bath", "Infinite Shine Bubble Bath 15ml", "OPI", "Νύχια", "Διάφανο ροζ nude με λάμψη σαν gel, χωρίς λάμπα.", 15.4, "Infinite Shine Bubble Bath 15ml", "Sheer pink nude with a gel-like shine, no lamp needed."),
  p("essie-ballet-slippers", "Ballet Slippers 13.5ml", "Essie", "Νύχια", "Το διάσημο απαλό διάφανο ροζ.", 11, "Ballet Slippers 13.5ml", "The iconic soft sheer pink."),
  p("essie-gel-couture-wicked", "Gel Couture Wicked 13.5ml", "Essie", "Νύχια", "Βαθύ κόκκινο του κρασιού με φινίρισμα σαν gel.", 13.2, "Gel Couture Wicked 13.5ml", "Deep wine red with a gel-like finish."),
  p("cnd-solaroil", "SolarOil Cuticle Oil 15ml", "CND", "Νύχια", "Λάδι με jojoba και βιταμίνη E για απαλά πετσάκια και πιο δυνατά νύχια.", 16.5, "SolarOil Cuticle Oil 15ml", "Jojoba and vitamin E oil for soft cuticles and stronger nails."),
  p("apivita-cuticle-oil", "Nail & Cuticle Oil 15ml", "Apivita", "Νύχια", "Θρεπτικό λάδι με αμύγδαλο και πρόπολη.", 15.4, "Nail & Cuticle Oil 15ml", "Nourishing oil with almond and propolis."),
  p("nail-files", "Λίμες 180/240, σετ των 10", "Emily Nail Bar", "Νύχια", "Οι ίδιες επαγγελματικές λίμες που χρησιμοποιούμε στο studio.", 6, "Nail files 180/240, set of 10", "The same professional files we use in the studio."),
  p("apivita-honey-shampoo", "Herbs & Honey Shampoo 250ml", "Apivita", "Μαλλιά", "Ενυδατικό σαμπουάν για ξηρά μαλλιά.", 18.15, "Herbs & Honey Shampoo 250ml", "Moisturising shampoo for dry hair."),
  p("apivita-propolis-mask", "Propolis Hair Mask 200ml", "Apivita", "Μαλλιά", "Μάσκα επανόρθωσης για ταλαιπωρημένα και βαμμένα μαλλιά.", 24.2, "Propolis Hair Mask 200ml", "Repairing mask for damaged and coloured hair."),
  p("korres-argan-oil", "Argan & Olive Hair Oil 100ml", "Korres", "Μαλλιά", "Ελαφρύ λάδι για λάμψη και έλεγχο του φριζαρίσματος.", 26.4, "Argan & Olive Hair Oil 100ml", "Light oil for shine and frizz control."),
  p("gift-card-30", "Δωροκάρτα 30€", "Emily Nail Bar", "Δώρο", "Δωροκάρτα για οποιαδήποτε υπηρεσία ή προϊόν στο studio.", 30, "Gift card 30€", "A gift card for any treatment or product in the studio."),
  p("gift-card-50", "Δωροκάρτα 50€", "Emily Nail Bar", "Δώρο", "Δωροκάρτα για οποιαδήποτε υπηρεσία ή προϊόν στο studio.", 50, "Gift card 50€", "A gift card for any treatment or product in the studio."),
];
