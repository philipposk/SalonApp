import Link from "next/link";
import { dicts, pick, type Lang } from "@/lib/i18n";
import { hoursLine, localText } from "@/lib/i18n-local";
import type { SalonSettings, Service } from "@/lib/types";

/** What the salon is, where, when and for how much, in plain text at the end of the home page. */
export function HomeFacts({ settings: s, services, lang }: { settings: SalonSettings; services: Service[]; lang: Lang }) {
  const l = localText[lang]; const t = dicts[lang];
  const popular = services.filter((v) => v.popular);
  const shown = (popular.length ? popular : services).slice(0, 5);
  const link = "inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink";
  return (
    <section className="container-x pb-6 pt-10 text-sm leading-relaxed text-muted" aria-labelledby="salon-home-facts">
      <div className="mx-auto max-w-2xl text-center">
        <h2 id="salon-home-facts" className="font-serif text-xl text-ink">{l.title}</h2>
        <p className="mt-3">{l.text(s.name)}</p>
        <p className="mt-3">{s.address}{s.phone && <> · <a href={`tel:${s.phone.replace(/[^0-9+]/g, "")}`} className="whitespace-nowrap hover:text-ink">{s.phone}</a></>}<br />{hoursLine(s.hours, t.days, t.closed)}</p>
        {shown.length > 0 && <p className="mt-3">{shown.map((v) => `${pick(lang, v.name, v.name_en)} €${v.price}`).join(" · ")}</p>}
        <p className="mt-2 flex flex-wrap justify-center gap-x-5">
          <Link href="/services" className={link}>{l.prices}</Link>
          <Link href="/availability" className={link}>{l.times}</Link>
          <Link href="/visit" className={link}>{l.visit}</Link>
        </p>
      </div>
    </section>
  );
}
