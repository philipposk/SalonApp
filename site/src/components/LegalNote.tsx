"use client";
import Link from "next/link";
import { useLang } from "./Lang";

// Small print under forms, with links to Terms and Privacy.
const text = {
  el: {
    book: ["Δωρεάν ακύρωση έως 24 ώρες πριν. Με την κράτηση αποδέχεστε τους", "και τη χρήση των στοιχείων σας όπως περιγράφει η"],
    order: ["Πληρώνετε στο κατάστημα κατά την παραλαβή. Με την κράτηση αποδέχεστε τους", "και τη χρήση των στοιχείων σας όπως περιγράφει η"],
    club: ["Με τη δημιουργία κάρτας αποδέχεστε τους", "Πώς χρησιμοποιούμε τα στοιχεία σας: δείτε την"],
    photo: ["Η φωτογραφία στέλνεται στο Gemini της Google μόνο για να φτιαχτεί η εικόνα και δεν αποθηκεύεται. Δείτε τους", "και την"],
    terms: "Όρους χρήσης", privacy: "Πολιτική απορρήτου",
  },
  en: {
    book: ["Free cancellation up to 24 hours before. By booking you accept our", "and the use of your details as described in our"],
    order: ["You pay at the salon when you collect. By reserving you accept our", "and the use of your details as described in our"],
    club: ["By creating a card you accept our", "How we use your details: see our"],
    photo: ["Your photo is sent to Google's Gemini only to make the preview and is not stored. See our", "and"],
    terms: "Terms of use", privacy: "Privacy policy",
  },
};

export function LegalNote({ kind, className = "text-xs text-muted" }: { kind: "book" | "order" | "club" | "photo"; className?: string }) {
  const t = text[useLang()];
  const [a, b] = t[kind];
  const link = "underline underline-offset-2 hover:text-ink";
  return (
    <p className={className}>
      {a} <Link href="/terms" target="_blank" className={link}>{t.terms}</Link> {b} <Link href="/privacy" target="_blank" className={link}>{t.privacy}</Link>.
    </p>
  );
}
