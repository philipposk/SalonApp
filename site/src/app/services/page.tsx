import Link from "next/link";
import { getServices, getSettings } from "@/lib/data";
import { localText } from "@/lib/i18n-local";
import { visitorDict, pick, type Dict, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { SITE_URL } from "@/lib/site";
import type { Service } from "@/lib/types";

export async function generateMetadata() {
  const [lang, s] = await Promise.all([getLang(), getSettings()]); const l = localText[lang];
  return { title: l.pricesTitle, description: l.pricesDesc(s.name) };
}

export default async function ServicesPage() {
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  const lang = (await getLang()); const t = visitorDict(lang, settings.greek_address); const h = t.home;
  const popular = services.filter((s) => s.popular).slice(0, 4);
  const categories = Array.from(new Set(services.map((s) => s.category)));
  // Service names and prices for search engines and AI assistants.
  const catalogLd = {
    "@context": "https://schema.org", "@type": "OfferCatalog", name: h.pricesTitle, url: `${SITE_URL}/services`, provider: { "@id": `${SITE_URL}/#salon` },
    itemListElement: services.map((s) => ({
      "@type": "Offer", price: s.price, priceCurrency: "EUR", url: `${SITE_URL}/book?service=${s.id}`,
      itemOffered: { "@type": "Service", name: s.name, alternateName: s.name_en || undefined, description: pick(lang, s.description, s.description_en), provider: { "@id": `${SITE_URL}/#salon` } },
    })),
  };
  return (
    <section id="services" className="scroll-mt-20 py-20">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogLd).replace(/</g, "\\u003c") }} />
        <div className="container-x">
          <div className="marble relative overflow-hidden rounded-[2rem] border border-gold/30 px-6 py-12 shadow-[0_30px_80px_-40px_rgb(var(--accent)/.45)] sm:px-12">
          <div className="text-center">
            <h1 className="font-serif text-4xl sm:text-6xl">{h.pricesTitle}</h1>
            <div className="rule mx-auto mt-6 w-16" aria-hidden />
          </div>
          {popular.length > 0 && (
            <div className="mt-8 text-center">
              <p className="mb-3 text-xs font-medium text-muted">{h.quick}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {popular.map((s) => <Link key={s.id} href={`/book?service=${s.id}`} className="rounded-full border border-line bg-surface px-4 py-2 text-sm transition hover:border-accent hover:text-accent">{pick(lang, s.name, s.name_en)} <span className="ml-1.5 font-semibold text-accent">€{s.price}</span></Link>)}
              </div>
            </div>
          )}
          <div className="mt-12 grid gap-x-14 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <div key={cat}>
                <h3 className="title border-b border-gold/40 pb-3 text-center text-lg">{t.cat[cat] ?? cat}</h3>
                <ul className="mt-4 divide-y divide-line">
                  {services.filter((s) => s.category === cat).map((s) => <ServiceRow key={s.id} s={s} lang={lang} t={t} />)}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-12 grid gap-x-14 gap-y-12 border-t border-gold/30 pt-12 md:grid-cols-2">
            {h.extraCats.map((c) => (
              <div key={c.title}>
                <h3 className="title border-b border-gold/40 pb-3 text-center text-lg">{c.title}</h3>
                <ul className="mt-4 divide-y divide-line">
                  {c.items.map((i) => (
                    <li key={i.name}>
                      <a href={settings.phone ? `tel:${settings.phone.replace(/[^0-9+]/g, "")}` : "/visit"} className="group flex items-start justify-between gap-6 py-4">
                        <div><div className="font-medium group-hover:text-accent">{i.name}</div><div className="mt-1 text-sm text-muted">{i.desc}</div></div>
                        <div className="shrink-0 text-right text-sm font-medium text-accent">{h.askPrice}</div>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-xs text-muted">{h.pricesSub}</p>
          <p className="mt-2 text-center text-sm text-muted">{h.extraNote}{" "}
            {settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9+]/g, "")}`} className="font-medium text-accent underline underline-offset-4">{settings.phone}</a>}
          </p>
          </div>
        </div>
      </section>
  );
}

function ServiceRow({ s, lang, t }: { s: Service; lang: Lang; t: Dict }) {
  return (
    <li>
      <Link href={`/book?service=${s.id}`} className="group flex items-start justify-between gap-6 py-4">
        <div>
          <div className="font-medium group-hover:text-accent">
            {pick(lang, s.name, s.name_en)} {s.popular && <span className="ml-1 rounded-full bg-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">{t.home.popular}</span>}
          </div>
          <div className="mt-1 text-sm text-muted">{pick(lang, s.description, s.description_en)}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-lg font-semibold tabular-nums text-accent">{["french-ombre", "nail-art"].includes(s.id) ? "+" : ""}€{s.price}</div>
        </div>
      </Link>
    </li>
  );
}
