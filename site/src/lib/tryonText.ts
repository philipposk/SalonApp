// Words on the try-on page, in English and Greek. Names of shades, shapes and so on are keyed by id;
// anything missing falls back to the English name kept with the option itself (see tryon.ts).
import { greekAddress, type GreekAddress, type Lang } from "./i18n";

const en = {
  metaTitle: "Try it on", metaDesc: "See nail designs and new hairstyles on your own photo before you book.",
  eyebrow: "Virtual try-on", title: "See it on you first",
  intro: "Hold your hand up to the camera and watch our nail colours, shapes and designs appear on your own nails, live. Or take a selfie to preview a new cut or colour. Then book the look you love.",
  nails: "Nails", hair: "Hair",
  hints: { loading: "Getting your mirror ready…", nohand: "Show the back of your hand", closer: "Move your hand closer", farther: "Move back a little", nonails: "Turn your hand so your nails face the camera", dark: "Find a brighter spot", ok: "" },
  idleTitle: "Try a look on your own nails", idleText: "Hold your hand in front of the camera and tap through shades, shapes and designs. It all happens on your phone: nothing is uploaded.",
  startCamera: "Start camera", orPhoto: "or use a photo", usePhoto: "Use a photo", close: "Close", switchCamera: "Switch camera", takePicture: "Take a picture",
  holdBefore: "Hold for before", share: "Share", save: "Save picture", backToCamera: "Back to camera", useCamera: "Use camera",
  loadFail: "The try-on couldn't load. Check your connection and try again.", tryAgain: "Try again",
  errNoCamera: "This browser can't open the camera. Try a photo instead.", errBlocked: "The camera is blocked for this site. Allow it in your browser settings, or try a photo instead.",
  errNotFound: "We couldn't find a camera. Try a photo instead.", errStart: "The camera couldn't start. Try a photo instead.", errPhoto: "Couldn't read that photo.",
  canvasAlt: (n: string) => `Your hand with ${n} nails`, shareTitle: (n: string) => `${n} at Emily Nail Bar`,
  tabs: { shade: "Shade", shape: "Shape", art: "Nail art", extras: "3D extras" }, tabsLabel: "What to try",
  heads: { shade: "Pick a shade", shape: "Shape and length", art: "Nail art", extras: "3D extras" },
  length: "Length", colour: "Colour", everyNail: "Every nail", ringOnly: "Ring finger only",
  needsLength: (s: string) => `${s} is filed from a longer nail, so the shortest lengths are switched off.`,
  beautify: "Beautify", beautifySub: "Smoother, brighter skin on your hand",
  love: (n: string) => `Love ${n.toLowerCase()}?`, mention: "Mention it when you book and we'll have it ready.", tellUs: (s: string) => `Tell us "${s}" when you book and we'll have it ready.`, book: "Book",
  note: "A preview only: colours vary with your screen and light. Nail detection by mnemic",
  names: {} as Record<string, string>,
  // hair
  hairSoonTitle: "Hairstyle previews are coming soon", hairSoonText: "In the meantime, book a consultation with our stylist.", bookHaircut: "Book a haircut",
  addSelfie: "Add a selfie", selfieTip: "Face the camera, hair pulled back from your face, good light. Your photo is only used to make the preview and is never saved.",
  choosePhoto: "Take or choose a photo", newPhoto: "New photo", youWith: (n: string) => `You with ${n}`, yourPhoto: "Your photo",
  styling: (n: string) => `Styling your ${n.toLowerCase()}…`, takes: "Takes about 10 seconds", holdSeeBefore: "Hold to see before", aiPreview: "AI preview",
  pickStyle: "Pick a style", left: (n: number) => (n > 0 ? `${n} preview${n === 1 ? "" : "s"} left today` : "No previews left today"),
  selfieFirst: "Add a selfie first, then tap a style to see it on you.", loveThe: (n: string) => `Love the ${n.toLowerCase()}?`, foundLook: "Found your look?",
  showStylist: "Show the preview to your stylist at your appointment.", hairNote: "Previews are made by AI and are a guide only: the real result depends on your hair type and length.", wrong: "Something went wrong.",
  hairHints: {} as Record<string, string>,
};

const el: typeof en = {
  metaTitle: "Δοκιμάστε το", metaDesc: "Δείτε σχέδια νυχιών και νέα χτενίσματα πάνω σας πριν κλείσετε ραντεβού.",
  eyebrow: "Εικονική δοκιμή", title: "Δείτε το πρώτα πάνω σας",
  intro: "Κρατήστε το χέρι σας μπροστά στην κάμερα και δείτε χρώματα, σχήματα και σχέδια πάνω στα δικά σας νύχια, ζωντανά. Ή βγάλτε μια selfie για να δείτε ένα νέο κούρεμα ή χρώμα. Μετά κλείστε το look που αγαπήσατε.",
  nails: "Νύχια", hair: "Μαλλιά",
  hints: { loading: "Ετοιμάζουμε τον καθρέφτη σας…", nohand: "Δείξτε το πάνω μέρος του χεριού σας", closer: "Φέρτε το χέρι πιο κοντά", farther: "Απομακρύνετε λίγο το χέρι", nonails: "Γυρίστε το χέρι ώστε τα νύχια να βλέπουν την κάμερα", dark: "Βρείτε ένα πιο φωτεινό σημείο", ok: "" },
  idleTitle: "Δοκιμάστε ένα look στα δικά σας νύχια", idleText: "Κρατήστε το χέρι σας μπροστά στην κάμερα και δοκιμάστε αποχρώσεις, σχήματα και σχέδια. Όλα γίνονται στο κινητό σας: τίποτα δεν ανεβαίνει.",
  startCamera: "Άνοιγμα κάμερας", orPhoto: "ή χρησιμοποιήστε μια φωτογραφία", usePhoto: "Χρήση φωτογραφίας", close: "Κλείσιμο", switchCamera: "Αλλαγή κάμερας", takePicture: "Λήψη φωτογραφίας",
  holdBefore: "Κρατήστε για το πριν", share: "Κοινοποίηση", save: "Αποθήκευση", backToCamera: "Πίσω στην κάμερα", useCamera: "Χρήση κάμερας",
  loadFail: "Η δοκιμή δεν φόρτωσε. Ελέγξτε τη σύνδεσή σας και δοκιμάστε ξανά.", tryAgain: "Δοκιμάστε ξανά",
  errNoCamera: "Αυτός ο browser δεν μπορεί να ανοίξει την κάμερα. Δοκιμάστε με φωτογραφία.", errBlocked: "Η κάμερα είναι μπλοκαρισμένη για αυτή τη σελίδα. Επιτρέψτε τη στις ρυθμίσεις του browser ή δοκιμάστε με φωτογραφία.",
  errNotFound: "Δεν βρέθηκε κάμερα. Δοκιμάστε με φωτογραφία.", errStart: "Η κάμερα δεν ξεκίνησε. Δοκιμάστε με φωτογραφία.", errPhoto: "Δεν μπορέσαμε να διαβάσουμε τη φωτογραφία.",
  canvasAlt: (n) => `Το χέρι σας με νύχια ${n}`, shareTitle: (n) => `${n} στο Emily Nail Bar`,
  tabs: { shade: "Χρώμα", shape: "Σχήμα", art: "Nail art", extras: "3D" }, tabsLabel: "Τι θα δοκιμάσετε",
  heads: { shade: "Διαλέξτε απόχρωση", shape: "Σχήμα και μήκος", art: "Nail art", extras: "3D στολίδια" },
  length: "Μήκος", colour: "Χρώμα", everyNail: "Σε όλα τα νύχια", ringOnly: "Μόνο στον παράμεσο",
  needsLength: (s) => `Το σχήμα ${s} θέλει πιο μακρύ νύχι, γι' αυτό τα πιο κοντά μήκη είναι κλειστά.`,
  beautify: "Ομορφιά χεριού", beautifySub: "Πιο λείο, φωτεινό δέρμα στο χέρι σας",
  love: (n) => `Σας άρεσε το ${n};`, mention: "Πείτε το μας στο ραντεβού και θα το έχουμε έτοιμο.", tellUs: (s) => `Πείτε μας «${s}» όταν κλείσετε και θα το έχουμε έτοιμο.`, book: "Ραντεβού",
  note: "Μόνο προεπισκόπηση: τα χρώματα αλλάζουν ανάλογα με την οθόνη και το φως. Εντοπισμός νυχιών από mnemic",
  names: {
    // shades
    "classic-red": "Κλασικό κόκκινο", "milky-pink": "Γαλακτερό ροζ", french: "Γαλλικό", babyboomer: "Baby boomer", "cherry-wine": "Βυσσινί", chrome: "Ασημί chrome",
    "gold-glitter": "Χρυσό glitter", lavender: "Λεβάντα", "cat-eye": "Σμαραγδί cat eye", "black-matte": "Μαύρο ματ", coral: "Κοραλί", nude: "Απαλό nude",
    "hot-pink": "Φούξια", "dusty-rose": "Σάπιο μήλο", peach: "Ροδακινί", "baby-blue": "Σιέλ", sage: "Πράσινο sage", navy: "Σκούρο μπλε", chocolate: "Σοκολατί",
    "black-gloss": "Μαύρο γυαλιστερό", "rose-chrome": "Ροζ chrome", "pink-glitter": "Ροζ glitter", "ruby-cat-eye": "Ρουμπινί cat eye", white: "Λευκό γάλακτος",
    // shapes and lengths
    "shape:natural": "Το δικό μου", "shape:round": "Στρογγυλό", "shape:oval": "Οβάλ", "shape:square": "Τετράγωνο", "shape:squoval": "Squoval", "shape:almond": "Αμύγδαλο", "shape:coffin": "Μπαλαρίνα", "shape:stiletto": "Στιλέτο",
    "length:natural": "Το δικό μου", "length:short": "Κοντό", "length:medium": "Μεσαίο", "length:long": "Μακρύ", "length:xl": "Πολύ μακρύ",
    // art, 3D and colours
    "art:none": "Χωρίς", "art:french": "Γαλλικό", "art:dots": "Πουά", "art:hearts": "Καρδιές", "art:lines": "Γραμμές", "art:flowers": "Λουλούδια", "art:stars": "Αστέρια",
    "charm:none": "Χωρίς", "charm:gems": "Στρας", "charm:pearls": "Πέρλες", "charm:drops": "Σταγόνες",
    "charm:bows": "Ανάγλυφοι φιόγκοι", "charm:raised-flower": "Ανάγλυφα ροζ λουλούδια",
    "charm:lilac-flower": "Ανάγλυφα λιλά λουλούδια", "charm:shell": "Ανάγλυφο κοχύλι",
    "colour:white": "Λευκό", "colour:black": "Μαύρο", "colour:gold": "Χρυσό", "colour:silver": "Ασημί", "colour:red": "Κόκκινο", "colour:pink": "Ροζ",
    // hairstyles
    "hair:long-layers": "Μακριά φιλαριστά", "hair:curtain-bangs": "Αφέλειες κουρτίνα", "hair:bob": "Ίσιο καρέ", "hair:french-bob": "Γαλλικό καρέ", "hair:pixie": "Pixie", "hair:beach-waves": "Beach waves", "hair:curls": "Μεγάλες μπούκλες",
    "hair:bixie": "Ασύμμετρο bixie", "hair:long-sleek": "Μακριά ίσια", "hair:ponytail": "Ψηλή αλογοουρά", "hair:braided-bun": "Κότσος με πλεξούδες",
    "hair:buzz": "Πολύ κοντό", "hair:shag": "Φιλαριστό shag", "hair:lob": "Μακρύ καρέ", "hair:butterfly": "Κούρεμα πεταλούδα", "hair:asymmetric": "Ασύμμετρο καρέ",
    "hair:low-fade": "Χαμηλό σβήσιμο", "hair:classic-taper": "Κλασικό taper", "hair:bridal-half-up": "Νυφικό μισό πιάσιμο",
    "hair:balayage": "Balayage καραμέλα", "hair:copper": "Χάλκινο κόκκινο", "hair:platinum": "Πλατινέ ξανθό", "hair:updo": "Βραδινό updo",
  },
  hairSoonTitle: "Οι δοκιμές χτενισμάτων έρχονται σύντομα", hairSoonText: "Στο μεταξύ, κλείστε ένα ραντεβού με την κομμώτριά μας.", bookHaircut: "Κλείστε κούρεμα",
  addSelfie: "Προσθέστε μια selfie", selfieTip: "Κοιτάξτε την κάμερα, με τα μαλλιά μακριά από το πρόσωπο και καλό φως. Η φωτογραφία σας χρησιμοποιείται μόνο για την προεπισκόπηση και δεν αποθηκεύεται ποτέ.",
  choosePhoto: "Βγάλτε ή διαλέξτε φωτογραφία", newPhoto: "Νέα φωτογραφία", youWith: (n) => `Εσείς με ${n}`, yourPhoto: "Η φωτογραφία σας",
  styling: (n) => `Ετοιμάζουμε: ${n}…`, takes: "Περίπου 10 δευτερόλεπτα", holdSeeBefore: "Κρατήστε για το πριν", aiPreview: "Προεπισκόπηση AI",
  pickStyle: "Διαλέξτε στυλ", left: (n) => (n > 0 ? (n === 1 ? "1 δοκιμή ακόμη σήμερα" : `${n} δοκιμές ακόμη σήμερα`) : "Δεν έμειναν δοκιμές για σήμερα"),
  selfieFirst: "Προσθέστε πρώτα μια selfie και μετά πατήστε ένα στυλ για να το δείτε πάνω σας.", loveThe: (n) => `Σας άρεσε το ${n};`, foundLook: "Βρήκατε το look σας;",
  showStylist: "Δείξτε την προεπισκόπηση στην κομμώτριά σας στο ραντεβού.", hairNote: "Οι προεπισκοπήσεις γίνονται με AI και είναι ενδεικτικές: το αποτέλεσμα εξαρτάται από τον τύπο και το μήκος των μαλλιών σας.", wrong: "Κάτι πήγε στραβά.",
  hairHints: { "long-layers": "Απαλά, γύρω από το πρόσωπο", "curtain-bangs": "Αφέλειες με χωρίστρα", bob: "Στο ύψος του πιγουνιού", "french-bob": "Γυριστές άκρες και ανάλαφρες αφέλειες", pixie: "Κοντό και κομψό", "beach-waves": "Χαλαροί κυματισμοί", curls: "Όγκος και κίνηση",
    balayage: "Ηλιόλουστο χρώμα", copper: "Ζεστό και τολμηρό", platinum: "Παγωμένο και φωτεινό", updo: "Κομψός κότσος" },
};

const elSingular: typeof en = {
  ...el,
  metaTitle: "Δοκίμασέ το", metaDesc: "Δες σχέδια νυχιών και νέα χτενίσματα πάνω σου πριν κλείσεις ραντεβού.",
  title: "Δες το πάνω σου",
  intro: "Κράτησε το χέρι σου μπροστά στην κάμερα και δοκίμασε σχέδια ή βγάλε μια selfie για νέο κούρεμα.",
  hints: { ...el.hints, loading: "Ετοιμάζουμε τον καθρέφτη σου…", nohand: "Δείξε το πάνω μέρος του χεριού σου", closer: "Φέρε το χέρι πιο κοντά", farther: "Απομάκρυνε λίγο το χέρι", nonails: "Γύρισε το χέρι ώστε τα νύχια να βλέπουν την κάμερα", dark: "Βρες ένα πιο φωτεινό σημείο" },
  idleTitle: "Δοκίμασε ένα look στα νύχια σου", idleText: "Κράτησε το χέρι σου μπροστά στην κάμερα και δοκίμασε αποχρώσεις, σχήματα και σχέδια.",
  orPhoto: "ή χρησιμοποίησε μια φωτογραφία", holdBefore: "Κράτησε για το πριν",
  loadFail: "Η δοκιμή δεν φόρτωσε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.", tryAgain: "Δοκίμασε ξανά",
  errNoCamera: "Αυτός ο browser δεν μπορεί να ανοίξει την κάμερα. Δοκίμασε με φωτογραφία.",
  errBlocked: "Η κάμερα είναι μπλοκαρισμένη. Επίτρεψέ τη στις ρυθμίσεις ή δοκίμασε με φωτογραφία.",
  errNotFound: "Δεν βρέθηκε κάμερα. Δοκίμασε με φωτογραφία.", errStart: "Η κάμερα δεν ξεκίνησε. Δοκίμασε με φωτογραφία.",
  canvasAlt: (n) => `Το χέρι σου με νύχια ${n}`,
  tabsLabel: "Τι θα δοκιμάσεις;", heads: { ...el.heads, shade: "Διάλεξε απόχρωση" },
  love: (n) => `Σου άρεσε το ${n};`,
  mention: "Πες το στο ραντεβού και θα το έχουμε έτοιμο.", tellUs: (s) => `Πες μας «${s}» όταν κλείσεις.`,
  hairSoonText: "Στο μεταξύ, κλείσε ένα ραντεβού με την κομμώτριά μας.", bookHaircut: "Κλείσε κούρεμα",
  addSelfie: "Πρόσθεσε μια selfie", selfieTip: "Κοίταξε την κάμερα με καλό φως.", choosePhoto: "Βγάλε ή διάλεξε φωτογραφία",
  youWith: (n) => `Εσύ με ${n}`, yourPhoto: "Η φωτογραφία σου",
  holdSeeBefore: "Κράτησε για το πριν", pickStyle: "Διάλεξε στυλ",
  selfieFirst: "Πρόσθεσε μια selfie και διάλεξε στυλ.", loveThe: (n) => `Σου άρεσε το ${n};`, foundLook: "Βρήκες το look σου;",
  showStylist: "Δείξε την προεπισκόπηση στην κομμώτριά σου στο ραντεβού.",
  hairNote: "Οι προεπισκοπήσεις είναι ενδεικτικές: το αποτέλεσμα εξαρτάται από τον τύπο και το μήκος των μαλλιών σου.",
};

export function tryOnDict(lang: Lang, address?: GreekAddress): typeof en {
  return lang === "en" ? en : greekAddress(address) === "plural" ? el : elSingular;
}

export const tryonDicts: Record<Lang, typeof en> = { en, el };
/** The name of an option in this language, or the English one it came with. */
export const nameOf = (t: typeof en, key: string, fallback: string) => t.names[key] ?? fallback;
