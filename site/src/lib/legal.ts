// Terms of use and privacy notice, in Greek and English.
// Business details (company name, tax number...) come from Admin > Salon info > Legal details;
// a line is left out until it is filled in, so the pages never show blanks.
import type { SalonSettings } from "./types";
import type { Lang } from "./i18n";

export const LEGAL_UPDATED = "2026-12-30";

export type LegalInfo = { company?: string; afm?: string; doy?: string; gemi?: string; email?: string };
type Block = string | string[]; // a paragraph, or a bullet list
export type LegalSection = { h: string; b: Block[] };
export type LegalDoc = { title: string; intro: string; updated: string; sections: LegalSection[] };

const DPA_EL = "Αρχή Προστασίας Δεδομένων Προσωπικού Χαρακτήρα, Κηφισίας 1-3, 115 23 Αθήνα, τηλ. 210 6475600, www.dpa.gr";
const DPA_EN = "Hellenic Data Protection Authority, Kifisias 1-3, 115 23 Athens, tel. +30 210 6475600, www.dpa.gr";

function who(s: SalonSettings, lang: Lang) {
  const l = s.legal ?? {};
  const el = lang === "el";
  const parts = [l.company?.trim() ? `${l.company.trim()} (${s.name})` : s.name, s.address];
  if (l.afm?.trim()) parts.push(`${el ? "ΑΦΜ" : "VAT no."} ${l.afm.trim()}${l.doy?.trim() ? `, ${el ? "ΔΟΥ" : "tax office"} ${l.doy.trim()}` : ""}`);
  if (l.gemi?.trim()) parts.push(`${el ? "ΓΕΜΗ" : "GEMI no."} ${l.gemi.trim()}`);
  return parts.join(", ");
}
function contact(s: SalonSettings, lang: Lang) {
  const mail = s.legal?.email?.trim() || s.email?.trim();
  const el = lang === "el";
  const bits = [mail ? `email ${mail}` : "", s.phone ? `${el ? "τηλέφωνο" : "phone"} ${s.phone}` : "", el ? `ή στο κατάστημα (${s.address})` : `or in person at the salon (${s.address})`].filter(Boolean);
  return bits.join(", ");
}
const fmtDate = (lang: Lang) => new Date(LEGAL_UPDATED + "T12:00:00Z").toLocaleDateString(lang === "el" ? "el-GR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });

export function privacyDoc(s: SalonSettings, lang: Lang): LegalDoc {
  const W = who(s, lang), C = contact(s, lang), U = fmtDate(lang);
  if (lang === "el") return {
    title: "Πολιτική απορρήτου", updated: `Τελευταία ενημέρωση: ${U}`,
    intro: `Η σελίδα αυτή εξηγεί ποια προσωπικά δεδομένα συλλέγουμε όταν χρησιμοποιείτε τον ιστότοπο ή κλείνετε ραντεβού, γιατί, πόσο τα κρατάμε και ποια δικαιώματα έχετε, σύμφωνα με τον Γενικό Κανονισμό Προστασίας Δεδομένων (ΕΕ) 2016/679 (ΓΚΠΔ) και τον ν. 4624/2019.`,
    sections: [
      { h: "Ποιοι είμαστε", b: [`Υπεύθυνος επεξεργασίας: ${W}.`, `Για οτιδήποτε αφορά τα δεδομένα σας επικοινωνήστε μαζί μας: ${C}.`] },
      { h: "Τι δεδομένα συλλέγουμε και γιατί", b: [[
        "Ραντεβού: όνομα, επώνυμο, κινητό, email (προαιρετικό, ή υποχρεωτικό όταν ζητάμε κωδικό επιβεβαίωσης), υπηρεσίες, ημέρα και ώρα, σημειώσεις που γράφετε. Τα ίδια στοιχεία καταχωρούμε όταν κλείνετε τηλεφωνικά ή στο κατάστημα, μαζί με σύντομες σημειώσεις του προσωπικού για το ραντεβού. Τα χρειαζόμαστε για να κλείσουμε και να εξυπηρετήσουμε το ραντεβού σας (εκτέλεση σύμβασης, άρθρο 6(1)(β) ΓΚΠΔ).",
        "Λίστα αναμονής: αν ζητήσετε να σας ειδοποιήσουμε για ώρα που θα ελευθερωθεί, κρατάμε όνομα, κινητό, υπηρεσίες, την ώρα που θέλετε και σχετικές σημειώσεις (μέτρα πριν από τη σύμβαση, άρθρο 6(1)(β)).",
        "Θέματα υγείας (π.χ. αλλεργίες): γράψτε τα στις σημειώσεις μόνο αν το θέλετε, ή πείτε τα στην τεχνίτρια στο κατάστημα. Τα χρησιμοποιούμε μόνο για να είναι ασφαλής η υπηρεσία για εσάς (ρητή συγκατάθεση, άρθρο 9(2)(α)) και τα σβήνουμε αν μας το ζητήσετε.",
        "Email για το ραντεβού: αν δώσετε email, στέλνουμε εκεί επιβεβαίωση, υπενθυμίσεις (24 ώρες και 2 ώρες πριν) και ενημέρωση αν αλλάξει ή ακυρωθεί από εμάς. Είναι μέρος της εξυπηρέτησης του ραντεβού.",
        "WhatsApp για το ραντεβού (όταν είναι ενεργό): αν κλείσετε online χωρίς email, ή αν το email δεν μπορεί να παραδοθεί, στέλνουμε στο κινητό που δώσατε μήνυμα WhatsApp με επιβεβαίωση, υπενθύμιση μία ημέρα πριν και ενημέρωση αν αλλάξει ή ακυρωθεί. Περνούν από τη Meta ο αριθμός σας, η ημέρα και ώρα, οι υπηρεσίες με την τιμή, το όνομα της τεχνίτριας και ο σύνδεσμος αλλαγής. Είναι μέρος της εξυπηρέτησης του ραντεβού και δεν στέλνουμε έτσι διαφημίσεις. Αν το κινητό σας δεν δέχεται WhatsApp, μπορεί να στείλουμε το ίδιο μήνυμα με SMS, μέσω της BudgetSMS. Αν προτιμάτε email, δώστε το όταν κλείνετε.",
        "Προστασία από ψεύτικες κρατήσεις: ελέγχουμε ότι ο αριθμός κινητού είναι έγκυρος και περιορίζουμε πόσα ανοιχτά ραντεβού μπορεί να έχει ένας αριθμός (έννομο συμφέρον, άρθρο 6(1)(στ)).",
        "Κρατήσεις προϊόντων από το κατάστημα: όνομα, κινητό, email, σημειώσεις και τα προϊόντα που κρατήσατε, για να τα ετοιμάσουμε για παραλαβή. Η πληρωμή γίνεται στο κατάστημα.",
        "Emily Club: email (για σύνδεση με κωδικό), όνομα, κινητό, ημέρα και μήνας γενεθλίων (προαιρετικά), σφραγίδες, υπόλοιπο, Παρέα, κωδικός φίλου που σας σύστησε, ιστορικό κινήσεων της κάρτας. Τα χρειαζόμαστε για να λειτουργεί η κάρτα (εκτέλεση σύμβασης).",
        "Προσφορές με email: μόνο αν το επιλέξετε (συγκατάθεση, άρθρο 6(1)(α)). Μπορείτε να την ανακαλέσετε όποτε θέλετε από τον λογαριασμό σας ή ζητώντας το από εμάς.",
        "Δωροκάρτες και ηλεκτρονικές πληρωμές: ποσό, όνομα παραλήπτη και μήνυμα που γράφετε, κωδικός κάρτας. Οι πληρωμές με κάρτα γίνονται από τη Stripe· εμείς δεν βλέπουμε ούτε κρατάμε τα στοιχεία της κάρτας σας. Κρατάμε τα στοιχεία της συναλλαγής όσο απαιτεί η φορολογική νομοθεσία (νομική υποχρέωση, άρθρο 6(1)(γ)).",
        "Δοκιμή νυχιών (virtual try-on): η κάμερα και οι φωτογραφίες σας επεξεργάζονται μόνο μέσα στη συσκευή σας. Δεν στέλνονται πουθενά και δεν αποθηκεύονται από εμάς.",
        "Στη δοκιμή μαλλιών με AI, αν συναινέσετε, η φωτογραφία στέλνεται στον πάροχο που χρησιμοποιούμε (OpenRouter και Black Forest Labs, OpenAI ή Vercel AI Gateway και Google Vertex AI, ανάλογα με την επιλογή που εμφανίζεται πριν από την αποστολή) για τη δημιουργία της προεπισκόπησης. Εμείς δεν την αποθηκεύουμε. Ο πάροχος μπορεί να κρατήσει δεδομένα για έλεγχο κατάχρησης σύμφωνα με την πολιτική του. Για τη δωρεάν δοκιμή και την αποτροπή κατάχρησης, χρησιμοποιούμε ένα απαραίτητο cookie 24 ωρών και ψευδωνυμοποιημένα αναγνωριστικά προγράμματος περιήγησης και δικτύου. Ο μετρητής δεν αποθηκεύει την ίδια τη διεύθυνση IP.",
        "Προστασία από ψεύτικα ραντεβού: όταν κλείνετε online, κρατάμε για έως 2 ημέρες ένα κρυπτογραφημένο αναγνωριστικό της σύνδεσής σας, όχι την ίδια τη διεύθυνση IP. Αν γίνουν ασυνήθιστα πολλά ραντεβού από το ίδιο τηλέφωνο ή την ίδια σύνδεση, ζητάμε επιβεβαίωση με κωδικό στο email (έννομο συμφέρον να αποτρέπουμε την κατάχρηση).",
        "Στατιστικά επισκεψιμότητας: μετράμε επισκέψεις, σελίδες, από πού ήρθατε (π.χ. Google, Instagram, QR), χώρα, τύπο συσκευής και γλώσσα, και καταγράφουμε τεχνικά σφάλματα της σελίδας. Δεν χρησιμοποιούμε cookies γι' αυτό και δεν αποθηκεύουμε τη διεύθυνση IP: το αναγνωριστικό επισκέπτη αλλάζει κάθε μέρα και δεν μπορεί να σας ακολουθήσει από μέρα σε μέρα. Χρησιμοποιούμε επίσης τα ανώνυμα στατιστικά Vercel Web Analytics και Speed Insights, που επίσης λειτουργούν χωρίς cookies (έννομο συμφέρον να βελτιώνουμε τον ιστότοπο).",
        "Βοηθός WhatsApp για το προσωπικό: οι διαχειριστές του καταστήματος μπορούν να βλέπουν και να αλλάζουν ραντεβού μέσω WhatsApp. Τα μηνύματά τους και τα στοιχεία ραντεβού που χρειάζονται για την απάντηση περνούν από τη Meta (WhatsApp) και την Anthropic (το μοντέλο τεχνητής νοημοσύνης Claude), ή, όταν αυτή δεν απαντά, μέσω της OpenRouter στο ίδιο μοντέλο. Τα ηχητικά τους γίνονται κείμενο από τη Microsoft (Azure) μέσω της OpenRouter.",
        "Ειδοποιήσεις στα κινητά των διαχειριστών (όταν τις ανοίξουν): το μικρό όνομα, η ώρα και η υπηρεσία ενός ραντεβού στέλνονται κρυπτογραφημένα μέσω της υπηρεσίας ειδοποιήσεων του κινητού τους (Apple, Google, Mozilla ή Microsoft).",
        "Βοηθός WhatsApp για πελάτες (όταν είναι ενεργός): αν γράψετε στο WhatsApp του καταστήματος, απαντά ένα σύστημα τεχνητής νοημοσύνης, και το λέει στο πρώτο μήνυμα. Επεξεργαζόμαστε τον αριθμό και το όνομά σας στο WhatsApp, τα μηνύματά σας και τα ραντεβού που έχουν κλειστεί με αυτόν τον αριθμό, για να απαντήσουμε και να κλείσουμε, να αλλάξουμε ή να ακυρώσουμε το ραντεβού που ζητάτε (εκτέλεση σύμβασης ή μέτρα πριν από αυτήν). Τίποτα δεν αλλάζει χωρίς το δικό σας «Ναι». Τα μηνύματα περνούν από τη Meta (WhatsApp) και την Anthropic (Claude), ή, όταν αυτή δεν απαντά, μέσω της OpenRouter στο ίδιο μοντέλο, και τα βλέπουν οι διαχειριστές του καταστήματος. Αν στείλετε ηχητικό, γίνεται κείμενο από τη Microsoft (Azure) μέσω της OpenRouter, με ρύθμιση να μην κρατούν την ηχογράφηση. Αν στείλετε φωτογραφία, περνά από τους ίδιους παρόχους με τα μηνύματα, για να τη δει το Claude και να σας απαντήσει. Εμείς κρατάμε το κείμενο της συνομιλίας, όχι τις ηχογραφήσεις ή τις φωτογραφίες. Μπορείτε να ζητήσετε άνθρωπο όποτε θέλετε, ή να κλείσετε από το site ή τηλεφωνικά.",
      ]] },
      { h: "Ποιοι επεξεργάζονται δεδομένα για λογαριασμό μας", b: [
        "Χρησιμοποιούμε αξιόπιστους παρόχους που επεξεργάζονται δεδομένα μόνο με τις οδηγίες μας και με σύμβαση επεξεργασίας:",
        [
          "Supabase (βάση δεδομένων και σύνδεση με κωδικό). Τα δεδομένα αποθηκεύονται στη Φρανκφούρτη, Γερμανία (ΕΕ).",
          "Vercel (φιλοξενία του ιστότοπου και ανώνυμα στατιστικά).",
          "Resend (αποστολή email).",
          "BudgetSMS (αποστολή SMS, μόνο όταν δεν γίνεται με email ή WhatsApp).",
          "Stripe (ηλεκτρονικές πληρωμές, όταν είναι ενεργές).",
          "OpenRouter και Black Forest Labs, OpenAI ή Vercel AI Gateway και Google Vertex AI (μόνο για προεπισκόπηση κουρέματος, ανάλογα με τον πάροχο που εμφανίζεται πριν από τη συγκατάθεσή σας).",
          "Meta / WhatsApp, Anthropic και, ως εφεδρική, OpenRouter με τους παρόχους που φιλοξενούν το μοντέλο Claude, και OpenRouter με τη Microsoft (Azure) για τα ηχητικά (για τον βοηθό WhatsApp του προσωπικού και των πελατών). Η Meta στέλνει και τα μηνύματα WhatsApp για τα ραντεβού.",
        ],
        "Κάποιοι από αυτούς τους παρόχους βρίσκονται στις ΗΠΑ. Οι διαβιβάσεις γίνονται με βάση το Πλαίσιο Προστασίας Δεδομένων ΕΕ-ΗΠΑ ή τις Τυποποιημένες Συμβατικές Ρήτρες της Ευρωπαϊκής Επιτροπής. Δεν πουλάμε και δεν δίνουμε τα δεδομένα σας σε κανέναν για διαφήμιση.",
      ] },
      { h: "Cookies και αποθήκευση στη συσκευή σας", b: [
        "Δεν χρησιμοποιούμε cookies διαφήμισης ή παρακολούθησης, γι' αυτό δεν εμφανίζουμε μήνυμα συγκατάθεσης για cookies. Χρησιμοποιούμε μόνο ό,τι χρειάζεται για να λειτουργεί η σελίδα όπως τη ζητήσατε:",
        [
          ...(process.env.NEXT_PUBLIC_DEVICE_BOOKINGS !== "0"?["Τα ραντεβού μου: απαραίτητο ασφαλές cookie για κάθε επερχόμενο online ραντεβού, χωρίς όνομα ή τηλέφωνο. Λήγει όταν ξεκινήσει το ραντεβού (το αργότερο σε 100 ημέρες). Το ίδιο cookie μπαίνει αν βρείτε τα ραντεβού σας με σύνδεσμο από το WhatsApp ή με κωδικό στο email σας. Η επιλογή «Διαγραφή από αυτή τη συσκευή» δεν ακυρώνει το ραντεβού. Στις κοινόχρηστες συσκευές του καταστήματος η αποθήκευση απενεργοποιείται."]:[]),
          "lang (cookie): η γλώσσα που επιλέξατε, για 1 χρόνο.",
          "emily-hair-visitor (cookie): μετρά τη δωρεάν δοκιμή μαλλιών και αποτρέπει κατάχρηση, για 24 ώρες.",
          "Σύνδεση στο Emily Club ή στη σελίδα της ομάδας (τοπική αποθήκευση): για να παραμένετε συνδεδεμένοι.",
          "Συσκευή ομάδας (cookie και τοπική αποθήκευση, 1 χρόνος για το cookie): μόνο σε συσκευές του προσωπικού, για να μην αποθηκεύονται εκεί στοιχεία πελατών και να μη μετρούν στα στατιστικά.",
          "Τα στοιχεία σας από το τελευταίο ραντεβού (τοπική αποθήκευση): για να συμπληρώνεται η φόρμα την επόμενη φορά. Μένουν μόνο στη συσκευή σας.",
          "Το καλάθι του καταστήματος και το θέμα εμφάνισης (τοπική αποθήκευση).",
          "Από πού ήρθατε (αποθήκευση καρτέλας): σβήνεται όταν κλείσετε την καρτέλα.",
        ],
        "Μπορείτε να τα σβήσετε όποτε θέλετε από τις ρυθμίσεις του browser σας.",
      ] },
      { h: "Η εφαρμογή για iPhone και Android", b: [
        "Η εφαρμογή Emily Nail Bar δείχνει τις ίδιες σελίδες κράτησης και ισχύει γι' αυτήν ό,τι γράφει αυτή η πολιτική. Επιπλέον:",
        [
          "Υπενθυμίσεις: αν τις ανοίξετε, το ίδιο το κινητό σας δείχνει ειδοποίηση μία μέρα και 2 ώρες πριν από το ραντεβού. Δεν στέλνεται τίποτα σε εμάς και μπορείτε να τις κλείσετε όποτε θέλετε.",
          "Αντίγραφο των επερχόμενων ραντεβού μένει στο κινητό σας, για να το βλέπετε χωρίς internet. Αν βάλετε το widget μας στην αρχική οθόνη, δείχνει το επόμενο ραντεβού από αυτό το αντίγραφο και το βλέπει όποιος βλέπει την οθόνη. Σβήνεται όταν διαγράψετε την εφαρμογή.",
          "Κάμερα: μόνο για τη δοκιμή νυχιών. Η εικόνα δεν φεύγει από το κινητό σας. Η δοκιμή μαλλιών με AI δεν υπάρχει στην εφαρμογή.",
          "Ημερολόγιο: ανοίγει η οθόνη νέου συμβάντος με το ραντεβού συμπληρωμένο. Δεν διαβάζουμε το ημερολόγιό σας.",
        ],
      ] },
      { h: "Πόσο καιρό κρατάμε τα δεδομένα", b: [[
        "Ραντεβού και κρατήσεις προϊόντων: όνομα, τηλέφωνο, email και σημειώσεις διαγράφονται 3 χρόνια μετά την ημερομηνία τους. Μένουν μόνο ανώνυμα στοιχεία (υπηρεσία, ημέρα, τιμή).",
        "Λίστα αναμονής: όσο χρειάζεται για να σας βρούμε ώρα. Μπορείτε να ζητήσετε να διαγραφείτε όποτε θέλετε.",
        "Email, μηνύματα WhatsApp και SMS για ραντεβού που στάλθηκαν: 90 ημέρες.",
        "Emily Club: όσο έχετε κάρτα. Μπορείτε να τη διαγράψετε όποτε θέλετε από τον λογαριασμό σας.",
        "Στοιχεία πληρωμών και αποδείξεων: όσο ορίζει η φορολογική νομοθεσία (συνήθως 5 χρόνια).",
        "Αναγνωριστικό σύνδεσης για προστασία από ψεύτικα ραντεβού: έως 2 ημέρες.",
        "Στατιστικά επισκεψιμότητας: 13 μήνες.",
        "Μηνύματα του βοηθού WhatsApp: 90 ημέρες.",
        "Φωτογραφίες δοκιμής: δεν αποθηκεύονται από το κατάστημα. Για δοκιμή με AI ισχύει και η πολιτική διατήρησης του επιλεγμένου παρόχου.",
      ]] },
      { h: "Τα δικαιώματά σας", b: [
        "Έχετε δικαίωμα πρόσβασης, διόρθωσης, διαγραφής, περιορισμού της επεξεργασίας, φορητότητας και εναντίωσης, καθώς και δικαίωμα να ανακαλέσετε τη συγκατάθεσή σας όποτε θέλετε, χωρίς να επηρεάζεται ό,τι έγινε πριν. Για να τα ασκήσετε επικοινωνήστε μαζί μας (" + C + "). Απαντάμε μέσα σε έναν μήνα.",
        "Αν θεωρείτε ότι δεν σεβαστήκαμε τα δεδομένα σας, μπορείτε να υποβάλετε καταγγελία στην " + DPA_EL + ".",
      ] },
      { h: "Ασφάλεια", b: ["Η σύνδεση με τον ιστότοπο είναι κρυπτογραφημένη (HTTPS). Η πρόσβαση στα ραντεβού και στα στοιχεία πελατών επιτρέπεται μόνο στο προσωπικό του καταστήματος, με σύνδεση σε λογαριασμό του καταστήματος. Η βάση δεδομένων κρατά καθημερινά αντίγραφα ασφαλείας."] },
      { h: "Παιδιά", b: ["Ο ιστότοπος απευθύνεται σε ενήλικες. Για ανήλικους κάτω των 15 ετών το ραντεβού το κλείνει ο γονέας ή κηδεμόνας."] },
      { h: "Αλλαγές", b: ["Αν αλλάξει κάτι σημαντικό σε αυτή την πολιτική, θα το ενημερώσουμε εδώ με νέα ημερομηνία."] },
    ],
  };
  return {
    title: "Privacy policy", updated: `Last updated: ${U}`,
    intro: "This page explains what personal data we collect when you use this website or book with us, why, how long we keep it and what your rights are, under the EU General Data Protection Regulation 2016/679 (GDPR) and Greek law 4624/2019.",
    sections: [
      { h: "Who we are", b: [`Data controller: ${W}.`, `For anything about your data, contact us: ${C}.`] },
      { h: "What we collect and why", b: [[
        "Bookings: first name, surname, mobile number, email (optional, or required when we ask for a confirmation code), services, date and time, and any notes you write. We record the same details when you book by phone or at the salon, with short staff notes about the appointment. We need these to book and look after your appointment (performance of a contract, GDPR Art. 6(1)(b)).",
        "Waiting list: if you ask us to tell you when a time opens up, we keep your name, mobile, services, the time you want and related notes (steps before a contract, Art. 6(1)(b)).",
        "Health matters (for example allergies): write them in the notes only if you want to, or tell your technician at the salon. We use them only to keep the service safe for you (explicit consent, Art. 9(2)(a)) and delete them if you ask.",
        "Booking emails: if you give an email, we send a confirmation, reminders (24 hours and 2 hours before) and a notice if we change or cancel the appointment. They are part of handling your appointment.",
        "Booking messages on WhatsApp (when switched on): if you book online without an email, or an email can't be delivered, we send a WhatsApp message to the mobile you gave: a confirmation, a reminder the day before, and a notice if the booking changes or is cancelled. Meta receives your number, the date and time, the services and price, the technician's name and the change link. These messages are part of handling your appointment and we never use them for advertising. If your phone can't receive WhatsApp, we may send the same message by SMS, through BudgetSMS. If you prefer email, give one when you book.",
        "Protection against fake bookings: we check that the mobile number is real and limit how many open bookings one number can hold (legitimate interest, Art. 6(1)(f)).",
        "Shop reservations: name, mobile, email, notes and the products you reserve, so we can have them ready for pickup. You pay at the salon.",
        "Emily Club: email (to sign in with a code), name, mobile, birthday day and month (optional), stamps, balance, group, the friend's code that referred you, and your card history. We need these to run your card (performance of a contract).",
        "Offers by email: only if you tick the box (consent, Art. 6(1)(a)). You can withdraw it at any time from your account or by asking us.",
        "Gift cards and online payments: amount, the recipient name and message you write, and the card code. Card payments are handled by Stripe; we never see or keep your card details. We keep transaction records as long as tax law requires (legal obligation, Art. 6(1)(c)).",
        "Nail try-on: the camera and your photos are processed only on your own device. Nothing is sent anywhere or stored by us.",
        "If you opt into the AI hair preview, your photo is sent to our configured provider (OpenRouter and Black Forest Labs, OpenAI, or Vercel AI Gateway and Google Vertex AI, depending on the option shown before upload) to generate the preview. We do not store it. The provider may retain data for abuse monitoring under its own policy. For the free preview and abuse prevention, we use an essential 24-hour cookie and pseudonymous browser and network identifiers. The quota counter does not store the raw IP address.",
        "Protection from fake bookings: when you book online we keep a scrambled id of your internet connection for up to 2 days, not the IP address itself. If unusually many bookings come from one phone number or connection, we ask for a code sent by email (legitimate interest in preventing abuse).",
        "Website statistics: we count visits, pages, where visitors came from (for example Google, Instagram, a QR code), country, device type and language, and we log technical page errors. This uses no cookies and does not store your IP address: the visitor id changes every day and can't follow you from one day to the next. We also use Vercel Web Analytics and Speed Insights, which are anonymous and cookie-free too (legitimate interest in improving the site).",
        "WhatsApp assistant for staff: salon admins can view and change bookings over WhatsApp. Their messages, and the booking details needed to answer, pass through Meta (WhatsApp) and Anthropic (the Claude AI model) or, when it does not respond, through OpenRouter to the same model. Their voice messages are turned into text by Microsoft (Azure) through OpenRouter.",
        "Notifications on the salon admins' phones (when they turn them on): the first name, time and service of an appointment are sent encrypted through their phone's notification service (Apple, Google, Mozilla or Microsoft).",
        "WhatsApp assistant for clients (when switched on): if you write to the salon on WhatsApp, an AI system answers, and says so in its first message. We process your WhatsApp number and name, your messages, and the bookings made with that number, to answer you and to book, move or cancel the appointment you ask for (performance of a contract, or steps before one). Nothing changes without your own “Yes”. Messages pass through Meta (WhatsApp) and Anthropic (Claude) or, when it does not respond, through OpenRouter to the same model, and the salon's admins can read them. If you send a voice message, Microsoft (Azure) turns it into text through OpenRouter, set so that they do not keep the recording. If you send a photo, it passes through the same providers as your messages, so that Claude can look at it and answer you. We keep the text of the chat, not the recordings or photos. You can ask for a person at any time, or book on the website or by phone instead.",
      ]] },
      { h: "Who processes data for us", b: [
        "We use trusted providers who process data only on our instructions, under a data processing agreement:",
        [
          "Supabase (database and code sign-in). Data is stored in Frankfurt, Germany (EU).",
          "Vercel (website hosting and anonymous statistics).",
          "Resend (sending emails).",
          "BudgetSMS (sending SMS, only when email or WhatsApp isn't possible).",
          "Stripe (online payments, when switched on).",
          "OpenRouter and Black Forest Labs, OpenAI, or Vercel AI Gateway and Google Vertex AI (only for haircut previews, depending on the provider shown before you give consent).",
          "Meta / WhatsApp, Anthropic and, as a backup, OpenRouter with the providers that host the Claude model, and OpenRouter with Microsoft (Azure) for voice messages (the WhatsApp assistant for staff and clients). Meta also delivers the WhatsApp messages about bookings.",
        ],
        "Some of these providers are in the USA. Transfers rely on the EU-US Data Privacy Framework or the European Commission's Standard Contractual Clauses. We never sell your data or share it for advertising.",
      ] },
      { h: "Cookies and storage on your device", b: [
        "We use no advertising or tracking cookies, which is why there is no cookie consent banner. We only store what the site needs to work the way you asked:",
        [
          ...(process.env.NEXT_PUBLIC_DEVICE_BOOKINGS !== "0"?["My appointments: a secure essential cookie for each upcoming online appointment, without a name or phone number. It expires at the start of the appointment (at most 100 days). The same cookie is set if you find your appointments with a link from WhatsApp or a code to your email. Forget on this device removes access without cancelling the booking. Shared salon devices do not remember client appointments."]:[]),
          "lang (cookie): the language you chose, for 1 year.",
          "emily-hair-visitor (cookie): counts the free hair preview and prevents abuse, for 24 hours.",
          "Sign-in to Emily Club or the team page (local storage): keeps you signed in.",
          "Team device (cookie and local storage, 1 year for the cookie): only on staff devices, so client details are not saved there and staff visits are not counted.",
          "Your details from your last booking (local storage): fills in the form next time. They stay on your device only.",
          "Your shop bag and display theme (local storage).",
          "Where your visit came from (tab storage): cleared when you close the tab.",
        ],
        "You can clear these at any time in your browser settings.",
      ] },
      { h: "The iPhone and Android app", b: [
        "The Emily Nail Bar app shows the same booking pages, and everything in this policy applies to it. In addition:",
        [
          "Reminders: if you turn them on, your own phone shows a notification one day and 2 hours before your appointment. Nothing is sent to us, and you can turn them off at any time.",
          "A copy of your upcoming appointments stays on your phone so you can see it without internet. If you put our widget on your home screen, it shows the next appointment from that copy, and anyone who can see the screen can read it. It is deleted when you delete the app.",
          "Camera: only for the nail try-on. The picture does not leave your phone. The AI hair preview is not part of the app.",
          "Calendar: the new-event screen opens with your appointment filled in. We do not read your calendar.",
        ],
      ] },
      { h: "How long we keep data", b: [[
        "Bookings and shop reservations: name, phone, email and notes are removed 3 years after the date. Only anonymous details (service, date, price) remain.",
        "Waiting list: as long as we need it to find you a time. You can ask us to remove you at any time.",
        "Sent booking emails, WhatsApp messages and SMS: 90 days.",
        "Emily Club: as long as you have a card. You can delete it at any time from your account.",
        "Payment and receipt records: as long as tax law requires (usually 5 years).",
        "Connection id for protection from fake bookings: up to 2 days.",
        "Website statistics: 13 months.",
        "WhatsApp assistant messages: 90 days.",
        "Try-on photos: not stored by the salon. For AI previews, the chosen provider’s retention policy also applies.",
      ]] },
      { h: "Your rights", b: [
        "You have the right to access, correct, delete, restrict, port and object to the processing of your data, and to withdraw consent at any time without affecting what happened before. To use them, contact us (" + C + "). We reply within one month.",
        "If you think we have not respected your data, you can complain to the " + DPA_EN + ".",
      ] },
      { h: "Security", b: ["The connection to this site is encrypted (HTTPS). Bookings and client details are only open to salon staff, signed in to a salon account. The database is backed up daily."] },
      { h: "Children", b: ["This site is meant for adults. For children under 15, a parent or guardian makes the booking."] },
      { h: "Changes", b: ["If anything important changes in this policy, we will update it here with a new date."] },
    ],
  };
}

export function termsDoc(s: SalonSettings, lang: Lang): LegalDoc {
  const W = who(s, lang), C = contact(s, lang), U = fmtDate(lang);
  if (lang === "el") return {
    title: "Όροι χρήσης", updated: `Τελευταία ενημέρωση: ${U}`,
    intro: `Οι όροι αυτοί ισχύουν για τη χρήση του ιστότοπου, τα ραντεβού, τις κρατήσεις προϊόντων, το Emily Club και τις δωροκάρτες του ${s.name}. Χρησιμοποιώντας τον ιστότοπο τους αποδέχεστε.`,
    sections: [
      { h: "Ποιοι είμαστε", b: [`${W}. Επικοινωνία: ${C}.`] },
      { h: "Ραντεβού", b: [[
        "Η κράτηση ραντεβού μέσω του ιστότοπου είναι δωρεάν. Χρειάζονται όνομα, επώνυμο και κινητό. Λαμβάνετε επιβεβαίωση στην οθόνη και, αν δώσετε email, και με email. Αν δεν δώσετε email, δεν στέλνουμε υπενθύμιση.",
        "Οι τιμές και οι διάρκειες είναι ενδεικτικές. Η τελική τιμή μπορεί να διαφέρει ανάλογα με τη δουλειά που θα χρειαστεί (π.χ. αφαίρεση, επιδιόρθωση, σχέδια), και θα σας ενημερώσουμε πριν ξεκινήσουμε.",
        "Μπορείτε να αλλάξετε ή να ακυρώσετε δωρεάν το ραντεβού σας έως 24 ώρες πριν, από τη σελίδα «Τα ραντεβού μου» στη συσκευή που κλείσατε, από τον σύνδεσμο της επιβεβαίωσης ή τηλεφωνικά.",
        "Αν αργήσετε πάνω από 15 λεπτά, μπορεί να χρειαστεί να συντομεύσουμε την υπηρεσία ή να ορίσουμε νέα ώρα, ώστε να μην καθυστερήσουν οι επόμενοι πελάτες.",
        "Αν κάποιος αριθμός κάνει επανειλημμένα ακυρώσεις της τελευταίας στιγμής ή δεν εμφανίζεται, μπορούμε να ζητάμε να κλείνει ραντεβού τηλεφωνικά.",
        "Ενημερώστε μας για αλλεργίες, ερεθισμούς, μυκητιάσεις ή άλλα θέματα υγείας νυχιών και δέρματος. Μπορούμε να αρνηθούμε ή να αλλάξουμε μια υπηρεσία αν δεν είναι ασφαλής για εσάς.",
        "Η πληρωμή γίνεται στο κατάστημα, εκτός αν πληρώσατε ήδη με υπόλοιπο κάρτας ή δωροκάρτα.",
      ]] },
      { h: "Κρατήσεις προϊόντων", b: [[
        "Τα προϊόντα του ηλεκτρονικού καταστήματος κρατούνται για παραλαβή από το κατάστημα. Πληρώνετε κατά την παραλαβή.",
        "Θα σας ενημερώσουμε όταν είναι έτοιμα και για πόσο τα κρατάμε. Οι τιμές περιλαμβάνουν ΦΠΑ. Αν κάποιο προϊόν δεν είναι πλέον διαθέσιμο, θα σας ενημερώσουμε.",
      ]] },
      { h: "Emily Club", b: [[
        "Η συμμετοχή είναι δωρεάν. Οι σφραγίδες, οι ανταμοιβές, οι προσφορές και οι κανόνες της Παρέας περιγράφονται στη σελίδα του Club.",
        "Μπορούμε να αλλάξουμε τους κανόνες του Club για το μέλλον, με ενημέρωση στον ιστότοπο. Ό,τι έχετε ήδη κερδίσει (σφραγίδες, υπόλοιπο) παραμένει.",
        "Το υπόλοιπο της προπληρωμένης κάρτας χρησιμοποιείται για υπηρεσίες και προϊόντα του καταστήματος, δεν έχει ημερομηνία λήξης και δεν εξαργυρώνεται σε μετρητά, εκτός αν το προβλέπει ο νόμος.",
        "Το μηνιαίο πλάνο ανανεώνεται κάθε μήνα και μπορείτε να το ακυρώσετε όποτε θέλετε από τον λογαριασμό σας· η ακύρωση ισχύει από την επόμενη χρέωση.",
        "Μπορείτε να διαγράψετε την κάρτα σας όποτε θέλετε. Το αχρησιμοποίητο υπόλοιπο χάνεται με τη διαγραφή, γι' αυτό χρησιμοποιήστε το πρώτα ή μιλήστε μαζί μας.",
      ]] },
      { h: "Δωροκάρτες", b: [[
        "Οι δωροκάρτες ισχύουν 12 μήνες από την αγορά, για οποιαδήποτε υπηρεσία ή προϊόν του καταστήματος, και δεν εξαργυρώνονται σε μετρητά.",
        "Όποιος έχει τον κωδικό μπορεί να τη χρησιμοποιήσει, οπότε φυλάξτε τον όπως τα μετρητά.",
      ]] },
      { h: "Ηλεκτρονικές αγορές και δικαίωμα υπαναχώρησης", b: [
        "Για δωροκάρτες, προπληρωμένες κάρτες και το μηνιαίο πλάνο που αγοράζετε online έχετε δικαίωμα υπαναχώρησης μέσα σε 14 ημέρες από την αγορά, χωρίς αιτιολογία, σύμφωνα με τον ν. 2251/1994, εφόσον δεν έχουν χρησιμοποιηθεί. Επικοινωνήστε μαζί μας και θα σας επιστρέψουμε τα χρήματα με τον ίδιο τρόπο πληρωμής μέσα σε 14 ημέρες.",
      ] },
      { h: "Δοκιμή online (try-on)", b: ["Οι εικόνες της δοκιμής νυχιών και μαλλιών είναι ενδεικτικές, για να πάρετε μια ιδέα. Το αποτέλεσμα στο κατάστημα εξαρτάται από τα νύχια, τα μαλλιά και τα προϊόντα και μπορεί να διαφέρει."] },
      { h: "Περιεχόμενο", b: ["Οι φωτογραφίες, τα κείμενα και το λογότυπο ανήκουν στο κατάστημα ή στους δημιουργούς τους. Μην τα αντιγράφετε για εμπορική χρήση χωρίς άδεια. Μην χρησιμοποιείτε τον ιστότοπο για ψεύτικες κρατήσεις ή για να τον επιβαρύνετε."] },
      { h: "Ευθύνη", b: ["Προσπαθούμε ο ιστότοπος να λειτουργεί σωστά και οι πληροφορίες να είναι ακριβείς, αλλά μπορεί να υπάρξουν λάθη ή διακοπές. Αν δείτε κάτι λάθος, τηλεφωνήστε μας. Τίποτα σε αυτούς τους όρους δεν περιορίζει τα δικαιώματά σας ως καταναλωτή."] },
      { h: "Παράπονα και εφαρμοστέο δίκαιο", b: [
        `Για οποιοδήποτε παράπονο μιλήστε πρώτα μαζί μας (${C}) και θα προσπαθήσουμε να το λύσουμε. Μπορείτε επίσης να απευθυνθείτε στον Συνήγορο του Καταναλωτή (www.synigoroskatanaloti.gr) ή σε άλλο φορέα εναλλακτικής επίλυσης διαφορών.`,
        "Ισχύει το ελληνικό δίκαιο. Αρμόδια είναι τα δικαστήρια της Αθήνας, με την επιφύλαξη των δικαιωμάτων που σας δίνει ο νόμος ως καταναλωτή.",
      ] },
      { h: "Βοηθός WhatsApp", b: ["Όταν είναι ενεργός, στο WhatsApp του καταστήματος απαντά σύστημα τεχνητής νοημοσύνης που μπορεί να κάνει λάθη. Ένα ραντεβού κλείνει, αλλάζει ή ακυρώνεται μόνο αφού απαντήσετε «Ναι» στην περίληψη που σας στέλνει. Μπορείτε να ζητήσετε άνθρωπο όποτε θέλετε."] },
      { h: "Αλλαγές στους όρους", b: ["Αν αλλάξουν οι όροι, θα τους βρείτε εδώ με νέα ημερομηνία. Για ένα ραντεβού ή μια αγορά ισχύουν οι όροι της ημέρας που έγινε."] },
      { h: "Δεδομένα", b: ["Το πώς χειριζόμαστε τα προσωπικά σας δεδομένα περιγράφεται στην Πολιτική απορρήτου."] },
    ],
  };
  return {
    title: "Terms of use", updated: `Last updated: ${U}`,
    intro: `These terms cover the use of this website, bookings, shop reservations, Emily Club and gift cards of ${s.name}. By using the site you accept them.`,
    sections: [
      { h: "Who we are", b: [`${W}. Contact: ${C}.`] },
      { h: "Bookings", b: [[
        "Booking online is free. We need your first name, surname and mobile number. You get a confirmation on screen and, if you give an email, by email too. Without an email, we don't send a reminder.",
        "Prices and durations are a guide. The final price can differ with the work needed (for example removal, repairs or nail art), and we will tell you before we start.",
        "You can change or cancel your booking free of charge up to 24 hours before, from “My appointments” on the device you booked with, from the link in your confirmation or by phone.",
        "If you are more than 15 minutes late, we may need to shorten the service or find a new time, so the next clients aren't kept waiting.",
        "If a number keeps cancelling at the last minute or not showing up, we may ask that it books by phone instead.",
        "Please tell us about allergies, irritation, fungal infections or other nail and skin health issues. We may refuse or change a service if it isn't safe for you.",
        "You pay at the salon, unless you already paid with card credit or a gift card.",
      ]] },
      { h: "Shop reservations", b: [[
        "Products in the online shop are reserved for pickup at the salon. You pay when you collect them.",
        "We will tell you when they are ready and how long we can hold them. Prices include VAT. If a product is no longer available, we will let you know.",
      ]] },
      { h: "Emily Club", b: [[
        "Membership is free. Stamps, rewards, deals and group rules are described on the Club page.",
        "We may change the Club rules going forward, with notice on the website. Anything you have already earned (stamps, balance) stays yours.",
        "Prepaid card credit is for services and products at the salon, does not expire and cannot be exchanged for cash, unless the law requires it.",
        "The monthly plan renews each month and you can cancel it at any time from your account; cancelling takes effect from the next charge.",
        "You can delete your card at any time. Unused credit is lost when the card is deleted, so use it first or talk to us.",
      ]] },
      { h: "Gift cards", b: [[
        "Gift cards are valid for 12 months from purchase, for any service or product at the salon, and cannot be exchanged for cash.",
        "Anyone with the code can use it, so keep it safe like cash.",
      ]] },
      { h: "Online purchases and your right to cancel", b: [
        "For gift cards, prepaid cards and the monthly plan bought online, you can cancel within 14 days of purchase without giving a reason, under Greek consumer law 2251/1994, as long as they have not been used. Contact us and we will refund you by the same payment method within 14 days.",
      ] },
      { h: "Online try-on", b: ["Nail and hair try-on images are a guide to give you an idea. The result at the salon depends on your nails, hair and the products, and can differ."] },
      { h: "Content", b: ["Photos, texts and the logo belong to the salon or their creators. Please don't copy them for commercial use without permission. Don't use the site for fake bookings or to overload it."] },
      { h: "Liability", b: ["We try to keep the site working and the information accurate, but mistakes or outages can happen. If something looks wrong, please call us. Nothing in these terms limits your rights as a consumer."] },
      { h: "Complaints and governing law", b: [
        `For any complaint, please talk to us first (${C}) and we will try to sort it out. You can also contact the Greek Consumer Ombudsman (www.synigoroskatanaloti.gr) or another alternative dispute resolution body.`,
        "Greek law applies. The courts of Athens have jurisdiction, without affecting the rights the law gives you as a consumer.",
      ] },
      { h: "WhatsApp assistant", b: ["When it is switched on, an AI system answers on the salon's WhatsApp, and it can make mistakes. An appointment is booked, moved or cancelled only after you answer “Yes” to the summary it sends. You can ask for a person at any time."] },
      { h: "Changes to these terms", b: ["If these terms change, you will find them here with a new date. A booking or purchase follows the terms of the day it was made."] },
      { h: "Your data", b: ["How we handle your personal data is described in the Privacy policy."] },
    ],
  };
}
