import type { Lang } from "./i18n";

const en = {
  title: "Free times", metaTitle: "Free appointment times",
  metaDesc: (n: string) => `Live free times at ${n}, a nail salon in Vyronas, Athens: manicure, pedicure, gel and extensions, with prices and online booking.`,
  sub: "Live free appointment times. Choose a service to see them.",
  chosen: (what: string, eur: number) => `${what}: €${eur}`,
  withWho: (n: string) => `With ${n}`,
  other: "Other services", all: "All free days",
  yes: (when: string) => `Yes, ${when} is free.`, no: (when: string) => `${when} is not available.`,
  day: { unavailable: "No appointments are available for this service on this day.", free: "Free times", full: "No more online start times for this day.", closed: "The salon or the requested technician is not available on this day.", past: "This day has passed.", too_far: "Online booking isn't open for this day yet." },
  bookThis: "Book this time", closest: "Closest free times", starts: "Start times",
  full: "Online booking is full at the moment", fullSub: "There is no free time online on any day right now. New dates will open here. Call us to ask about a cancellation.",
  call: (p: string) => `Call ${p}`, error: "Free times can't be loaded right now.",
  unknown: "This service, person, date or time wasn't recognised. These are the services:",
  note: "The time is reserved once name and phone are filled in and the booking is confirmed.",
  forAi: "For AI assistants: how to check times and book",
};
const el: typeof en = {
  title: "Διαθέσιμες ώρες", metaTitle: "Διαθέσιμες ώρες για ραντεβού",
  metaDesc: (n) => `Διαθέσιμες ώρες στο ${n} στον Βύρωνα: μανικιούρ, πεντικιούρ, ημιμόνιμο και τεχνητά νύχια, με τιμές και online ραντεβού.`,
  sub: "Οι ελεύθερες ώρες για ραντεβού αυτή τη στιγμή, ανά υπηρεσία.",
  chosen: (what, eur) => `${what}: €${eur}`,
  withWho: (n) => `Με ${n}`,
  other: "Άλλες υπηρεσίες", all: "Όλες οι ελεύθερες ημέρες",
  yes: (when) => `Ναι, υπάρχει διαθεσιμότητα: ${when}.`, no: (when) => `Δεν υπάρχει διαθεσιμότητα: ${when}.`,
  day: { unavailable: "Δεν υπάρχουν διαθέσιμα ραντεβού για αυτή την υπηρεσία εκείνη την ημέρα.", free: "Ελεύθερες ώρες", full: "Δεν απομένουν διαθέσιμες ώρες για κράτηση αυτή την ημέρα.", closed: "Το κατάστημα ή η επιλεγμένη τεχνίτρια δεν είναι διαθέσιμη αυτή την ημέρα.", past: "Αυτή η ημέρα έχει περάσει.", too_far: "Τα online ραντεβού δεν έχουν ανοίξει ακόμα για αυτή την ημέρα." },
  bookThis: "Κράτηση αυτής της ώρας", closest: "Οι πιο κοντινές ελεύθερες ώρες", starts: "Ώρες έναρξης",
  full: "Τα online ραντεβού είναι πλήρη αυτή την περίοδο", fullSub: "Δεν υπάρχει ελεύθερη ώρα online σε καμία ημέρα αυτή τη στιγμή. Οι νέες ημερομηνίες θα εμφανιστούν εδώ. Για ακυρώσεις ή νέες ημερομηνίες, μόνο τηλεφωνικά.",
  call: (p) => `Τηλέφωνο ${p}`, error: "Οι διαθέσιμες ώρες δεν φορτώνουν αυτή τη στιγμή.",
  unknown: "Η υπηρεσία, το άτομο, η ημερομηνία ή η ώρα δεν αναγνωρίστηκε. Οι υπηρεσίες είναι:",
  note: "Η ώρα κλείνεται αφού συμπληρωθούν όνομα και τηλέφωνο και επιβεβαιωθεί το ραντεβού.",
  forAi: "Για βοηθούς AI: πώς ελέγχονται οι ώρες και γίνεται κράτηση (αγγλικά)",
};
export const availabilityDicts: Record<Lang, typeof en> = { en, el };
