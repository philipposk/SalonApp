// The name check, next to the number check: a person named in a reply must be in something the turn saw
// (the team in the salon's information, a booking, the chat). Greek and Latin spellings count as the same
// name, and so do the cases of a Greek one (η Νίκη, της Νίκης, with Niki).
// It only sends the reply back once. A booking can't get a wrong person anyway: the database takes only its own.
const GREEK: Record<string, string> = { α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o" };
const plain = (s: string) => Array.from(s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")).map((c) => GREEK[c] ?? c).join("")
  .replace(/ph/g, "f").replace(/nt/g, "d").replace(/mp/g, "b").replace(/oy/g, "u").replace(/ou/g, "u").replace(/[eo]i/g, "i").replace(/y/g, "i").replace(/(.)\1+/g, "$1");
export const stem = (s: string) => plain(s).replace(/(?<=..)(?:[aeiou]+s?|s)$/, "");

// Capitalised words that are not people.
const NOT_PEOPLE = "Κυριακή Δευτέρα Τρίτη Τετάρτη Πέμπτη Παρασκευή Σάββατο Ιανουάριο Φεβρουάριο Μάρτιο Απρίλιο Μάιο Ιούνιο Ιούλιο Αύγουστο Σεπτέμβριο Οκτώβριο Νοέμβριο Δεκέμβριο Πρωτοχρονιά Πρωτομαγιά Θεοφάνεια Φώτα Χριστούγεννα Πάσχα Καθαρά Μεγάλη Παναγία Αθήνα Βύρωνα Ελλάδα Instagram Google WhatsApp Yes No Ναι Όχι January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday Easter Christmas New Our The Greek Athens".split(" ").map(stem);
const NAMED = /(?<!\p{L})(?:με|η|την?|της|στην?|with|by)\s+(?:την?\s+)?(\p{Lu}\p{Ll}{2,})/gu;

export function unknownNames(reply: string, seen: string[]): string[] {
  const known = new Set(NOT_PEOPLE);
  for (const t of seen) for (const w of t.match(/\p{L}{3,}/gu) ?? []) known.add(stem(w));
  return Array.from(new Set(Array.from(reply.matchAll(NAMED), (m) => m[1]).filter((n) => !known.has(stem(n)))));
}
