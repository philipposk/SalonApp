/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { Avatar } from "@/components/Avatar";
import { ThemeCards } from "@/components/ThemeCards";
import { HoursTable } from "@/components/HoursTable";
import type { Service } from "@/lib/types";

export const revalidate = 60;

export default async function Home() {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  const popular = services.filter((s) => s.popular).slice(0, 4);
  const categories = Array.from(new Set(services.map((s) => s.category)));
  const gallery = staff.flatMap((s) => s.gallery.map((src) => ({ src, by: s.name, slug: s.slug }))).slice(0, 12);

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="container-x grid items-center gap-12 pb-20 pt-10 md:grid-cols-[1.15fr_1fr] md:pt-16">
          <div>
            <p className="eyebrow">Nail bar · Athens</p>
            <h1 className="mt-4 font-display text-5xl leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              {settings.tagline.replace(/\.$/, "")}<span className="text-accent">.</span>
            </h1>
            <p className="mt-6 max-w-md text-lg text-muted">{settings.about}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/book" className="btn-primary !px-8 !py-4 text-base">Book an appointment</Link>
              <a href="#services" className="btn-ghost !py-4">See prices</a>
            </div>
            {popular.length > 0 && (
              <div className="mt-10">
                <div className="mb-3 text-xs font-medium text-muted">Quick book</div>
                <div className="flex flex-wrap gap-2">
                  {popular.map((s) => (
                    <Link key={s.id} href={`/book?service=${s.id}`} className="rounded-full border border-line bg-surface px-4 py-2 text-sm transition hover:border-accent hover:text-accent">
                      {s.name} <span className="text-muted">· €{s.price}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
          <HeroArt />
        </div>
      </section>

      {/* SERVICES */}
      <section id="services" className="scroll-mt-20 border-y border-line bg-surface/60 py-20">
        <div className="container-x">
          <SectionTitle eyebrow="Menu" title="Services & prices" sub="Pick one or several. Durations are added up automatically when you book." />
          <div className="mt-12 grid gap-x-14 gap-y-12 md:grid-cols-2">
            {categories.map((cat) => (
              <div key={cat}>
                <h3 className="font-display text-2xl">{cat}</h3>
                <ul className="mt-4 divide-y divide-line">
                  {services.filter((s) => s.category === cat).map((s) => <ServiceRow key={s.id} s={s} />)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TEAM */}
      <section id="team" className="scroll-mt-20 py-20">
        <div className="container-x">
          <SectionTitle eyebrow="The team" title="Meet the hands behind the nails" sub="Choose your favourite when you book, or let us match you with whoever is free first." />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {staff.map((p) => (
              <Link key={p.id} href={`/team/${p.slug}`} className="card group p-6 transition hover:-translate-y-1 hover:border-accent">
                <Avatar name={p.name} src={p.photo_url} size={88} />
                <div className="mt-5 font-display text-2xl">{p.name}</div>
                <div className="text-sm text-muted">{p.title}</div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {p.specialties.slice(0, 3).map((t) => <span key={t} className="chip">{t}</span>)}
                </div>
                <div className="mt-6 text-sm font-medium text-accent">View profile & book →</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* GALLERY */}
      <section id="gallery" className="scroll-mt-20 border-y border-line bg-surface/60 py-20">
        <div className="container-x">
          <SectionTitle eyebrow="Gallery" title="Fresh from the studio" sub="Recent work from our team. Follow us for new sets every week." />
          {gallery.length ? (
            <div className="mt-12 columns-2 gap-3 sm:columns-3 lg:columns-4">
              {gallery.map((g, i) => (
                <Link key={i} href={`/team/${g.slug}`} className="group relative mb-3 block overflow-hidden rounded-2xl">
                  <img src={g.src} alt={`Nails by ${g.by}`} className="w-full transition duration-500 group-hover:scale-105" loading="lazy" />
                  <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2.5 py-1 text-xs text-white backdrop-blur">by {g.by}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-12 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {["#e8a0a8", "#b76e79", "#f6d5c8", "#c9a0dc", "#d9b76a", "#e2654a", "#9c2f45", "#f2e6df", "#2b1f21", "#7c5cc4", "#248058", "#f4c2c2"].map((c, i) => (
                <div key={i} className="aspect-[3/4] rounded-2xl" style={{ background: `linear-gradient(160deg, ${c}, ${c}cc 60%, #fff3 100%)` }} />
              ))}
            </div>
          )}
          {settings.instagram && (
            <div className="mt-8 text-center">
              <a href={settings.instagram} target="_blank" rel="noreferrer" className="btn-ghost">See more on Instagram</a>
            </div>
          )}
        </div>
      </section>

      {/* TRY-ON */}
      <section className="pt-20">
        <div className="container-x">
          <div className="card grid items-center gap-8 overflow-hidden p-8 md:grid-cols-[1.3fr_1fr] md:p-12">
            <div>
              <p className="eyebrow">New · Virtual try-on</p>
              <h2 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">See it on you first</h2>
              <p className="mt-4 max-w-md text-muted">Snap a photo of your hand to try twelve nail designs, or a selfie to preview a new cut or colour, before you book.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/try-on?for=nails" className="btn-primary">Try nail designs</Link>
                <Link href="/try-on?for=hair" className="btn-ghost">Try hairstyles</Link>
              </div>
            </div>
            <div className="flex justify-center gap-3" aria-hidden>
              {["#b3121f", "#f0c4c6", "#5a0f1e", "#b9a3e3", "#d8b35f"].map((c, i) => (
                <div key={c} className="h-28 w-12 rounded-t-[24px] rounded-b-[14px] shadow-lg sm:h-36 sm:w-14" style={{ background: `linear-gradient(100deg, ${c} 55%, rgba(255,255,255,.45) 62%, ${c} 70%)`, transform: `translateY(${[18, 4, 0, 6, 22][i]}px)` }} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* THEMES */}
      <section className="py-20">
        <div className="container-x">
          <SectionTitle eyebrow="Make it yours" title="Choose your colours" sub="Tap a palette to restyle the whole site. We'll remember your pick on this device." />
          <div className="mt-10"><ThemeCards /></div>
        </div>
      </section>

      {/* VISIT */}
      <section id="visit" className="scroll-mt-20 py-10">
        <div className="container-x">
          <div className="card grid gap-10 overflow-hidden p-8 md:grid-cols-2 md:p-12">
            <div>
              <p className="eyebrow">Visit us</p>
              <h2 className="mt-3 font-display text-4xl">Come say hi</h2>
              <p className="mt-4 text-muted">{settings.address}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/book" className="btn-primary">Book a visit</Link>
                <a href={settings.map_url} target="_blank" rel="noreferrer" className="btn-ghost">Directions</a>
                {settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9+]/g, "")}`} className="btn-ghost">Call</a>}
              </div>
            </div>
            <div>
              <div className="mb-3 font-semibold">Opening hours</div>
              <HoursTable hours={settings.hours} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">{title}</h2>
      {sub && <p className="mt-4 text-muted">{sub}</p>}
    </div>
  );
}

function ServiceRow({ s }: { s: Service }) {
  return (
    <li>
      <Link href={`/book?service=${s.id}`} className="group flex items-start justify-between gap-6 py-4">
        <div>
          <div className="font-medium group-hover:text-accent">
            {s.name} {s.popular && <span className="ml-1 rounded-full bg-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">Popular</span>}
          </div>
          <div className="mt-1 text-sm text-muted">{s.description}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-lg">€{s.price}</div>
          <div className="text-xs text-muted">{s.duration} min</div>
        </div>
      </Link>
    </li>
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
