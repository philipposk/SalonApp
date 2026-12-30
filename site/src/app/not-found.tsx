import Link from "next/link";
import { getLang } from "@/lib/lang";

// The site's own "page not found" screen. It sits inside the normal layout, so it wears the
// salon's theme and keeps the header with its light and dark switch.
export default async function NotFound() {
  const el = (await getLang()) === "el";
  return (
    <section className="marble">
      <div className="container-x grid min-h-[60vh] place-items-center py-24 text-center">
        <div>
          <span className="script-accent">Oops</span>
          <h1 className="title mt-2 text-2xl sm:text-3xl">{el ? "Η σελίδα δεν βρέθηκε" : "Page not found"}</h1>
          <div className="rule mx-auto mt-5 w-16" />
          <p className="mx-auto mt-5 max-w-sm text-muted">{el ? "Ο σύνδεσμος ίσως άλλαξε ή δεν υπάρχει πια." : "The link may have changed or no longer exists."}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn-primary">{el ? "Αρχική σελίδα" : "Home page"}</Link>
            <Link href="/book" className="btn-ghost">{el ? "Κράτηση ραντεβού" : "Book now"}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
