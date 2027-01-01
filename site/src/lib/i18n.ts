// Greek is the default language; English is one tap away in the header.
export type Lang = "el" | "en";
export const LANGS: Lang[] = ["el", "en"];
export const LANG_COOKIE = "lang";
export const isLang = (v: unknown): v is Lang => v === "el" || v === "en";
export const locale = (l: Lang) => (l === "el" ? "el-GR" : "en-GB");

const en = {
  theme: { more: "More themes", auto: "Automatic", autoSub: "Follows your device, light or dark", pick: "Pick your colours", close: "Close", toLight: "Switch to light colours", toDark: "Switch to dark colours" },
  nav: { about: "About", services: "Services", team: "Team", gallery: "Our work", shop: "Shop", tryon: "Try on", visit: "Visit", book: "Book now", bookShort: "Book", call: "Call", menu: "Menu", other: "Ελληνικά", otherShort: "ΕΛ" },
  meta: { title: "Nail salon in Vyronas, Athens, online booking", desc: "Manicure, pedicure and acrygel, hair studio, lash lift and brow lamination in Vyronas, Athens. Book online in seconds." },
  home: {
    heroScript: "New look, same love",
    heroKicker: "Nail & beauty studio · Vyronas",
    heroTitle: "A little time for you.",
    homeNav: "Explore the studio",
    aboutTitle: "Get to know our studio",
    aboutText: "Manicure, pedicure and nail art downstairs. Upstairs, The Loft is home to our hair studio.",
    aboutKicker: "The studio",
    nailPhoto: "Burgundy nail art by Emily Nail Bar",
    heroText: "Manicure, pedicure and acrygel, hair studio, lash lift and brow lamination, at Kyprou 6 in Vyronas.",
    book: "Book an appointment", prices: "See prices", quick: "Quick book",
    pricesScript: "Price list", pricesTitle: "Services & prices",
    pricesSub: "Extras can be added to any service.",
    popular: "Popular", min: "min",
    extraCats: [
      { title: "The Loft hair studio", items: [{ name: "Haircut and styling", desc: "Cut, blow-dry and styling for every occasion." }, { name: "Hair wash", desc: "Call the salon to arrange a hair wash." }, { name: "Colour", desc: "Colour, highlights and toning." }] },
      { title: "Lashes & brows", items: [{ name: "Lash lift", desc: "Lifted, curled lashes that last for weeks." }, { name: "Brow lamination", desc: "Full, groomed brows that stay in place." }] },
    ],
    askPrice: "Ask us", extraNote: "Hair, lash and brow appointments are booked by phone:",
    alsoA: "Also at the studio: ", alsoB: "hair studio, lash lift and brow lamination", alsoC: " to book these.", callUs: "Call us", callN: (p: string) => `Call ${p}`,
    // The service board by the salon's front door, as real text (same order as on the board).
    signAlt: "The Emily Nail Bar sign above the door", signTitle: "Services",
    sign: [
      { script: "Emily", caps: "Nail bar", items: [{ name: "Manicure" }, { name: "Pedicure" }, { name: "Nail extensions" }, { name: "Refill" }, { name: "Nail Art" }, { name: "Lash Lift" }, { name: "Brow Lift" }] },
      { script: "The Loft", caps: "Hair studio", items: [{ name: "Colour" }, { name: "Balayage" }, { name: "Highlights" }, { name: "Haircut", note: "men, women, kids" }, { name: "Everyday styling" }, { name: "Bridal styling" }] },
    ] as { script: string; caps: string; items: { name: string; note?: string }[] }[],
    studioScript: "A new chapter", studioTitle: "Our new studio",
    studioSub: "With lots of love, care and meraki we created a brand new space, even more beautiful, warm and special.",
    studioAlt: "Inside Emily Nail Bar",
    teamScript: "Our team", teamTitle: "The hands behind the nails",
    teamQuote: "“I wouldn't trade this team for any treasure!”", teamSub: "Choose your favourite when you book, or let us match you with whoever is free first.",
    teamAlt: "The Emily Nail Bar team", viewProfile: "View profile and book",
    galleryScript: "Fresh from the studio", galleryTitle: "Our work",
    gallerySub: "Nail designs add beauty and style, making every manicure special.", moreIg: "See more on Instagram", nailsAlt: "Nails at Emily Nail Bar", by: "by",
    shopScript: "Take it home", shopTitle: "Shop", shopSub: "Polishes, oils and hair care we use ourselves. Reserve online, pay when you pick up.", shopAll: "See all products",
    tryScript: "Try before you book", tryTitle: "Virtual try-on", trySub: "Snap a photo of your hand to try our nail designs, or a selfie to preview a new cut or colour, before you book.",
    tryNails: "Try nail designs", tryHair: "Try hairstyles",
    themeScript: "Make it yours", themeTitle: "Choose your colours", themeSub: "Tap a palette to restyle the whole site. We'll remember your pick on this device.",
    visitScript: "Can't wait to welcome you", visitTitle: "Visit us", bookVisit: "Book a visit", directions: "Directions", hours: "Opening hours",
  },
  cat: { "Μανικιούρ": "Manicure", "Πεντικιούρ": "Pedicure", "Extra": "Extras", "Νύχια": "Nails", "Μαλλιά": "Hair", "Μανικιούρ & πεντικιούρ": "Manicure & pedicure", "Άνδρες": "Men", "Στο σπίτι": "At home", "Δώρο": "Gifts" } as Record<string, string>,
  days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], closed: "Closed",
  footer: { contact: "Contact", hours: "Opening hours", manage: "Manage a booking", times: "Free times", shop: "Shop", terms: "Terms", privacy: "Privacy" },
  book: {
    steps: ["Services", "Professional", "Date & time", "Your details"],
    whatTitle: "What would you like?", whatSub: "Pick one or more.", all: "All",
    whoTitle: "Who would you like?", whoSub: "Choose a favourite, or get the earliest time with anyone on the team.",
    anyone: "Anyone available", anyoneSub: "Most choice of times", onlyEligible: "Only showing people who do every service you picked.",
    timeTitle: "Pick a time", timeSub: (who: string) => `Available appointments with ${who}.`, anyoneLower: "anyone available",
    loadErr: "We couldn't load free times right now.", loadingTimes: "Finding free times…", tryAgain: "Try again",
    morning: "Morning", afternoon: "Afternoon", evening: "Evening",
    noTimes: "No free times on this day. Try another date", noTimesAny: " or choose “Anyone available”",
    full: "Full", fullDay: "Every time on this day is booked.", takenTime: (t: string) => `${t}, booked`, wantedGone: (w: string) => `${w} isn't available any more. The free times are below.`,
    allFull: "We're fully booked for now", allFullSub: "New dates open soon. Call us and we'll let you know if a time frees up.", callN: (p: string) => `Call ${p}`,
    codeSent: (e: string) => `We sent a code to ${e}. Enter it to confirm your booking.`, codePh: "Code from the email", codeConfirm: "Confirm booking", codeResend: "Send a new code", codeChange: "Change email", detailsTitle: "Almost done", checkDetails: "Your details were filled in from the link. Please check them, then confirm.", detailsSub: "We'll only use these to confirm and remind you about your visit.",
    name: "First name and surname", mobile: "Mobile phone", email: "Email for reminders (optional)", notes: "Notes (optional): colour ideas, allergies, nail length", notesPh: "Colour ideas, allergies, nail length…",
    booking: "Booking…", confirmBooking: "Confirm booking", confirm: "Confirm", policy: "Free cancellation up to 24 hours before. By booking you agree to our salon policy.",
    skip: "Skip", next: "Continue", back: "Back", choose: "Choose a service",
    visit: "Your visit", nothing: "Nothing selected yet.", with: "With", when: "When", duration: "Duration", total: "Total (pay in salon)",
    moving: "Change the time", movingSub: (s: string) => `Your booking: ${s}. Pick a new time. The old one is released when you confirm.`, confirmMove: "Confirm new time", moved: "Time changed!",
    booked: "You're booked!", bookedSub: (day: string, time: string, who: string) => `${day} at ${time} with ${who}`,
    demo: "Preview mode: this booking wasn't saved.", addApple: "Add to calendar", addGoogle: "Add to Google Calendar",
    needCancel: "Need to cancel?", manage: "Manage your booking", saveLink: "(save this link).", home: "Back to home",
    calTitle: (s: string, n: string) => `${s} at ${n}`, calDesc: (w: string, p: string) => `With ${w}.${p ? ` Call ${p} to change.` : ""}`,
    needsMain: "Add a manicure or pedicure too.",
    flags: { two_mani: "Two manicures together. Intended?", two_pedi: "Two pedicures together. Intended?", two_same: "Two similar services. Intended?", extra_no_colour: "French and nail art need a polish service.", two_removals: "Two removals. Intended?", remove_and_fill: "Removal and refill together. Intended?" } as Record<string, string>,
    didYouMean: (e: string) => `Did you mean ${e}?`, memberOff: (p: number) => `-${p}% for members`,
  },
  manage: {
    title: "Your booking", loading: "Loading…", notFound: "We couldn't find this booking. Use the link from your confirmation, or call the salon.",
    noLink: "Your booking confirmation screen showed your personal management link. If you provided an email address, you may also have received it there. If you don't have the link, contact the salon to change or cancel.", call: "Call the salon", bookNew: "Book an appointment",
    at: "at", with: "with", cancel: "Cancel booking", cancelAsk: (w: string) => `Cancel your booking on ${w}?`, another: "Book another time", change: "Change time",
    changeServices: "Want different services? Cancel this booking and book again.",
    cancelled: "Your booking is cancelled and the time is free for someone else. Hope to see you soon!", cantCancel: "Could not cancel.",
    status: { confirmed: "Confirmed", cancelled: "Cancelled", done: "Completed", no_show: "Missed" } as Record<string, string>,
  },
  team: { back: "The team", bookWith: (n: string) => `Book with ${n}`, worksOn: "Works on", bookService: (n: string) => `Book a service with ${n}`, recent: "Recent work", soon: "Photos coming soon.", workBy: (n: string) => `Work by ${n}` },
  shop: {
    script: "Take it home", title: "Shop", sub: "The products we use and love. Reserve online and pay when you pick them up at the studio in Vyronas.",
    empty: "New products are on their way. Ask us at the studio.", back: "Shop",
    add: "Add to bag", added: "Added to bag", view: (n: number) => `View bag (${n})`, out: "Out of stock",
    keep: "Reserve online and pay when you collect it at the studio. We'll keep it aside for you for 7 days.",
    bag: "Your bag", bagEmpty: "Your bag is empty.", browse: "Browse the shop", total: "Total", payAt: "Pay at the studio when you pick up. Cash or card.",
    reserveTitle: "Reserve for pickup", notesPh: "e.g. I'll come by on Saturday", notes: "Notes (optional)",
    reserving: "Reserving…", reserve: (t: string) => `Reserve, pay ${t} at pickup`,
    done: "Reserved", doneSub: (t: string) => `We'll keep your products aside for 7 days. Pay ${t} when you pick them up.`,
    demo: "Preview mode: this reservation wasn't saved.", backShop: "Back to the shop", less: "One less", more: "One more",
    bagLabel: (n: number) => `Bag, ${n} items`, gone: "These products are no longer available. Please refresh the shop.",
  },
  errors: {
    slot: "Someone just booked that time. Please pick another slot.", hours: "That time is outside working hours. Please pick another slot.",
    past: "That time has already passed.", notFound: "We couldn't find that booking.", generic: "Something went wrong. Please try again or call us.", offline: "There is no connection right now. Check your internet and try again.", unsure: "The connection was lost, so we don't know yet if your booking went through. Press the button again: you won't be booked twice.",
    full: "That day is fully booked. Please pick another day.", far: "That date is too far ahead to book online yet.",
    bad_phone: "Please enter a real mobile number, e.g. 69XX XXX XXX.", too_many: "This number already has several bookings. Please call us to book more.", need_surname: "Please enter both your first name and your surname.", rate_limited: "Too many bookings were just made from this connection. Please try again in an hour, or call us.", need_code: "Please confirm your email with the code we sent you.", code_email: "For this booking we need an email. We'll send you a code to confirm it.", bad_code: "That code didn't work. Check it or send a new one.", send_fail: "We couldn't send the code. Please try again in a minute.",
    gone: "These products are no longer available. Please refresh the shop.",
  },
};

export type Dict = typeof en;

const el: Dict = {
  theme: { more: "Περισσότερα θέματα", auto: "Αυτόματο", autoSub: "Ακολουθεί τη συσκευή σας, φωτεινό ή σκούρο", pick: "Διαλέξτε χρώματα", close: "Κλείσιμο", toLight: "Φωτεινό θέμα", toDark: "Σκούρο θέμα" },
  nav: { about: "Σχετικά", services: "Υπηρεσίες", team: "Ομάδα", gallery: "Δουλειές μας", shop: "Κατάστημα", tryon: "Δοκιμή", visit: "Επικοινωνία", book: "Κλείστε ραντεβού", bookShort: "Ραντεβού", call: "Κλήση", menu: "Μενού", other: "English", otherShort: "EN" },
  meta: { title: "Μανικιούρ και πεντικιούρ στον Βύρωνα, online ραντεβού", desc: "Μανικιούρ, πεντικιούρ και acrygel, hair studio, lash lift και brow lamination στον Βύρωνα. Κλείστε ραντεβού online σε λίγα δευτερόλεπτα." },
  home: {
    heroScript: "New look, same love",
    heroKicker: "Περιποίηση νυχιών & ομορφιά · Βύρωνας",
    heroTitle: "Λίγος χρόνος για εσάς.",
    homeNav: "Γνωρίστε το στούντιο",
    aboutTitle: "Γνωρίστε τον χώρο μας",
    aboutText: "Μανικιούρ, πεντικιούρ και nail art στο ισόγειο. Στον πάνω όροφο θα βρείτε το κομμωτήριό μας, The Loft.",
    aboutKicker: "Ο χώρος μας",
    nailPhoto: "Σχέδιο νυχιών σε μπορντό από το Emily Nail Bar",
    heroText: "Μανικιούρ, πεντικιούρ και acrygel, hair studio, lash lift και brow lamination, στην Κύπρου 6 στον Βύρωνα.",
    book: "Κλείστε ραντεβού", prices: "Τιμοκατάλογος", quick: "Γρήγορο ραντεβού",
    pricesScript: "Price list", pricesTitle: "Υπηρεσίες και τιμές",
    pricesSub: "Τα extra προστίθενται σε οποιαδήποτε υπηρεσία.",
    popular: "Δημοφιλές", min: "λεπτά",
    extraCats: [
      { title: "Κομμωτήριο The Loft", items: [{ name: "Κούρεμα και χτένισμα", desc: "Κούρεμα, πιστολάκι και χτένισμα για κάθε περίσταση." }, { name: "Λούσιμο", desc: "Τηλεφωνήστε στο κομμωτήριο για ραντεβού." }, { name: "Βαφή", desc: "Βαφή, ανταύγειες και τόνοι." }] },
      { title: "Βλεφαρίδες και φρύδια", items: [{ name: "Lash lift", desc: "Ανασηκωμένες, γυρισμένες βλεφαρίδες που κρατούν εβδομάδες." }, { name: "Brow lamination", desc: "Γεμάτα, περιποιημένα φρύδια που μένουν στη θέση τους." }] },
    ],
    askPrice: "Ρωτήστε μας", extraNote: "Τα ραντεβού για μαλλιά, βλεφαρίδες και φρύδια κλείνονται τηλεφωνικά:",
    alsoA: "Επίσης στο studio: ", alsoB: "hair studio, lash lift και brow lamination", alsoC: " για ραντεβού.", callUs: "Καλέστε μας", callN: (p: string) => `Καλέστε στο ${p}`,
    signAlt: "Η επιγραφή του Emily Nail Bar πάνω από την είσοδο", signTitle: "Υπηρεσίες",
    sign: [
      { script: "Emily", caps: "Nail bar", items: [{ name: "Μανικιούρ" }, { name: "Πεντικιούρ" }, { name: "Τοποθέτηση" }, { name: "Συντήρηση" }, { name: "Nail Art" }, { name: "Lash Lift" }, { name: "Brow Lift" }] },
      { script: "The Loft", caps: "Hair studio", items: [{ name: "Βαφές" }, { name: "Balayage" }, { name: "Ανταύγειες" }, { name: "Κούρεμα", note: "ανδρικό, γυναικείο, παιδικό" }, { name: "Χτένισμα απλό" }, { name: "Χτένισμα νυφικό" }] },
    ],
    studioScript: "A new chapter", studioTitle: "Ο νέος μας χώρος",
    studioSub: "Με πολλή αγάπη, φροντίδα και μεράκι δημιουργήσαμε έναν ολοκαίνουργιο χώρο, ακόμα πιο όμορφο, ζεστό και ξεχωριστό!",
    studioAlt: "Ο χώρος του Emily Nail Bar",
    teamScript: "Our team", teamTitle: "Η ομάδα μας",
    teamQuote: "«Αυτή την ομάδα δεν θα την άλλαζα ούτε με θησαυρό!»", teamSub: "Διαλέξτε την αγαπημένη σας στο ραντεβού, ή αφήστε μας να σας κλείσουμε με όποια είναι διαθέσιμη πρώτη.",
    teamAlt: "Η ομάδα του Emily Nail Bar", viewProfile: "Προφίλ και ραντεβού",
    galleryScript: "Fresh from the studio", galleryTitle: "Οι δουλειές μας",
    gallerySub: "Τα σχέδια στα νύχια χαρίζουν ομορφιά και στυλ, κάνοντας κάθε μανικιούρ ξεχωριστό.", moreIg: "Περισσότερα στο Instagram", nailsAlt: "Νύχια στο Emily Nail Bar", by: "από",
    shopScript: "Take it home", shopTitle: "Κατάστημα", shopSub: "Βερνίκια, λάδια και προϊόντα μαλλιών που χρησιμοποιούμε κι εμείς. Κρατήστε τα online και πληρώστε όταν τα παραλάβετε.", shopAll: "Όλα τα προϊόντα",
    tryScript: "Try before you book", tryTitle: "Δοκιμάστε τα σχέδιά μας πάνω σας", trySub: "Βγάλτε μια φωτογραφία του χεριού σας για να δοκιμάσετε χρώματα και σχέδια, ή μια selfie για νέο κούρεμα ή χρώμα, πριν κλείσετε ραντεβού.",
    tryNails: "Δοκιμή σχεδίων νυχιών", tryHair: "Δοκιμή χτενίσματος",
    themeScript: "Make it yours", themeTitle: "Διαλέξτε χρώματα", themeSub: "Πατήστε μια παλέτα για να αλλάξει όλο το site. Θα τη θυμόμαστε σε αυτή τη συσκευή.",
    visitScript: "Can't wait to welcome you", visitTitle: "Ελάτε να μας δείτε", bookVisit: "Κλείστε ραντεβού", directions: "Οδηγίες", hours: "Ωράριο",
  },
  cat: { "Μανικιούρ": "Μανικιούρ", "Πεντικιούρ": "Πεντικιούρ", "Extra": "Extra", "Νύχια": "Νύχια", "Μαλλιά": "Μαλλιά", "Δώρο": "Δώρα" },
  days: ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"], closed: "Κλειστά",
  footer: { contact: "Επικοινωνία", hours: "Ωράριο", manage: "Διαχείριση ραντεβού", times: "Διαθέσιμες ώρες", shop: "Κατάστημα", terms: "Όροι χρήσης", privacy: "Απόρρητο" },
  book: {
    steps: ["Υπηρεσίες", "Τεχνίτρια", "Ημέρα και ώρα", "Στοιχεία"],
    whatTitle: "Τι θα θέλατε;", whatSub: "Μία ή περισσότερες.", all: "Όλα",
    whoTitle: "Με ποια θα θέλατε;", whoSub: "Διαλέξτε την αγαπημένη σας, ή πάρτε την πιο κοντινή ώρα με όποια είναι διαθέσιμη.",
    anyone: "Όποια είναι διαθέσιμη", anyoneSub: "Περισσότερες διαθέσιμες ώρες", onlyEligible: "Εμφανίζονται μόνο όσες κάνουν όλες τις υπηρεσίες που διαλέξατε.",
    timeTitle: "Διαλέξτε ώρα", timeSub: (who: string) => `Διαθέσιμα ραντεβού με ${who}.`, anyoneLower: "όποια είναι διαθέσιμη",
    loadErr: "Δεν μπορέσαμε να φορτώσουμε τις διαθέσιμες ώρες.", loadingTimes: "Αναζήτηση διαθέσιμων ωρών…", tryAgain: "Ξανά",
    morning: "Πρωί", afternoon: "Απόγευμα", evening: "Βράδυ",
    noTimes: "Δεν υπάρχουν ελεύθερες ώρες αυτή τη μέρα. Δοκιμάστε άλλη ημερομηνία", noTimesAny: " ή επιλέξτε «Όποια είναι διαθέσιμη»",
    full: "Πλήρες", fullDay: "Όλες οι ώρες αυτής της μέρας είναι κλεισμένες.", takenTime: (t) => `${t}, κλεισμένη`, wantedGone: (w) => `Δεν υπάρχει πια διαθεσιμότητα: ${w}. Οι ελεύθερες ώρες είναι παρακάτω.`,
    allFull: "Είμαστε πλήρεις αυτή την περίοδο", allFullSub: "Νέες ημερομηνίες ανοίγουν σύντομα. Καλέστε μας και θα σας ενημερώσουμε αν ελευθερωθεί κάποια ώρα.", callN: (p) => `Καλέστε στο ${p}`,
    codeSent: (e: string) => `Στείλαμε έναν κωδικό στο ${e}. Γράψτε τον για να επιβεβαιωθεί το ραντεβού.`, codePh: "Κωδικός από το email", codeConfirm: "Επιβεβαίωση ραντεβού", codeResend: "Στείλτε νέο κωδικό", codeChange: "Αλλαγή email", detailsTitle: "Σχεδόν έτοιμο", checkDetails: "Τα στοιχεία συμπληρώθηκαν από τον σύνδεσμο. Ελέγξτε τα και μετά επιβεβαιώστε.", detailsSub: "Θα τα χρησιμοποιήσουμε μόνο για επιβεβαίωση και υπενθύμιση του ραντεβού σας.",
    name: "Όνομα και επώνυμο", mobile: "Κινητό τηλέφωνο", email: "Email για υπενθύμιση (προαιρετικό)", notes: "Σημειώσεις (προαιρετικό): χρώμα, αλλεργίες, μήκος", notesPh: "Ιδέες για χρώμα, αλλεργίες, μήκος νυχιών…",
    booking: "Κράτηση…", confirmBooking: "Επιβεβαίωση ραντεβού", confirm: "Επιβεβαίωση", policy: "Δωρεάν ακύρωση έως 24 ώρες πριν. Με την κράτηση αποδέχεστε την πολιτική του καταστήματος.",
    skip: "Παράλειψη", next: "Συνέχεια", back: "Πίσω", choose: "Διαλέξτε υπηρεσία",
    visit: "Η επίσκεψή σας", nothing: "Δεν έχετε επιλέξει ακόμα.", with: "Με", when: "Πότε", duration: "Διάρκεια", total: "Σύνολο (πληρωμή στο κατάστημα)",
    moving: "Αλλαγή ώρας", movingSub: (s: string) => `Το ραντεβού σας: ${s}. Διαλέξτε νέα ώρα. Η παλιά ελευθερώνεται μόλις επιβεβαιώσετε.`, confirmMove: "Επιβεβαίωση νέας ώρας", moved: "Η ώρα άλλαξε!",
    booked: "Το ραντεβού κλείστηκε!", bookedSub: (day: string, time: string, who: string) => `${day} στις ${time} με ${who}`,
    demo: "Δοκιμαστική λειτουργία: το ραντεβού δεν αποθηκεύτηκε.", addApple: "Προσθήκη στο ημερολόγιο", addGoogle: "Προσθήκη σε Google Calendar",
    needCancel: "Θέλετε να ακυρώσετε;", manage: "Διαχείριση ραντεβού", saveLink: "(κρατήστε αυτόν τον σύνδεσμο).", home: "Αρχική",
    calTitle: (s: string, n: string) => `${s}, ${n}`, calDesc: (w: string, p: string) => `Με ${w}.${p ? ` Για αλλαγή καλέστε ${p}.` : ""}`,
    needsMain: "Χρειάζεται και μανικιούρ ή πεντικιούρ.",
    flags: { two_mani: "Δύο μανικιούρ μαζί. Σωστό;", two_pedi: "Δύο πεντικιούρ μαζί. Σωστό;", two_same: "Δύο παρόμοιες υπηρεσίες. Σωστό;", extra_no_colour: "Το γαλλικό και τα σχέδια θέλουν βαφή.", two_removals: "Δύο αφαιρέσεις. Σωστό;", remove_and_fill: "Αφαίρεση και συντήρηση μαζί. Σωστό;" } as Record<string, string>,
    didYouMean: (e: string) => `Μήπως ${e};`, memberOff: (p: number) => `-${p}% για μέλη`,
  },
  manage: {
    title: "Το ραντεβού σας", loading: "Φόρτωση…", notFound: "Δεν βρήκαμε αυτό το ραντεβού. Χρησιμοποιήστε τον σύνδεσμο της επιβεβαίωσης ή καλέστε μας.",
    noLink: "Ο σύνδεσμος διαχείρισης εμφανίστηκε στην οθόνη επιβεβαίωσης του ραντεβού σας και, αν δώσατε email, μπορεί να σας έχει σταλεί και εκεί. Αν δεν τον έχετε, επικοινωνήστε μαζί μας για αλλαγή ή ακύρωση.", call: "Καλέστε το κατάστημα", bookNew: "Κλείστε ραντεβού",
    at: "στις", with: "με", cancel: "Ακύρωση ραντεβού", cancelAsk: (w: string) => `Να ακυρωθεί το ραντεβού σας, ${w};`, another: "Κλείστε άλλη ώρα", change: "Αλλαγή ώρας",
    changeServices: "Θέλετε άλλες υπηρεσίες; Ακυρώστε αυτό το ραντεβού και κλείστε νέο.",
    cancelled: "Το ραντεβού σας ακυρώθηκε και η ώρα ελευθερώθηκε. Ελπίζουμε να σας δούμε σύντομα!", cantCancel: "Η ακύρωση δεν έγινε.",
    status: { confirmed: "Επιβεβαιωμένο", cancelled: "Ακυρωμένο", done: "Ολοκληρώθηκε", no_show: "Δεν ήρθε" },
  },
  team: { back: "Η ομάδα", bookWith: (n: string) => `Ραντεβού με ${n}`, worksOn: "Ημέρες εργασίας", bookService: (n: string) => `Ραντεβού με ${n}`, recent: "Πρόσφατες δουλειές", soon: "Φωτογραφίες σύντομα.", workBy: (n: string) => `Δουλειά της ${n}` },
  shop: {
    script: "Take it home", title: "Κατάστημα", sub: "Τα προϊόντα που χρησιμοποιούμε και αγαπάμε. Κρατήστε τα online και πληρώστε όταν τα παραλάβετε στο studio στον Βύρωνα.",
    empty: "Νέα προϊόντα έρχονται σύντομα. Ρωτήστε μας στο studio.", back: "Κατάστημα",
    add: "Στο καλάθι", added: "Μπήκε στο καλάθι", view: (n: number) => `Καλάθι (${n})`, out: "Εξαντλήθηκε",
    keep: "Κρατήστε το online και πληρώστε όταν το παραλάβετε στο studio. Το κρατάμε για εσάς 7 ημέρες.",
    bag: "Το καλάθι σας", bagEmpty: "Το καλάθι σας είναι άδειο.", browse: "Δείτε τα προϊόντα", total: "Σύνολο", payAt: "Πληρωμή στο studio κατά την παραλαβή, με μετρητά ή κάρτα.",
    reserveTitle: "Κράτηση για παραλαβή", notesPh: "π.χ. Θα περάσω το Σάββατο", notes: "Σημειώσεις (προαιρετικό)",
    reserving: "Κράτηση…", reserve: (t: string) => `Κράτηση, πληρωμή ${t} στην παραλαβή`,
    done: "Έγινε η κράτηση", doneSub: (t: string) => `Κρατάμε τα προϊόντα σας για 7 ημέρες. Πληρώνετε ${t} κατά την παραλαβή.`,
    demo: "Δοκιμαστική λειτουργία: η κράτηση δεν αποθηκεύτηκε.", backShop: "Πίσω στο κατάστημα", less: "Ένα λιγότερο", more: "Ένα ακόμα",
    bagLabel: (n: number) => `Καλάθι, ${n} προϊόντα`, gone: "Αυτά τα προϊόντα δεν είναι πια διαθέσιμα. Ανανεώστε τη σελίδα.",
  },
  errors: {
    slot: "Κάποιος μόλις έκλεισε αυτή την ώρα. Διαλέξτε άλλη.", hours: "Η ώρα είναι εκτός ωραρίου. Διαλέξτε άλλη.",
    past: "Αυτή η ώρα έχει ήδη περάσει.", notFound: "Δεν βρήκαμε αυτό το ραντεβού.", generic: "Κάτι πήγε στραβά. Δοκιμάστε ξανά ή καλέστε μας.", offline: "Δεν υπάρχει σύνδεση αυτή τη στιγμή. Ελέγξτε το internet και δοκιμάστε ξανά.", unsure: "Χάθηκε η σύνδεση και δεν ξέρουμε ακόμη αν έγινε η κράτηση. Πατήστε ξανά το κουμπί: δεν θα γίνει δεύτερη κράτηση.",
    full: "Αυτή η μέρα είναι πλήρης. Διαλέξτε άλλη μέρα.", far: "Αυτή η ημερομηνία δεν είναι ακόμη ανοιχτή για online ραντεβού.",
    bad_phone: "Βάλτε ένα πραγματικό κινητό, π.χ. 69XX XXX XXX.", too_many: "Αυτό το τηλέφωνο έχει ήδη αρκετά ραντεβού. Καλέστε μας για περισσότερα.", need_surname: "Γράψτε όνομα και επώνυμο.", rate_limited: "Έγιναν πάρα πολλές κρατήσεις από αυτή τη σύνδεση. Δοκιμάστε ξανά σε μία ώρα ή καλέστε μας.", need_code: "Επιβεβαιώστε το email σας με τον κωδικό που σας στείλαμε.", code_email: "Για αυτό το ραντεβού χρειάζεται email. Θα σας στείλουμε έναν κωδικό επιβεβαίωσης.", bad_code: "Ο κωδικός δεν ισχύει. Ελέγξτε τον ή ζητήστε νέο.", send_fail: "Δεν μπορέσαμε να στείλουμε τον κωδικό. Δοκιμάστε ξανά σε ένα λεπτό.",
    gone: "Αυτά τα προϊόντα δεν είναι πια διαθέσιμα. Ανανεώστε τη σελίδα.",
  },
};

// Visitor-facing address in Greek. Preserve the formal dictionary for opt-in
// and use reviewed, grammatical singular copy rather than inflecting text at run time.
export type GreekAddress = "singular" | "plural";
export function greekAddress(value: unknown): GreekAddress {
  return value === "plural" ? "plural" : "singular";
}

const elSingular: Dict = {
  ...el,
  theme: { ...el.theme, autoSub: "Ακολουθεί τη συσκευή σου, φωτεινό ή σκούρο", pick: "Διάλεξε χρώματα", toLight: "Φωτεινό θέμα", toDark: "Σκούρο θέμα" },
  nav: { ...el.nav, book: "Κλείσε ραντεβού" },
  meta: { ...el.meta, desc: "Μανικιούρ, πεντικιούρ και acrygel, hair studio, lash lift και brow lamination στον Βύρωνα. Κλείσε ραντεβού online." },
  home: {
    ...el.home,
    heroTitle: "Λίγος χρόνος για σένα.", homeNav: "Γνώρισε το στούντιο", aboutTitle: "Γνώρισε τον χώρο μας",
    aboutText: "Μανικιούρ, πεντικιούρ και nail art στο ισόγειο. Στον πάνω όροφο θα βρεις το κομμωτήριό μας, The Loft.",
    book: "Κλείσε ραντεβού", askPrice: "Ρώτησέ μας", callUs: "Κάλεσέ μας", callN: (p) => `Κάλεσε στο ${p}`,
    teamSub: "Διάλεξε την αγαπημένη σου τεχνίτρια ή άφησέ μας να σου κλείσουμε την πρώτη διαθέσιμη.",
    shopSub: "Βερνίκια, λάδια και προϊόντα μαλλιών που χρησιμοποιούμε κι εμείς. Κράτησέ τα online και πλήρωσε όταν τα παραλάβεις.",
    tryTitle: "Δοκίμασε τα σχέδιά μας πάνω σου", trySub: "Βγάλε μια φωτογραφία του χεριού σου για να δοκιμάσεις χρώματα και σχέδια, ή μια selfie για νέο κούρεμα ή χρώμα.",
    themeTitle: "Διάλεξε χρώματα", themeSub: "Πάτησε μια παλέτα για να αλλάξει όλο το site. Θα τη θυμόμαστε σε αυτή τη συσκευή.",
    visitTitle: "Έλα να μας δεις", bookVisit: "Κλείσε ραντεβού",
  },
  book: {
    ...el.book,
    whatTitle: "Τι θα ήθελες;", whoTitle: "Με ποια θα ήθελες;", whoSub: "Διάλεξε την αγαπημένη σου τεχνίτρια ή πάρε την πρώτη διαθέσιμη ώρα.",
    onlyEligible: "Εμφανίζονται μόνο όσες κάνουν όλες τις υπηρεσίες που διάλεξες.", timeTitle: "Διάλεξε ώρα",
    noTimes: "Δεν υπάρχουν ελεύθερες ώρες αυτή τη μέρα. Δοκίμασε άλλη ημερομηνία", noTimesAny: " ή επίλεξε «Όποια είναι διαθέσιμη»",
    allFullSub: "Νέες ημερομηνίες ανοίγουν σύντομα. Κάλεσέ μας και θα σε ενημερώσουμε αν ελευθερωθεί κάποια ώρα.", callN: (p) => `Κάλεσε στο ${p}`,
    codeSent: (e) => `Στείλαμε έναν κωδικό στο ${e}. Γράψε τον για να επιβεβαιωθεί το ραντεβού.`, codeResend: "Στείλε νέο κωδικό",
    detailsSub: "Θα τα χρησιμοποιήσουμε μόνο για επιβεβαίωση και υπενθύμιση του ραντεβού σου.", checkDetails: "Τα στοιχεία συμπληρώθηκαν από τον σύνδεσμο. Έλεγξέ τα και μετά επιβεβαίωσε.",
    policy: "Δωρεάν ακύρωση έως 24 ώρες πριν. Με την κράτηση αποδέχεσαι την πολιτική του καταστήματος.",
    choose: "Διάλεξε υπηρεσία", visit: "Η επίσκεψή σου", nothing: "Δεν έχεις επιλέξει ακόμα.",
    movingSub: (s) => `Το ραντεβού σου: ${s}. Διάλεξε νέα ώρα. Η παλιά ελευθερώνεται μόλις επιβεβαιώσεις.`,
    needCancel: "Θέλεις να ακυρώσεις;", saveLink: "(κράτησε αυτόν τον σύνδεσμο).",
    calDesc: (w, p) => `Με ${w}.${p ? ` Για αλλαγή κάλεσε ${p}.` : ""}`,
  },
  manage: {
    ...el.manage,
    title: "Το ραντεβού σου", cancelAsk: (w: string) => `Να ακυρωθεί το ραντεβού σου, ${w};`, notFound: "Δεν βρήκαμε αυτό το ραντεβού. Χρησιμοποίησε τον σύνδεσμο της επιβεβαίωσης ή κάλεσέ μας.",
    noLink: "Ο σύνδεσμος διαχείρισης εμφανίστηκε στην οθόνη επιβεβαίωσης του ραντεβού σου και, αν έδωσες email, μπορεί να σου έχει σταλεί και εκεί. Αν δεν τον έχεις, επικοινώνησε μαζί μας για αλλαγή ή ακύρωση.", call: "Κάλεσε το κατάστημα", bookNew: "Κλείσε ραντεβού",
    another: "Κλείσε άλλη ώρα", changeServices: "Θέλεις άλλες υπηρεσίες; Ακύρωσε αυτό το ραντεβού και κλείσε νέο.",
    cancelled: "Το ραντεβού σου ακυρώθηκε και η ώρα ελευθερώθηκε. Ελπίζουμε να σε δούμε σύντομα!",
  },
  shop: {
    ...el.shop,
    sub: "Τα προϊόντα που χρησιμοποιούμε και αγαπάμε. Κράτησέ τα online και πλήρωσε όταν τα παραλάβεις στο studio στον Βύρωνα.",
    empty: "Νέα προϊόντα έρχονται σύντομα. Ρώτησέ μας στο studio.",
    keep: "Κράτησέ το online και πλήρωσε όταν το παραλάβεις στο studio. Το κρατάμε για σένα 7 ημέρες.",
    bag: "Το καλάθι σου", bagEmpty: "Το καλάθι σου είναι άδειο.", browse: "Δες τα προϊόντα",
    doneSub: (t) => `Κρατάμε τα προϊόντα σου για 7 ημέρες. Πληρώνεις ${t} κατά την παραλαβή.`,
    gone: "Αυτά τα προϊόντα δεν είναι πια διαθέσιμα. Ανανέωσε τη σελίδα.",
  },
  errors: {
    ...el.errors,
    slot: "Κάποιος μόλις έκλεισε αυτή την ώρα. Διάλεξε άλλη.", hours: "Η ώρα είναι εκτός ωραρίου. Διάλεξε άλλη.",
    full: "Αυτή η μέρα είναι πλήρης. Διάλεξε άλλη μέρα.",
    generic: "Κάτι πήγε στραβά. Δοκίμασε ξανά ή κάλεσέ μας.", offline: "Δεν υπάρχει σύνδεση αυτή τη στιγμή. Έλεγξε το internet και δοκίμασε ξανά.", unsure: "Χάθηκε η σύνδεση και δεν ξέρουμε ακόμη αν έγινε η κράτηση. Πάτησε ξανά το κουμπί: δεν θα γίνει δεύτερη κράτηση.",
    bad_phone: "Βάλε ένα πραγματικό κινητό, π.χ. 69XX XXX XXX.", too_many: "Αυτό το τηλέφωνο έχει ήδη αρκετά ραντεβού. Κάλεσέ μας για περισσότερα.", need_surname: "Γράψε όνομα και επώνυμο.", rate_limited: "Έγιναν πάρα πολλές κρατήσεις από αυτή τη σύνδεση. Δοκίμασε ξανά σε μία ώρα ή κάλεσέ μας.",
    need_code: "Επιβεβαίωσε το email σου με τον κωδικό που σου στείλαμε.", code_email: "Για αυτό το ραντεβού χρειάζεται email. Θα σου στείλουμε έναν κωδικό επιβεβαίωσης.", bad_code: "Ο κωδικός δεν ισχύει. Έλεγξέ τον ή ζήτησε νέο.",
    send_fail: "Δεν μπορέσαμε να στείλουμε τον κωδικό. Δοκίμασε ξανά σε ένα λεπτό.", gone: "Αυτά τα προϊόντα δεν είναι πια διαθέσιμα. Ανανέωσε τη σελίδα.",
  },
};

export function visitorDict(lang: Lang, address?: GreekAddress): Dict {
  return lang === "en" ? en : greekAddress(address) === "plural" ? el : elSingular;
}

export const dicts: Record<Lang, Dict> = { el, en };

// Services and products store Greek text; English lives in the *_en columns.
export const pick = (lang: Lang, elText: string, enText?: string | null) => (lang === "en" && enText ? enText : elText);

// Older rows stored a single About field and often contained English seed copy.
export function legacyGreekAbout(value: unknown): string {
  if (typeof value !== "string") return "";
  const greek = value.match(/\p{Script=Greek}/gu)?.length ?? 0;
  const latin = value.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return greek > latin ? value.trim() : "";
}

export function salonAboutText(lang: Lang, settings: { about?: string; about_el?: string; about_en?: string; greek_address?: GreekAddress }) {
  const preferred = lang === "en" ? settings.about_en : settings.about_el ?? legacyGreekAbout(settings.about);
  return (typeof preferred === "string" && preferred.trim()) || visitorDict(lang, settings.greek_address).home.aboutText;
}
