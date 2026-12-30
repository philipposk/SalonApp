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

/** The message the website's "find my appointments" button writes, and its shortest forms. Answered with a link, without the AI. */
const LINK = /^(?:(?:γεια(?: σας)?|καλησπέρα(?: σας)?|καλημέρα(?: σας)?|hi|hello)[\s,!.]+)?(?:(?:θέλω|θα ήθελα) να δω τα ραντεβού μου|τα ραντεβού μου|(?:i['’]d like|i want) to see my (?:appointments|bookings)|my (?:appointments|bookings))[\s.!;?]*$/iu;
export const asksForLink = (s: string) => LINK.test(s.trim().normalize("NFC"));

export type FindLink = { key?: string; error?: string };
/** With its link for the client, and without it for the chat log, which the salon's admins read. */
export function linkText(r: FindLink | null, l: Lang, phone = ""): { text: string; log: string } {
  const el = l === "el", same = (t: string) => ({ text: t, log: t });
  if (r?.key && /^[0-9a-f]{32}$/.test(r.key)) {
    const t = (u: string) => el
      ? `Εδώ θα δεις τα ραντεβού που έχουν κλειστεί με αυτόν τον αριθμό:\n${u}\n\nΟ σύνδεσμος είναι μόνο για σένα, ανοίγει μία φορά και λήγει σε 15 λεπτά. Μην τον προωθήσεις.`
      : `Here are the appointments made with this number:\n${u}\n\nThe link is only for you, opens once and expires in 15 minutes. Please don't forward it.`;
    return { text: t(`${SITE_URL}/book/manage#k=${r.key}`), log: t(el ? "[προσωπικός σύνδεσμος]" : "[private link]") };
  }
  if (r?.error === "none") return same(el
    ? `Δεν βρήκα ραντεβού με αυτόν τον αριθμό. Αν έδωσες άλλο κινητό, γράψε μας από εκείνο. Αν έδωσες email, βρες τα εδώ: ${SITE_URL}/book/manage`
    : `I found no appointments with this number. If you gave another mobile, write to us from that one. If you gave an email, find them here: ${SITE_URL}/book/manage`);
  if (r?.error === "too_many") return same(el
    ? `Σου έχω στείλει ήδη αρκετούς συνδέσμους. Δοκίμασε ξανά αργότερα, ή ρώτα με εδώ για τα ραντεβού σου.`
    : `I've already sent you several links. Please try again later, or ask me here about your appointments.`);
  return same(say.failed(l, phone));
}

export const say = {
  media: (l: Lang) => l === "en" ? "I can't open videos or files, only messages, voice messages and photos. Could you write it to me?" : "Δεν μπορώ να ανοίξω βίντεο ή αρχεία, μόνο μηνύματα, ηχητικά και φωτογραφίες. Μπορείς να μου το γράψεις;",
  // failed or off: no credit, an outage, anything (Filippos: then say, as before, that it doesn't take voice messages)
  unheard: (l: Lang, why: string) => why === "failed" || why === "off"
    ? (l === "en" ? "I can only read written messages, not voice messages. Could you write it to me?" : "Διαβάζω μόνο γραπτά μηνύματα, όχι ηχητικά. Μπορείς να μου το γράψεις;")
    : why === "too_long" ? (l === "en" ? "I can listen to voice messages of up to 2 minutes. Could you send a shorter one, or write it to me?" : "Ακούω ηχητικά μέχρι 2 λεπτά. Μπορείς να στείλεις ένα πιο σύντομο ή να μου το γράψεις;")
    : (l === "en" ? "I couldn't make out your voice message. Could you say it again, or write it to me?" : "Δεν κατάφερα να ακούσω το ηχητικό σου. Μπορείς να μου το ξαναπείς ή να μου το γράψεις;"),
  // A spoken yes or no decides nothing by itself: some models heard "Ναι" as "No".
  pressIt: (l: Lang) => l === "en" ? "To be sure I heard you right, please press Yes or No:" : "Για να είμαι σίγουρος ότι άκουσα σωστά, πάτησε Ναι ή Όχι:",
  capped: (l: Lang, phone = "") => l === "en" ? `I can't answer more messages today. The salon's team will see your message${phone ? `, or you can call ${phone}` : ""}.` : `Δεν μπορώ να απαντήσω σε άλλα μηνύματα σήμερα. Η ομάδα μας θα δει το μήνυμά σου${phone ? `, ή μπορείς να καλέσεις στο ${phone}` : ""}.`,
  // Before a booking question, when they also asked for something that is booked by phone.
  restByPhone: (l: Lang, phone = "") => l === "en" ? `Hair, lashes and brows are booked by phone for now${phone ? `: ${phone}` : ""}. For your nails, see below:` : `Για μαλλιά, βλεφαρίδες και φρύδια τα ραντεβού κλείνονται προς το παρόν τηλεφωνικά${phone ? `, στο ${phone}` : ""}. Για τα νύχια σου, δες παρακάτω:`,
  // The reply still named an amount, time or date from nowhere after a second look.
  unsure: (l: Lang, phone = "") => l === "en" ? `I'm not sure about that and I don't want to tell you something wrong.${phone ? ` You can call ${phone}, or tell me to ask the salon's team.` : " Shall I ask the salon's team?"}` : `Δεν είμαι σίγουρος γι' αυτό και δεν θέλω να σου πω κάτι λάθος.${phone ? ` Κάλεσε στο ${phone} ή πες μου να ρωτήσω την ομάδα μας.` : " Θέλεις να ρωτήσω την ομάδα μας;"}`,
  failed: (l: Lang, phone = "") => l === "en" ? `Sorry, I couldn't answer that. The salon's team will see your message${phone ? `, or you can call ${phone}` : ""}.` : `Συγγνώμη, δεν μπόρεσα να απαντήσω. Η ομάδα μας θα δει το μήνυμά σου${phone ? `, ή μπορείς να καλέσεις στο ${phone}` : ""}.`,
};
