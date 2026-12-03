import Link from "next/link";
import type { LegalDoc } from "@/lib/legal";

// Shared layout for the Terms and Privacy pages: plain, readable, printable.
export function LegalPage({ doc, other }: { doc: LegalDoc; other: { href: string; label: string } }) {
  return (
    <div>
      <section className="marble">
        <div className="container-x py-14 text-center sm:py-16">
          <h1 className="title text-3xl sm:text-4xl">{doc.title}</h1>
          <p className="mt-3 text-sm text-muted">{doc.updated}</p>
        </div>
      </section>
      <article className="container-x max-w-3xl py-12 text-[15px] leading-relaxed">
        <p className="text-muted">{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.h} className="mt-10">
            <h2 className="text-lg font-semibold">{s.h}</h2>
            {s.b.map((b, i) => Array.isArray(b)
              ? <ul key={i} className="mt-3 list-disc space-y-2 pl-5 text-muted marker:text-accent">{b.map((li) => <li key={li}>{li}</li>)}</ul>
              : <p key={i} className="mt-3 text-muted">{b}</p>)}
          </section>
        ))}
        <p className="mt-12 text-sm"><Link href={other.href} className="text-accent underline underline-offset-4">{other.label}</Link></p>
      </article>
    </div>
  );
}
