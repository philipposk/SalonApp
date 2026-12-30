import type { Lang } from "./i18n";

// Plain facts about the salon, in the words people type when they look for one.
// Used in page titles, descriptions and the business details search engines read, not shown on the home page.
// Never «νυχάδικο»: the salon finds the word cheap (Dec 30).
// No verb addresses the client, so the text suits both Greek forms (εσείς / εσύ).
export const localText = {
  en: {
    text: (name: string) => `${name} is a nail salon in Vyronas, Athens, for manicure, pedicure, gel, extensions and nail art, with a hair studio upstairs. Appointments can be booked online on this site, day or night, with live free times.`,
    bookTitle: "Book online", bookDesc: (name: string) => `Book a manicure, pedicure or gel nails online at ${name}, a nail salon in Vyronas, Athens. Live free times and prices.`,
    visitTitle: "Contact, address and hours", visitDesc: (name: string, address: string, phone: string) => `${name}, nail salon in Vyronas, Athens. ${address}. Phone ${phone}. Opening hours and directions.`,
    pricesTitle: "Manicure and pedicure prices", pricesDesc: (name: string) => `Prices for manicure, pedicure, gel, extensions and nail art at ${name} in Vyronas, Athens. Book online.`,
  },
  el: {
    text: (name: string) => `Το ${name} είναι χώρος περιποίησης νυχιών στον Βύρωνα, στην Αθήνα, για μανικιούρ, πεντικιούρ, gel, τεχνητά νύχια και nail art, με κομμωτήριο στον πάνω όροφο. Τα ραντεβού κλείνονται online σε αυτή τη σελίδα, όλο το 24ωρο, με τις ελεύθερες ώρες σε πραγματικό χρόνο.`,
    bookTitle: "Online ραντεβού", bookDesc: (name: string) => `Online ραντεβού για μανικιούρ, πεντικιούρ και gel στο ${name}, στον Βύρωνα. Ελεύθερες ώρες σε πραγματικό χρόνο και τιμές.`,
    visitTitle: "Επικοινωνία, διεύθυνση και ωράριο", visitDesc: (name: string, address: string, phone: string) => `${name}, περιποίηση νυχιών στον Βύρωνα. ${address}. Τηλέφωνο ${phone}. Ωράριο και οδηγίες.`,
    pricesTitle: "Τιμές για μανικιούρ και πεντικιούρ", pricesDesc: (name: string) => `Τιμές για μανικιούρ, πεντικιούρ, gel, τεχνητά νύχια και nail art στο ${name}, στον Βύρωνα. Online ραντεβού.`,
  },
} satisfies Record<Lang, unknown>;
