"use client";
import Link from "next/link";
import { useEffect } from "react";
import { track } from "@/lib/track";
import { useLang } from "@/components/Lang";

// Shown when a page crashes. The error is reported to Admin > Traffic so the team can see it.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const el = useLang() === "el";
  useEffect(() => { track("error", `page: ${error.message}${error.digest ? ` (${error.digest})` : ""}`); }, [error]);
  return (
    <section className="marble">
      <div className="container-x grid min-h-[60vh] place-items-center py-24 text-center">
        <div>
          <h1 className="title text-2xl sm:text-3xl">{el ? "Κάτι πήγε στραβά" : "Something went wrong"}</h1>
          <div className="rule mx-auto mt-5 w-16" />
          <p className="mx-auto mt-5 max-w-sm text-muted">{el ? "Δοκιμάστε ξανά. Αν συνεχίσει, καλέστε μας για ραντεβού." : "Please try again. If it keeps happening, call us to book."}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button onClick={reset} className="btn-primary">{el ? "Δοκιμάστε ξανά" : "Try again"}</button>
            <Link href="/" className="btn-ghost">{el ? "Αρχική σελίδα" : "Home page"}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
