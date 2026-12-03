/* eslint-disable @next/next/no-img-element */
import { MapLink } from "@/components/MapLink";
import { PolishStrokes } from "@/components/PolishStrokes";
import Link from "next/link";
import { getProducts, getServices, getSettings, getStaff } from "@/lib/data";
import { eur } from "@/lib/money";
import { ProductImage } from "@/components/ProductImage";
import { ThemeCards } from "@/components/ThemeCards";
import { HoursTable } from "@/components/HoursTable";
import type { Service } from "@/lib/types";
import { salonPhotos } from "@/lib/photos";
import { ArrowRightIcon } from "@/components/Icons";
import { WorkRing } from "@/components/immersive/WorkRing";
import { HeroNails } from "@/components/immersive/HeroNails";
import { defaultHomeFx, isSimple } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { dicts, pick, type Dict, type Lang } from "@/lib/i18n";


export default async function Home({ searchParams }: { searchParams?: { effects?: string } }) {
  const [settings, services, staff, products] = await Promise.all([getSettings(), getServices(), getStaff(), getProducts()]);
  const lang = getLang(); const t = dicts[lang]; const h = t.home;
  const simple = isSimple(settings); // Admin > Salon info > Simple mode: no shop or hair try-on on the page
  const popular = services.filter((s) => s.popular).slice(0, 4);
  const categories = Array.from(new Set(services.map((s) => s.category)));
  const photos = salonPhotos();
  const byName = (f: string) => photos.find((p) => p.file.endsWith(f))?.file;
  const work = photos.filter((p) => p.kind === "work");
  const interior = photos.filter((p) => p.kind === "interior");
  const teamPhoto = byName("team.jpg") ?? byName("team-wide.jpg"); // the whole photo, not the wide crop
  // Two floating 3D nails (admin can switch them off), then two nail photos under them.
  const preview = typeof searchParams?.effects === "string" ? searchParams.effects.split(",") : null; // the admin's Preview link
  const heroNails = preview ? preview.includes("hero_nails") : settings.home_fx?.hero_nails ?? defaultHomeFx.hero_nails;
  const heroPhotos = [byName("work-Db0j5U2jC1w.jpg"), byName("work-Dcy_rtbRleK.jpg")].filter(Boolean) as string[];
  // The two pictures the owner chose for the new space: the nail floor and The Loft upstairs (captions come from the door board groups).
  const studio = ["/salon/space-nails.jpg", "/salon/space-loft.jpg"];
  const staffGallery = staff.flatMap((s) => s.gallery.map((src) => ({ src, by: s.name as string | null, slug: s.slug as string | null })));
  const gallery = [...staffGallery, ...work.filter((p) => !heroPhotos.includes(p.file)).map((p) => ({ src: p.file, by: null as string | null, slug: null as string | null }))]; // every photo; the ring shows a window of them at a time

  return (
    <>
      {/* HERO */}
      <section data-hero className="marble relative -mt-16 overflow-hidden pt-16">
        <div className="container-x grid grid-cols-1 items-center gap-12 pb-12 pt-10 md:grid-cols-[1.1fr_1fr] md:pt-16">
          <div>
            <span className="script-accent !text-[2.6rem] sm:!text-[3.4rem]">{h.heroScript}</span>
            <h1 className="sr-only">{settings.name}</h1>
            {/* The one thing most visitors came for: a big Book button, full width on phones */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/book" className="btn-primary w-full justify-center !px-12 !py-5 text-lg shadow-[0_18px_40px_-16px_rgb(var(--accent)/.7)] sm:w-auto sm:text-xl">{h.book}</Link>
              <a href="#services" className="btn-ghost !py-4">{h.prices}</a>
            </div>
            {popular.length > 0 && (
              <div className="mt-10">
                <div className="mb-3 text-xs font-medium text-muted">{h.quick}</div>
                <div className="flex flex-wrap gap-2">
                  {popular.map((s) => (
                    <Link key={s.id} href={`/book?service=${s.id}`} className="rounded-full border border-line bg-surface px-4 py-2 text-sm transition hover:border-accent hover:text-accent">
                      {pick(lang, s.name, s.name_en)} <span className="ml-1.5 font-semibold text-accent">€{s.price}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
          {heroPhotos.length >= 1 ? <HeroPhotos files={heroPhotos} nails={heroNails} /> : <HeroArt />}
        </div>
        {/* The service board by the door, as text: the photo of it was too dark and narrow to read */}
        <div className="container-x pb-16">
          <div className="hero-board rounded-[2rem] border border-gold/30 bg-surface/85 px-6 py-8 sm:px-10 sm:py-10">
            <h2 className="title text-center text-xs text-muted">{h.signTitle}</h2>
            <div className="mt-6 grid gap-8 md:grid-cols-2 md:gap-0 md:divide-x md:divide-gold/30">
              {h.sign.map((g, gi) => (
                <div key={g.script} className={gi === 0 ? "md:pr-10" : "border-t border-gold/30 pt-8 md:border-t-0 md:pl-10 md:pt-0"}>
                  <div className="flex items-baseline gap-3">
                    <span className="font-script text-[2.2rem] leading-none text-gold">{g.script}</span>
                    <span className="title text-xs">{g.caps}</span>
                  </div>
                  <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5">
                    {g.items.map((i) => (
                      <li key={i.name} className="leading-snug">{i.name}{i.note && <span className="block text-xs text-muted">{i.note}</span>}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SERVICES */}
      <section id="services" className="scroll-mt-20 py-20">
        <div className="container-x">
          <div className="marble relative overflow-hidden rounded-[2rem] border border-gold/30 px-6 py-12 shadow-[0_30px_80px_-40px_rgb(var(--accent)/.45)] sm:px-12">
          <div className="text-center">
            <span className="script-accent">{h.pricesScript}</span>
            <h2 className="sr-only">{h.pricesTitle}</h2>
            <div className="rule mx-auto mt-6 w-16" aria-hidden />
          </div>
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
                      <a href={settings.phone ? `tel:${settings.phone.replace(/[^0-9+]/g, "")}` : "#visit"} className="group flex items-start justify-between gap-6 py-4">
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

      {/* STUDIO */}
      {studio.length > 0 && (
        <section id="studio" className="scroll-mt-20 pb-4">
          <div className="container-x">
            <SectionTitle script={h.studioScript} title={h.studioTitle} sub={h.studioSub} />
            <div className="mt-10 grid gap-8 md:grid-cols-2 md:gap-6">
              {studio.map((src, i) => (
                <figure key={src} className={i % 2 ? "md:mt-12" : ""}>
                  <div className="overflow-hidden rounded-[1.75rem] border border-gold/40 p-1.5">
                    <div className="overflow-hidden rounded-[1.4rem]"><img src={src} alt={`${h.studioAlt}: ${h.sign[i]?.script ?? ""} ${h.sign[i]?.caps ?? ""}`} loading="lazy" className="aspect-[16/9] w-full object-cover" /></div>
                  </div>
                  {h.sign[i] && (
                    <figcaption className="mt-4 flex items-baseline gap-3 px-2">
                      <span className="font-script text-[1.9rem] leading-none text-gold">{h.sign[i].script}</span>
                      <span className="title text-xs">{h.sign[i].caps}</span>
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TEAM */}
      <section id="team" className="scroll-mt-20 py-20">
        <div className="container-x">
          <SectionTitle script={h.teamScript} title={h.teamTitle} sub={h.teamSub} quote={h.teamQuote} />
          {teamPhoto && (
            <figure className="mx-auto mt-10 max-w-3xl overflow-hidden rounded-[2rem] border border-gold/30 p-2">
              <img src={teamPhoto} alt={h.teamAlt} className="h-auto w-full rounded-[1.6rem]" />
            </figure>
          )}
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {staff.map((p) => (
              <Link key={p.id} href={`/team/${p.slug}`} className="card group p-6 transition hover:-translate-y-1 hover:border-accent">
                <div className="arch mx-auto aspect-[4/5] w-full overflow-hidden border border-gold/40 bg-soft">
                  {p.photo_url ? <img src={p.photo_url} alt={p.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full place-items-center font-script text-7xl text-accent/70">{p.name.slice(0, 1)}</div>}
                </div>
                <div className="title mt-5 text-xl">{p.name}</div>
                <div className="text-sm text-muted">{p.title}</div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {p.specialties.slice(0, 3).map((t) => <span key={t} className="chip">{t}</span>)}
                </div>
                <div className="mt-6 text-sm font-medium text-accent"><span className="inline-flex items-center gap-1.5">{h.viewProfile} <ArrowRightIcon size={15} /></span></div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* GALLERY */}
      <section id="gallery" className="marble scroll-mt-20 overflow-hidden border-y border-gold/20 py-20">
        <div className="container-x">
          <SectionTitle script={h.galleryScript} title={h.galleryTitle} sub={h.gallerySub} />
          {gallery.length ? (
            <WorkRing items={gallery} alt={h.nailsAlt} by={h.by} lang={lang} />
          ) : (
            <div className="mt-12 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {["#e8a0a8", "#b76e79", "#f6d5c8", "#c9a0dc", "#d9b76a", "#e2654a", "#9c2f45", "#f2e6df", "#2b1f21", "#7c5cc4", "#248058", "#f4c2c2"].map((c, i) => (
                <div key={i} className="aspect-[3/4] rounded-2xl" style={{ background: `linear-gradient(160deg, ${c}, ${c}cc 60%, #fff3 100%)` }} />
              ))}
            </div>
          )}
          {settings.instagram && (
            <div className="mt-8 text-center">
              <a href={settings.instagram} target="_blank" rel="noreferrer" className="btn-ghost">{h.moreIg}</a>
            </div>
          )}
        </div>
      </section>

      {/* SHOP */}
      {!simple && products.length > 0 && (
        <section id="shop" className="scroll-mt-20 pt-20">
          <div className="container-x">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="script-accent">{h.shopScript}</span>
                <h2 className="title mt-3 text-2xl sm:text-4xl">{h.shopTitle}</h2>
                <div className="rule mt-5 w-16" aria-hidden />
                <p className="mt-4 max-w-md text-muted">{h.shopSub}</p>
              </div>
              <Link href="/shop" className="btn-ghost">{h.shopAll} <ArrowRightIcon size={16} /></Link>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {products.slice(0, 4).map((p) => (
                <Link key={p.id} href={`/shop/${p.id}`} className="group">
                  <div className="overflow-hidden rounded-2xl"><ProductImage p={p} className="transition duration-500 group-hover:scale-[1.03]" /></div>
                  <div className="mt-3 text-[11px] font-medium uppercase tracking-[.2em] text-gold">{p.brand}</div>
                  <div className="mt-1 text-sm leading-snug">{pick(lang, p.name, p.name_en)}</div>
                  <div className="mt-1 font-semibold tabular-nums text-accent">{eur(Number(p.price))}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TRY-ON */}
      <section className="pt-20">
        <div className="container-x">
          <div className="card grid items-center gap-8 overflow-hidden p-8 md:grid-cols-[1.3fr_1fr] md:p-12">
            <div>
              <span className="script-accent">{h.tryScript}</span>
              <h2 className="title mt-3 text-2xl sm:text-3xl">{h.tryTitle}</h2>
              <p className="mt-4 max-w-md text-muted">{h.trySub}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/try-on?for=nails" className="btn-primary">{h.tryNails}</Link>
                {!simple && <Link href="/try-on?for=hair" className="btn-ghost">{h.tryHair}</Link>}
              </div>
            </div>
            <PolishStrokes className="mx-auto w-full max-w-sm" />
          </div>
        </div>
      </section>

      {/* THEMES: only when the salon lets visitors browse every theme (Admin > Themes) */}
      {settings.themes?.allow_all && (
      <section className="py-20">
        <div className="container-x">
          <SectionTitle script={h.themeScript} title={h.themeTitle} sub={h.themeSub} />
          <div className="mt-10"><ThemeCards /></div>
        </div>
      </section>
      )}

      {/* VISIT */}
      <section id="visit" className="scroll-mt-20 py-10">
        <div className="container-x">
          <div className="card grid gap-10 overflow-hidden p-8 md:grid-cols-2 md:p-12">
            <div>
              <span className="script-accent">{h.visitScript}</span>
              <h2 className="title mt-3 text-2xl sm:text-3xl">{h.visitTitle}</h2>
              <p className="mt-4 text-muted">{settings.address}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/book" className="btn-primary">{h.bookVisit}</Link>
                <MapLink href={settings.map_url} address={settings.address} name={settings.name} directions className="btn-ghost">{h.directions}</MapLink>
                {settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9+]/g, "")}`} className="btn-ghost">{t.nav.call}</a>}
              </div>
            </div>
            <div>
              <div className="mb-3 font-semibold">{h.hours}</div>
              <HoursTable hours={settings.hours} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function SectionTitle({ script, title, sub, quote }: { script: string; title: string; sub?: string; quote?: string }) {
  return (
    <div className="max-w-2xl">
      <span className="script-accent">{script}</span>
      <h2 className="title mt-3 text-2xl sm:text-4xl">{title}</h2>
      <div className="rule mt-5 w-16" aria-hidden />
      {quote && <p className="mt-5 text-lg italic text-ink">{quote}</p>}
      {sub && <p className="mt-4 text-muted">{sub}</p>}
    </div>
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
          <div className="text-xs text-muted">{s.duration} {t.home.min}</div>
        </div>
      </Link>
    </li>
  );
}

function HeroPhotos({ files, nails }: { files: string[]; nails: boolean }) {
  const [b, c] = files;
  return (
    <div data-hero-photos className="relative mx-auto grid w-full max-w-[480px] grid-cols-2 gap-4">
      {nails && <HeroNails />}
      <div className="arch self-start overflow-hidden border border-gold/50 p-1.5 shadow-xl" aria-hidden><img src={b} alt="" className="arch aspect-[3/4] w-full object-cover" /></div>
      {c && <div className="arch mt-8 self-start overflow-hidden border border-gold/50 p-1.5 shadow-xl" aria-hidden><img src={c} alt="" className="arch aspect-[3/4] w-full object-cover" /></div>}
    </div>
  );
}

function HeroArt() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]" aria-hidden>
      <div className="absolute inset-6 rounded-full bg-soft" />
      <div className="absolute inset-0 rounded-full border border-line" />
      {[
        { l: "18%", t: "14%", r: "-12deg", c: "rgb(var(--accent))", d: "0s" },
        { l: "52%", t: "8%", r: "8deg", c: "#e8a0a8", d: "1.2s" },
        { l: "62%", t: "46%", r: "16deg", c: "rgb(var(--ink))", d: ".6s" },
        { l: "26%", t: "50%", r: "-4deg", c: "#d9b76a", d: "1.8s" },
      ].map((b, i) => (
        <div key={i} className="floaty absolute" style={{ left: b.l, top: b.t, ["--r" as string]: b.r, animationDelay: b.d }}>
          <div className="mx-auto h-10 w-7 rounded-t-md bg-ink/90" />
          <div className="h-28 w-20 rounded-[18px] shadow-xl" style={{ background: `linear-gradient(135deg, ${b.c}, ${b.c} 55%, rgba(255,255,255,.35))` }} />
        </div>
      ))}
    </div>
  );
}
