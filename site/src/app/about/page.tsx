/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { getSettings, getStaff } from "@/lib/data";
import { visitorDict } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { salonPhotos } from "@/lib/photos";

export async function generateMetadata() {
  const lang = getLang();
  const { nav, home } = visitorDict(lang, (await getSettings()).greek_address);
  return { title: nav.about, description: home.aboutText };
}

export default async function AboutPage() {
  const lang = getLang();
  const [settings, staff] = await Promise.all([getSettings(), getStaff()]);
  const { home: h, nav } = visitorDict(lang, settings.greek_address);
  const photos = salonPhotos();
  const work = [
    ...staff.flatMap((person) => person.gallery.slice(0, 1).map((src) => ({ src, alt: `${h.nailsAlt}: ${person.name}` }))),
    ...photos.filter((photo) => photo.kind === "work").map((photo) => ({ src: photo.file, alt: h.nailsAlt })),
  ].filter((item, index, list) => list.findIndex((other) => other.src === item.src) === index).slice(0, 6);
  return (
    <>
      <section className="salon-about" aria-labelledby="salon-about-title">
        <div className="container-x">
          <div className="grid items-center gap-8 md:grid-cols-2 md:gap-16">
            <div>
              <h1 id="salon-about-title" className="mt-4 text-balance font-serif text-4xl leading-[1.05] sm:text-6xl">{h.aboutTitle}</h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">{h.aboutText}</p>
              <div className="mt-7 flex flex-wrap items-center gap-5">
                <a className="salon-text-link" href="#team">{nav.team}</a>
                <a className="salon-text-link" href="#gallery">{nav.gallery}</a>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {["interior-08.jpg", "interior-13.jpg"].map((photo) => (
                <img key={photo} src={`/salon/${photo}`} alt={h.studioAlt} width={1200} height={1600} className="aspect-[3/4] h-auto w-full rounded-xl object-cover" />
              ))}
            </div>
          </div>
        </div>
      </section>
      <section id="team" className="container-x scroll-mt-24 py-16" aria-labelledby="salon-about-team">
        <h2 id="salon-about-team" className="font-serif text-3xl sm:text-5xl">{h.teamTitle}</h2>
        <p className="mt-3 max-w-prose text-muted">{h.teamSub}</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {staff.map((person) => (
            <li key={person.id}>
              <Link href={`/team/${person.slug}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-4 transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-soft font-serif text-xl text-accent">
                  {person.photo_url ? <img src={person.photo_url} alt="" width={48} height={48} loading="lazy" className="h-full w-full object-cover" /> : person.name.slice(0,1)}
                </span>
                <span><span className="block font-medium">{person.name}</span><span className="block text-sm text-muted">{person.title}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {work.length > 0 && (
        <section id="gallery" aria-labelledby="salon-about-work" className="scroll-mt-24 border-y border-line bg-surface py-16">
          <div className="container-x">
            <h2 id="salon-about-work" className="font-serif text-3xl sm:text-5xl">{h.galleryTitle}</h2>
            <p className="mt-3 max-w-prose text-muted">{h.gallerySub}</p>
            <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
              {work.map(({ src, alt }) => <img key={src} src={src} alt={alt} loading="lazy" width={540} height={640} className="aspect-[5/6] w-full rounded-xl object-cover" />)}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
