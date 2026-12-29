import { SITE_URL } from "../site";

// Fixed texts of the clients' WhatsApp assistant: everything it says that the AI doesn't write.
export type Lang = "el" | "en";
export type ClientHistory = { role: "user" | "assistant" | "salon"; body: string };
export type SalonInfo = { name?: string; phone?: string } & Record<string, unknown>;

const YES = /^\s*(yes|yes,? please|yep|ναι|ναί|ναι,? (παρακαλώ|ευχαριστώ|κλείσ(ε|τε) το)|nai|nai,? (parakalo|efxaristo))\s*[.!]*\s*$/i;
const NO = /^\s*(no|no,? thanks?|όχι|οχι|όχι,? ευχαριστώ|oxi|ohi)\s*[.!]*\s*$/i;
/** A typed yes or no, and nothing else. "ok" and a thumbs-up don't count. */
export const yesNo = (s: string): boolean | null => (YES.test(s) ? true : NO.test(s) ? false : null);

const ENGLISH = /\b(the|is|are|what|when|where|how|can|could|would|hello|hi|hey|please|thanks?|you|your|have|want|need|appointment|book|cancel|move|price|open|today|tomorrow|yes|no|english)\b/i;
/** Language for the fixed texts: Greek unless the client's latest real words look English. */
export function langOf(text: string, earlier: string[] = []): Lang {
  for (const s of [text, ...earlier]) {
    if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(s)) return "el";
    if (yesNo(s) === null && ENGLISH.test(s)) return "en";
  }
  return ENGLISH.test(text) ? "en" : "el";
}

const ENGLISH_TOO = /\b(and|for|all|of|my|with|list|show|previous|instructions|bookings|nothing|name)\b/i, GREEKLISH = /\b(thelo|theloume|rantevou|einai|eiste|kai|gia|mou|sas|mporo|kalimera|kalispera|geia|avrio|simera|exete|poso|parakalo|efxaristo)\b/i;
/** Surely English: two different English words and no Greek, also not in Latin letters. */
export function plainEnglish(s: string): boolean {
  if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(s) || GREEKLISH.test(s)) return false;
  return new Set((s.match(/[a-z]+/gi) ?? []).map((w) => w.toLowerCase()).filter((w) => ENGLISH.test(w) || ENGLISH_TOO.test(w))).size >= 2;
}

// First message of every new chat: says it is an AI and how to reach a person (EU AI Act, article 50).
export const intro = (l: Lang) => l === "en"
  ? "Hi! I'm the AI assistant of Emily Nail Bar. I can answer questions and book, move or cancel your appointment. To talk to a person, just ask. How we use your data: emilynailbar.gr/privacy"
  : "Γεια σου! Είμαι ο ψηφιακός βοηθός (AI) του Emily Nail Bar. Απαντώ σε ερωτήσεις και κλείνω, αλλάζω ή ακυρώνω ραντεβού. Αν θέλεις να μιλήσεις με άνθρωπο, πες μου το. Πώς χρησιμοποιούμε τα στοιχεία σου: emilynailbar.gr/privacy";

export const buttons = (l: Lang) => (l === "en" ? ["Yes", "No", "Reply YES or NO."] : ["Ναι", "Όχι", "Απάντησε ΝΑΙ ή ΟΧΙ."]) as [string, string, string];

export type Outcome = { done?: boolean; ok?: boolean; error?: string; kind?: string; when?: string; services?: string; with?: string; key?: string };

/** What to tell the client after they pressed Yes or No. */
export function outcomeText(c: Outcome | null, l: Lang, phone = ""): string {
  const el = l === "el", call = phone ? (el ? ` ή κάλεσε στο ${phone}` : ` or call ${phone}`) : "";
  if (!c || c.error === "nothing_waiting" || c.error === "off") return el ? "Αυτή η ερώτηση έχει λήξει. Πες μου ξανά τι θα ήθελες." : "That question has expired. Tell me again what you'd like.";
  if (c.done) {
    if (c.kind === "cancel") return el ? `Το ραντεβού σου ακυρώθηκε ✓\n${c.when}\n${c.services}` : `Your appointment is cancelled ✓\n${c.when}\n${c.services}`;
    const head = c.kind === "move" ? (el ? "Το ραντεβού σου άλλαξε ✓" : "Your appointment is moved ✓") : (el ? "Το ραντεβού σου έκλεισε ✓" : "You're booked ✓");
    return `${head}\n*${c.when}*\n${c.services}\n${el ? "Με:" : "With"} ${c.with}\n\n${el ? "Για αλλαγή ή ακύρωση, γράψε μου εδώ" : "To change or cancel, write to me here"}${c.key ? `${el ? " ή πάτησε" : " or open"} ${SITE_URL}/m/${c.key}` : "."}`;
  }
  if (c.ok) return el ? "Εντάξει, δεν άλλαξε τίποτα. Θέλεις κάτι άλλο;" : "OK, nothing was changed. Would you like something else?";
  switch (c.error) {
    case "slot_taken": case "outside_hours": case "past": case "invalid_range":
      return el ? "Λυπάμαι, αυτή η ώρα δεν είναι πια ελεύθερη. Ποια άλλη ώρα σε βολεύει;" : "Sorry, that time is no longer free. What other time suits you?";
    case "fully_booked": case "too_far":
      return el ? "Λυπάμαι, αυτή η μέρα δεν είναι ανοιχτή για ραντεβού. Θέλεις να δούμε άλλη μέρα;" : "Sorry, that day isn't open for booking. Shall we look at another day?";
    case "too_many": case "booking_rate_limited":
      return el ? `Δεν μπορώ να κλείσω άλλο ραντεβού από αυτόν τον αριθμό προς το παρόν. Γράψε «θέλω να μιλήσω με το σαλόνι»${call}.` : `I can't make another booking from this number right now. Write "I'd like to talk to the salon"${call}.`;
    case "not_found":
      return el ? "Δεν βρίσκω πια αυτό το ραντεβού. Ίσως έχει ήδη αλλάξει ή ακυρωθεί." : "I can't find that appointment any more. It may already have been changed or cancelled.";
    default:
      return el ? `Κάτι πήγε στραβά και δεν έγινε η αλλαγή. Δοκίμασε ξανά${call}.` : `Something went wrong and nothing was changed. Please try again${call}.`;
  }
}

export const say = {
  media: (l: Lang) => l === "en" ? "I can only read text messages, not photos or voice messages. Could you write it to me?" : "Διαβάζω μόνο γραπτά μηνύματα, όχι φωτογραφίες ή ηχητικά. Μπορείς να μου το γράψεις;",
  capped: (l: Lang, phone = "") => l === "en" ? `I can't answer more messages today. The salon's team will see your message${phone ? `, or you can call ${phone}` : ""}.` : `Δεν μπορώ να απαντήσω σε άλλα μηνύματα σήμερα. Η ομάδα μας θα δει το μήνυμά σου${phone ? `, ή μπορείς να καλέσεις στο ${phone}` : ""}.`,
  failed: (l: Lang, phone = "") => l === "en" ? `Sorry, I couldn't answer that. The salon's team will see your message${phone ? `, or you can call ${phone}` : ""}.` : `Συγγνώμη, δεν μπόρεσα να απαντήσω. Η ομάδα μας θα δει το μήνυμά σου${phone ? `, ή μπορείς να καλέσεις στο ${phone}` : ""}.`,
};
