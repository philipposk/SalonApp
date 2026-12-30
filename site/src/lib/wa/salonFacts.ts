import { dicts } from "../i18n";

// What the assistants must know about the salon that is not in the database: the services booked by phone and
// the house rules. The services come from the same texts the website shows (lib/i18n.ts), so the two can't
// drift apart. The rules repeat the terms page (lib/legal.ts, termsDoc): change them together.
const el = dicts.el.home, en = dicts.en.home;

/** Everything the site and the board at the door offer that can't be booked online, in both languages. */
export const PHONE_ONLY = [
  { group: "The Loft, the salon's hair studio (κομμωτήριο), upstairs", items: [
    ...el.extraCats[0].items.map((x, i) => `${x.name} / ${en.extraCats[0].items[i].name}`),
    ...el.sign[1].items.map((x, i) => `${x.name}${x.note ? ` (${x.note})` : ""} / ${en.sign[1].items[i].name}`),
  ] },
  { group: "Lashes and brows (βλεφαρίδες και φρύδια)", items: el.extraCats[1].items.map((x, i) => `${x.name}: ${x.desc} / ${en.extraCats[1].items[i].desc}`).concat("Brow lift") },
];

export const phoneOnlyText = `ALSO DONE AT THE SALON, BOOKED ONLY BY PHONE FOR NOW (no prices known, not bookable here or on the website)
${PHONE_ONLY.map((g) => `- ${g.group}: ${g.items.join("; ")}`).join("\n")}`;

export const clientFacts = `${phoneOnlyText}

HOUSE RULES (from the website's terms)
- Nails are done on the ground floor; the hair studio, The Loft, is upstairs, same address.
- Changing or cancelling is free up to 24 hours before. No fee for later is written anywhere, so name none. In Greek: "Μπορείς να αλλάξεις ή να ακυρώσεις δωρεάν έως 24 ώρες πριν."
- More than 15 minutes late: the service may have to be shortened or moved to a new time. In Greek: "Αν αργήσεις πάνω από 15 λεπτά, ίσως χρειαστεί να συντομεύσουμε την υπηρεσία ή να βρούμε νέα ώρα."
- They pay at the salon, not online. Which ways of paying it takes is not known here.
- Prices are indicative: the final one can differ with the work needed (removal, repair, designs), and the client is told before it starts.
- With an email the client gets a confirmation and reminders one day and 2 hours before. Without one, promise no reminder. The email is given when booking; the assistant can't add it to a booking already made.
- For under 15s a parent or guardian books.
- Nail designs and colours can be tried on a phone camera at https://emilynailbar.gr/try-on; finished work is on Instagram.`;
