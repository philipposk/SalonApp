import type { GreekAddress, Lang } from "./i18n";

// Words for the Emily Club pages. Kept apart from i18n.ts so the two can change independently.
type Perk = { t: string; d: (n: number, r: string, min: string) => string };
const en = {
  nav: "Club", account: "My card", signIn: "Sign in",
  script: "For our regulars", title: "Emily Club",
  sub: "Free to join. Booking stays open to everyone, with or without an account.",
  join: "Join free", open: "Open my card",
  perks: [
    { t: "Stamp card", d: (n: number, r: string, min: string) => `One stamp for every visit of ${min} or more. ${n} stamps become ${r} off.` },
    { t: "Birthday treat", d: () => "French, ombré or a built design on us in your birthday month." },
    { t: "Members' deals", d: () => "Quiet-hours offers, shown and applied only when you are signed in." },
    { t: "Bring a friend", d: (_n: number, r: string) => `${r} off for both of you after your friend's first visit.` },
    { t: "Your appointments", d: () => "See, change and rebook your visits in one place." },
    { t: "Family and friends", d: (n: number) => `Make a group of up to ${n}. You share one stamp card and one balance.` },
  ] as Perk[],
  dealsScript: "This month", dealsTitle: "Deals", dealsNone: "No deals right now. Check back soon.", off: (p: number) => `${p}% off`, membersOnly: "Members", groupOnly: "Groups",
  cardScript: "Pay ahead, get more", cardTitle: "Prepaid card", cardSub: "Top up once and spend it on any service. Share it with your group.",
  pays: (p: string, c: string) => `Pay ${p}, spend ${c}`, buy: "Buy online", atSalon: "Available at the studio", signInFirst: "Sign in to buy",
  planScript: "Every month", planTitle: "Monthly plan", planSub: (p: string, c: string) => `${p} a month gives you ${c} to spend each month, on any service. Unused credit stays on your card. Stop whenever you like.`,
  planStart: "Start the plan", planOn: (d: string) => `Your plan is active. Next payment on ${d}.`, planEnding: (d: string) => `Your plan ends on ${d}.`, planStop: "Stop the plan", planStopped: "Your plan will stop at the end of this month.",
  giftScript: "A little gift", giftTitle: "Gift cards", giftSub: "For any service at the studio. Valid for 12 months.", giftFor: "Who is it for? (optional)", giftBuy: (p: string) => `Buy a ${p} gift card`,
  giftStyle: "Choose a card", giftStyles: { marble: "Marble", deep: "Burgundy", ribbon: "Ribbon", note: "With love" } as Record<string, string>,
  giftAmount: "Amount", giftTreats: "Or a treat", giftTo: "Who is it for?", giftMsg: "A few words (optional)", giftHow: "After you pay you get a link to the card. Send it by message, or print it and put it in an envelope.",
  giftTill: "Gift cards are sold at the studio for now. Tell us the card and the name you want, and we print it for you or send you the link.",
  giftOpen: "Open the card", giftShare: "Copy the link", giftCopied: "Link copied", giftPrint: "Print the card",
  giftForYou: "A gift for you", giftFrom: (n: string) => `From ${n}`, giftValid: (d: string) => `Valid until ${d}.`, giftWorth: (a: string) => `Worth ${a} at the studio.`,
  giftUsedNote: "This gift card has been added to a club card.", giftBook: "Book a visit", giftAdd: "Add it to my card",
  giftUseHow: "Show this card at the studio when you pay, or add it to your Emily Club card and use it a little at a time.", giftNone: "We couldn't find this gift card. Please check the link.",
  giftHave: "Have a gift card?", giftCode: "Gift card code", giftUse: "Add to my card", giftAdded: (a: string) => `${a} added to your card.`, giftYours: "Gift cards you bought", giftUsed: "used", giftPage: "Gift cards",
  paid: "Thank you! Your payment went through. It can take a minute to show on your card.",
  // sign in
  inTitle: "Sign in", inSub: "We email you a 6-digit code. No password needed.", email: "Email", send: "Email me a code", sending: "Sending…",
  sent: (e: string) => `We sent a code to ${e}. Type it here:`, verify: "Sign in", other: "Use a different email", badCode: "That code didn't work. Check it or send a new one.", sendErr: "We couldn't send the code. Please try again in a minute.",
  // join form
  joinTitle: "Your card", joinSub: "A few details to set it up.", name: "Full name", phone: "Mobile phone", bday: "Birthday (optional)", day: "Day", month: "Month",
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  marketing: "Email me offers from Emily Nail Bar (optional)", refCode: "A friend's card code (optional)", save: "Save", saving: "Saving…", create: "Create my card",
  // account
  hi: (n: string) => `Hi, ${n}`, stamps: "Stamp card", stampsLeft: (n: number, r: string) => (n === 1 ? `1 more visit for ${r} off` : `${n} more visits for ${r} off`),
  balance: "Balance", balanceSub: "Tell us at the till and we take it off your bill.", cardCode: "Card code", cardCodeSub: "Show this at the studio, or give it to a friend when they join.",
  birthday: "Happy birthday month! A french, ombré or built design is on us on your next visit.",
  visits: "My appointments", noVisits: "No appointments yet.", book: "Book an appointment", manage: "Change or cancel", again: "Book again", saved: (d: string) => `${d} off with your deal`,
  group: "Family and friends", groupSub: (n: number) => `Up to ${n} people share one stamp card and one balance.`, groupName: "Name of the group", groupCreate: "Create a group",
  groupJoin: "Join with a code", groupCode: "Group code", groupInvite: "Invite code", groupInviteSub: "Send this code to the people you want in your group.", groupLeave: "Leave the group", groupClose: "Close the group", you: "you",
  history: "Latest activity", details: "My details", signOut: "Sign out", remove: "Delete my card", removeAsk: "Delete your card? Stamps and balance are lost. Your appointments stay booked.",
  reasons: { visit: "Visit", reward: "Full stamp card", topup: "Prepaid card", gift: "Gift card", referral: "Bring a friend", redeem: "Used at the studio", subscription: "Monthly plan", adjust: "Correction", expire: "Expired", refund: "Refund" } as Record<string, string>,
  stampWord: (n: number): string => (Math.abs(n) === 1 ? "stamp" : "stamps"),
  // booking
  bookHint: "Have a card? Sign in to collect a stamp and get members' deals.", bookAs: (n: string) => `Booking as ${n}. This visit counts on your card.`, deal: "Deal", bookedJoin: "Collect a stamp for this visit: join Emily Club, free.",
  errors: {
    generic: "Something went wrong. Please try again.", bad_phone: "Please enter a real mobile number, e.g. 69XX XXX XXX.", bad_code: "This code is not valid or was already used.",
    in_circle: "You are already in a group.", circle_full: "This group is full.", not_found: "We couldn't find that code.", not_member: "Please sign in first.", not_enough: "Not enough balance.", missing_details: "Please fill in your name.", off: "Online payment is not available yet. You can buy this at the studio.",
  } as Record<string, string>,
};

export type ClubDict = typeof en;

const el: ClubDict = {
  nav: "Club", account: "Η κάρτα μου", signIn: "Σύνδεση",
  script: "For our regulars", title: "Emily Club",
  sub: "Η εγγραφή είναι δωρεάν. Το ραντεβού κλείνεται όπως πάντα, με ή χωρίς λογαριασμό.",
  join: "Δωρεάν εγγραφή", open: "Η κάρτα μου",
  perks: [
    { t: "Κάρτα με σφραγίδες", d: (n: number, r: string, min: string) => `Μία σφραγίδα σε κάθε επίσκεψη από ${min} και πάνω. Με ${n} σφραγίδες κερδίζετε ${r} έκπτωση.` },
    { t: "Δώρο γενεθλίων", d: () => "Γαλλικό, ombré ή χτιστό σχέδιο δώρο τον μήνα των γενεθλίων σας." },
    { t: "Προσφορές για μέλη", d: () => "Προσφορές για τις ήσυχες ώρες, που ισχύουν όταν έχετε συνδεθεί." },
    { t: "Φέρτε μια φίλη ή έναν φίλο", d: (_n: number, r: string) => `${r} έκπτωση και για τους δύο μετά την πρώτη επίσκεψη.` },
    { t: "Τα ραντεβού σας", d: () => "Δείτε, αλλάξτε και κλείστε ξανά τα ραντεβού σας από ένα σημείο." },
    { t: "Παρέα", d: (n: number) => `Φτιάξτε μια Παρέα έως ${n} άτομα, οικογένεια ή φίλοι. Μοιράζεστε μία κάρτα και ένα υπόλοιπο.` },
  ],
  dealsScript: "This month", dealsTitle: "Προσφορές", dealsNone: "Δεν υπάρχουν προσφορές αυτή τη στιγμή.", off: (p: number) => `-${p}%`, membersOnly: "Για μέλη", groupOnly: "Για Παρέες",
  cardScript: "Pay ahead, get more", cardTitle: "Προπληρωμένη κάρτα", cardSub: "Φορτίστε μία φορά και ξοδέψτε το ποσό σε όποια υπηρεσία θέλετε. Μοιράζεται και με την Παρέα σας.",
  pays: (p: string, c: string) => `Πληρώνετε ${p}, ξοδεύετε ${c}`, buy: "Αγορά online", atSalon: "Διαθέσιμη στο κατάστημα", signInFirst: "Συνδεθείτε για αγορά",
  planScript: "Every month", planTitle: "Μηνιαίο πλάνο", planSub: (p: string, c: string) => `Με ${p} τον μήνα έχετε ${c} κάθε μήνα για όποια υπηρεσία θέλετε. Ό,τι δεν ξοδέψετε μένει στην κάρτα σας. Σταματάτε όποτε θέλετε.`,
  planStart: "Ξεκινήστε το πλάνο", planOn: (d: string) => `Το πλάνο σας είναι ενεργό. Επόμενη χρέωση στις ${d}.`, planEnding: (d: string) => `Το πλάνο σας λήγει στις ${d}.`, planStop: "Διακοπή πλάνου", planStopped: "Το πλάνο θα σταματήσει στο τέλος του μήνα.",
  giftScript: "A little gift", giftTitle: "Δωροκάρτες", giftSub: "Για όλες τις υπηρεσίες του καταστήματος. Ισχύουν για 12 μήνες.", giftFor: "Για ποιον είναι; (προαιρετικό)", giftBuy: (p: string) => `Αγορά δωροκάρτας ${p}`,
  giftStyle: "Διαλέξτε κάρτα", giftStyles: { marble: "Μάρμαρο", deep: "Μπορντό", ribbon: "Κορδέλα", note: "Με αγάπη" },
  giftAmount: "Ποσό", giftTreats: "Ή μια περιποίηση", giftTo: "Για ποιον είναι;", giftMsg: "Λίγα λόγια (προαιρετικό)", giftHow: "Μετά την πληρωμή παίρνετε έναν σύνδεσμο για την κάρτα. Στείλτε τον με μήνυμα ή εκτυπώστε την κάρτα και βάλτε τη σε φάκελο.",
  giftTill: "Οι δωροκάρτες πωλούνται προς το παρόν στο κατάστημα. Πείτε μας ποια κάρτα και ποιο όνομα θέλετε, και σας την εκτυπώνουμε ή σας στέλνουμε τον σύνδεσμο.",
  giftOpen: "Άνοιγμα κάρτας", giftShare: "Αντιγραφή συνδέσμου", giftCopied: "Ο σύνδεσμος αντιγράφηκε", giftPrint: "Εκτύπωση κάρτας",
  giftForYou: "Ένα δώρο για εσάς", giftFrom: (n: string) => `Από ${n}`, giftValid: (d: string) => `Ισχύει έως ${d}.`, giftWorth: (a: string) => `Αξίας ${a} στο κατάστημα.`,
  giftUsedNote: "Αυτή η δωροκάρτα έχει ήδη προστεθεί σε κάρτα Emily Club.", giftBook: "Κλείστε ραντεβού", giftAdd: "Προσθήκη στην κάρτα μου",
  giftUseHow: "Δείξτε την κάρτα στο κατάστημα όταν πληρώνετε, ή προσθέστε τη στην κάρτα σας Emily Club και χρησιμοποιήστε τη λίγο λίγο.", giftNone: "Δεν βρήκαμε αυτή τη δωροκάρτα. Ελέγξτε τον σύνδεσμο.",
  giftHave: "Έχετε δωροκάρτα;", giftCode: "Κωδικός δωροκάρτας", giftUse: "Προσθήκη στην κάρτα μου", giftAdded: (a: string) => `Προστέθηκαν ${a} στην κάρτα σας.`, giftYours: "Δωροκάρτες που αγοράσατε", giftUsed: "χρησιμοποιήθηκε", giftPage: "Δωροκάρτες",
  paid: "Ευχαριστούμε! Η πληρωμή ολοκληρώθηκε. Μπορεί να χρειαστεί ένα λεπτό για να φανεί στην κάρτα σας.",
  inTitle: "Σύνδεση", inSub: "Σας στέλνουμε έναν 6ψήφιο κωδικό με email. Δεν χρειάζεται κωδικός πρόσβασης.", email: "Email", send: "Στείλτε μου κωδικό", sending: "Αποστολή…",
  sent: (e: string) => `Στείλαμε έναν κωδικό στο ${e}. Γράψτε τον εδώ:`, verify: "Σύνδεση", other: "Άλλο email", badCode: "Ο κωδικός δεν είναι σωστός. Ελέγξτε τον ή ζητήστε νέο.", sendErr: "Δεν μπορέσαμε να στείλουμε τον κωδικό. Δοκιμάστε ξανά σε ένα λεπτό.",
  joinTitle: "Η κάρτα σας", joinSub: "Λίγα στοιχεία για να τη φτιάξουμε.", name: "Ονοματεπώνυμο", phone: "Κινητό τηλέφωνο", bday: "Γενέθλια (προαιρετικό)", day: "Ημέρα", month: "Μήνας",
  months: ["Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος", "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος"],
  marketing: "Θέλω να λαμβάνω προσφορές του Emily Nail Bar με email (προαιρετικό)", refCode: "Κωδικός κάρτας φίλου ή φίλης (προαιρετικό)", save: "Αποθήκευση", saving: "Αποθήκευση…", create: "Δημιουργία κάρτας",
  hi: (n: string) => `Γεια σας, ${n}`, stamps: "Κάρτα με σφραγίδες", stampsLeft: (n: number, r: string) => (n === 1 ? `Ακόμα 1 επίσκεψη για ${r} έκπτωση` : `Ακόμα ${n} επισκέψεις για ${r} έκπτωση`),
  balance: "Υπόλοιπο", balanceSub: "Πείτε το στο ταμείο και το αφαιρούμε από τον λογαριασμό σας.", cardCode: "Κωδικός κάρτας", cardCodeSub: "Δείξτε τον στο κατάστημα, ή δώστε τον σε όποιον γραφτεί με σύστασή σας.",
  birthday: "Χρόνια πολλά! Αυτόν τον μήνα το γαλλικό, το ombré ή ένα χτιστό σχέδιο είναι δώρο στην επόμενη επίσκεψή σας.",
  visits: "Τα ραντεβού μου", noVisits: "Δεν έχετε ραντεβού ακόμα.", book: "Κλείστε ραντεβού", manage: "Αλλαγή ή ακύρωση", again: "Ξανά το ίδιο", saved: (d: string) => `${d} έκπτωση με την προσφορά σας`,
  group: "Παρέα", groupSub: (n: number) => `Έως ${n} άτομα μοιράζονται μία κάρτα με σφραγίδες και ένα υπόλοιπο.`, groupName: "Όνομα της Παρέας", groupCreate: "Δημιουργία Παρέας",
  groupJoin: "Έχω κωδικό", groupCode: "Κωδικός Παρέας", groupInvite: "Κωδικός πρόσκλησης", groupInviteSub: "Στείλτε αυτόν τον κωδικό σε όσους θέλετε στην Παρέα σας.", groupLeave: "Αποχώρηση", groupClose: "Κλείσιμο Παρέας", you: "εσείς",
  history: "Τελευταίες κινήσεις", details: "Τα στοιχεία μου", signOut: "Αποσύνδεση", remove: "Διαγραφή κάρτας", removeAsk: "Να διαγραφεί η κάρτα σας; Οι σφραγίδες και το υπόλοιπο χάνονται. Τα ραντεβού σας μένουν κλεισμένα.",
  reasons: { visit: "Επίσκεψη", reward: "Γεμάτη κάρτα", topup: "Προπληρωμένη κάρτα", gift: "Δωροκάρτα", referral: "Σύσταση", redeem: "Χρήση στο κατάστημα", subscription: "Μηνιαίο πλάνο", adjust: "Διόρθωση", expire: "Λήξη", refund: "Επιστροφή" },
  stampWord: (n: number) => (Math.abs(n) === 1 ? "σφραγίδα" : "σφραγίδες"),
  bookHint: "Έχετε κάρτα; Συνδεθείτε για σφραγίδα και προσφορές μελών.", bookAs: (n: string) => `Ραντεβού ως ${n}. Η επίσκεψη μετράει στην κάρτα σας.`, deal: "Προσφορά", bookedJoin: "Κερδίστε σφραγίδα για αυτή την επίσκεψη: γραφτείτε δωρεάν στο Emily Club.",
  errors: {
    generic: "Κάτι πήγε στραβά. Δοκιμάστε ξανά.", bad_phone: "Βάλτε ένα πραγματικό κινητό, π.χ. 69XX XXX XXX.", bad_code: "Ο κωδικός δεν ισχύει ή έχει ήδη χρησιμοποιηθεί.",
    in_circle: "Είστε ήδη σε Παρέα.", circle_full: "Η Παρέα είναι πλήρης.", not_found: "Δεν βρήκαμε αυτόν τον κωδικό.", not_member: "Συνδεθείτε πρώτα.", not_enough: "Το υπόλοιπο δεν φτάνει.", missing_details: "Συμπληρώστε το όνομά σας.", off: "Η online πληρωμή δεν είναι ακόμα διαθέσιμη. Μπορείτε να την αγοράσετε στο κατάστημα.",
  },
};

const elSingular: ClubDict = {
  ...el,
  perks: [
    { ...el.perks[0], d: (n, r, min) => `Μία σφραγίδα σε κάθε επίσκεψη από ${min} και πάνω. Με ${n} σφραγίδες κερδίζεις ${r} έκπτωση.` },
    { ...el.perks[1], d: () => "Γαλλικό, ombré ή χτιστό σχέδιο δώρο τον μήνα των γενεθλίων σου." },
    { ...el.perks[2], d: () => "Προσφορές για τις ήσυχες ώρες, που ισχύουν όταν έχεις συνδεθεί." },
    { ...el.perks[3], t: "Φέρε μια φίλη ή έναν φίλο" },
    { t: "Τα ραντεβού σου", d: () => "Δες, άλλαξε και κλείσε ξανά τα ραντεβού σου από ένα σημείο." },
    { ...el.perks[5], d: (n) => `Φτιάξε μια Παρέα έως ${n} άτομα, οικογένεια ή φίλους. Η Παρέα μοιράζεται μία κάρτα και ένα υπόλοιπο.` },
  ],
  cardSub: "Φόρτισε μία φορά και ξόδεψε το ποσό σε όποια υπηρεσία θέλεις. Η κάρτα μοιράζεται και με την Παρέα σου.",
  pays: (p, c) => `Πληρώνεις ${p}, ξοδεύεις ${c}`, signInFirst: "Συνδέσου για αγορά",
  planSub: (p, c) => `Με ${p} τον μήνα έχεις ${c} για όποια υπηρεσία θέλεις. Ό,τι δεν ξοδέψεις μένει στην κάρτα σου. Σταματάς όποτε θέλεις.`,
  planStart: "Ξεκίνα το πλάνο", planOn: (d) => `Το πλάνο σου είναι ενεργό. Επόμενη χρέωση στις ${d}.`, planEnding: (d) => `Το πλάνο σου λήγει στις ${d}.`,
  giftStyle: "Διάλεξε κάρτα", giftHow: "Μετά την πληρωμή παίρνεις έναν σύνδεσμο για την κάρτα. Στείλ' τον με μήνυμα ή εκτύπωσε την κάρτα και βάλε τη σε φάκελο.",
  giftTill: "Οι δωροκάρτες πωλούνται προς το παρόν στο κατάστημα. Πες μας ποια κάρτα και ποιο όνομα θέλεις, και θα σου την εκτυπώσουμε ή θα σου στείλουμε τον σύνδεσμο.",
  giftForYou: "Ένα δώρο για σένα", giftBook: "Κλείσε ραντεβού",
  giftUseHow: "Δείξε την κάρτα στο κατάστημα όταν πληρώνεις ή πρόσθεσέ τη στην κάρτα σου Emily Club και χρησιμοποίησέ τη λίγο λίγο.",
  giftNone: "Δεν βρήκαμε αυτή τη δωροκάρτα. Έλεγξε τον σύνδεσμο.", giftHave: "Έχεις δωροκάρτα;",
  giftAdded: (a) => `Προστέθηκαν ${a} στην κάρτα σου.`, giftYours: "Δωροκάρτες που αγόρασες",
  paid: "Ευχαριστούμε! Η πληρωμή ολοκληρώθηκε. Μπορεί να χρειαστεί ένα λεπτό για να φανεί στην κάρτα σου.",
  inSub: "Σου στέλνουμε έναν 6ψήφιο κωδικό με email. Δεν χρειάζεται κωδικός πρόσβασης.", send: "Στείλε μου κωδικό",
  sent: (e) => `Στείλαμε έναν κωδικό στο ${e}. Γράψε τον εδώ:`,
  badCode: "Ο κωδικός δεν είναι σωστός. Έλεγξέ τον ή ζήτησε νέο.", sendErr: "Δεν μπορέσαμε να στείλουμε τον κωδικό. Δοκίμασε ξανά σε ένα λεπτό.",
  joinTitle: "Η κάρτα σου", hi: (n) => `Γεια σου, ${n}`,
  balanceSub: "Πες το στο ταμείο και το αφαιρούμε από τον λογαριασμό σου.",
  cardCodeSub: "Δείξ' τον στο κατάστημα ή δώσ' τον σε όποιον γραφτεί με σύστασή σου.",
  birthday: "Χρόνια πολλά! Αυτόν τον μήνα το γαλλικό, το ombré ή ένα χτιστό σχέδιο είναι δώρο στην επόμενή σου επίσκεψη.",
  noVisits: "Δεν έχεις ραντεβού ακόμα.", book: "Κλείσε ραντεβού", saved: (d) => `${d} έκπτωση με την προσφορά σου`,
  groupInviteSub: "Στείλε αυτόν τον κωδικό σε όσους θέλεις στην Παρέα σου.", you: "εσύ",
  removeAsk: "Να διαγραφεί η κάρτα σου; Οι σφραγίδες και το υπόλοιπο χάνονται. Τα ραντεβού σου μένουν κλεισμένα.",
  bookHint: "Έχεις κάρτα; Συνδέσου για σφραγίδα και προσφορές μελών.", bookAs: (n) => `Ραντεβού ως ${n}. Η επίσκεψη μετράει στην κάρτα σου.`,
  bookedJoin: "Κέρδισε σφραγίδα για αυτή την επίσκεψη: γράψου δωρεάν στο Emily Club.",
  errors: { ...el.errors, generic: "Κάτι πήγε στραβά. Δοκίμασε ξανά.", bad_phone: "Βάλε ένα πραγματικό κινητό, π.χ. 69XX XXX XXX.", in_circle: "Είσαι ήδη σε Παρέα.", not_member: "Συνδέσου πρώτα.", missing_details: "Συμπλήρωσε το όνομά σου.", off: "Η online πληρωμή δεν είναι ακόμα διαθέσιμη. Μπορείς να την αγοράσεις στο κατάστημα." },
};

export function visitorClubDict(lang: Lang, address?: GreekAddress): ClubDict {
  return lang === "en" ? en : address === "plural" ? el : elSingular;
}

export const clubDicts: Record<Lang, ClubDict> = { el, en };
