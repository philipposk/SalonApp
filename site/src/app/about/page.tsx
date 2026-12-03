/* eslint-disable @next/next/no-img-element */
import { StaffProfilePreview } from "@/components/StaffProfilePreview";
import { Avatar } from "@/components/Avatar";
import { staffTitle } from "@/lib/staff-title";
import { getSettings, getStaff } from "@/lib/data";
import { visitorDict } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { salonInspirationByStaff, salonWorkPhotos } from "@/lib/photos";
import { WorkGallery } from "@/components/immersive/WorkGallery";

export async function generateMetadata() {
  const lang = getLang();
  const { nav, home } = visitorDict(lang, (await getSettings()).greek_address);
  return { title: nav.about, description: home.aboutText };
}

export default async function AboutPage() {
  const lang = getLang();
  const [settings, staff] = await Promise.all([getSettings(), getStaff()]);
  const { home: h, nav } = visitorDict(lang, settings.greek_address);
  const work = salonWorkPhotos(staff);
  const inspiration = salonInspirationByStaff(staff);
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
            <figure className="grid grid-cols-2 gap-3">
              {["space-nails.jpg", "space-loft.jpg"].map((photo) => (
                <img key={photo} src={`/salon/${photo}`} alt={h.studioAlt} width={1672} height={941} className="h-auto w-full rounded-xl object-cover" />
              ))}
              <figcaption className="col-span-2 text-right text-xs text-muted">{lang === "el" ? "Απεικονίσεις AI" : "AI visualizations"}</figcaption>
            </figure>
          </div>
        </div>
      </section>
      <section id="team" className="container-x scroll-mt-24 py-16" aria-labelledby="salon-about-team">
        <h2 id="salon-about-team" className="font-serif text-3xl sm:text-5xl">{h.teamTitle}</h2>
        <p className="mt-3 max-w-prose text-muted">{h.teamSub}</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {staff.map(({ id, name, title, slug, photo_url, bio, specialties, gallery }) => (
            <li key={id}>
              <StaffProfilePreview person={{ name, title, slug, photo_url, bio, specialties, gallery }} inspiration={inspiration[id]}
                className="flex min-h-20 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-4 transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Avatar name={name} src={photo_url} size={48} className="shrink-0" illustrated seed={slug} decorative />
                <span><span className="block font-medium">{name}</span><span className="block text-sm text-muted">{staffTitle(title, lang)}</span></span>
              </StaffProfilePreview>
            </li>
          ))}
        </ul>
      </section>
      {work.length > 0 && (
        <section id="gallery" aria-labelledby="salon-about-work" className="scroll-mt-24 overflow-hidden border-y border-line bg-surface py-16">
          <div className="container-x">
            <h2 id="salon-about-work" className="sr-only">{h.galleryTitle}</h2>
            <p className="text-center font-serif text-2xl text-ink sm:text-3xl">{lang === "el" ? "Η λεπτομέρεια κάνει τη διαφορά." : "It’s all in the details."}</p>
            <WorkGallery layout={settings.gallery_layouts?.about} items={work} alt={h.nailsAlt} by={h.by} lang={lang} openUncreditedPhoto />
          </div>
        </section>
      )}
    </>
  );
}
