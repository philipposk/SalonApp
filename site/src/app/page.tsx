import Link from "next/link";
import { getSettings, getStaff } from "@/lib/data";
import { homeGalleryDefaults } from "@/lib/photos";
import { homeGalleryItems, homeGalleryLayout, readHomeGalleryRow } from "@/lib/homeGallery";
import { WorkGallery } from "@/components/immersive/WorkGallery";
import { ArrowRightIcon } from "@/components/Icons";
import { HeroNails } from "@/components/immersive/HeroNails";
import { LegacyHomeLinks } from "@/components/LegacyHomeLinks";
import { fxFromQuery } from "@/lib/homeFx";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";

export default async function Home({ searchParams }: { searchParams?: { effects?: string } }) {
  const [settings, staff] = await Promise.all([getSettings(), getStaff()]);
  const lang = getLang();
  const { home } = visitorDict(lang, settings.greek_address);
  const hair = readHomeGalleryRow(settings, "hair");
  const nails = readHomeGalleryRow(settings, "nails");
  const base = homeGalleryDefaults(staff);
  const hairWork = homeGalleryItems(base.hair, hair);
  const work = homeGalleryItems(base.nails, nails);
  const hairTitle = lang === "el" ? "Δουλειές του κομμωτηρίου" : "Hair portfolio";
  const preview = fxFromQuery(typeof searchParams?.effects === "string" ? searchParams.effects : null);
  const showPreviewNails = preview?.hero_nails === true;
  return (
    <div className="salon-home-marble">
    <section data-hero className="salon-landing" aria-labelledby="salon-home-title">
      <LegacyHomeLinks />
      <div className="salon-landing__center">
        <h1 id="salon-home-title" className="sr-only">{settings.name}</h1>
        <Link href="/book" className="btn-primary salon-landing__book">
          {home.book}<ArrowRightIcon size={18} />
        </Link>
        {showPreviewNails && <div className="absolute inset-x-0 bottom-6 mx-auto max-w-36"><HeroNails /></div>}
      </div>
    </section>
    {hair.visible && hairWork.length > 0 && (
      <section id="hair-gallery" className="salon-home-gallery scroll-mt-20" aria-labelledby="salon-home-hair">
        <div className="container-x">
          <h2 id="salon-home-hair" className="sr-only">{hairTitle}</h2>
          <div className={hairWork.length === 1 ? "mx-auto max-w-[13rem] sm:max-w-[15rem] [&_li]:!w-full" : undefined}>
            <WorkGallery layout={hairWork.length === 1 ? "filmstrip" : homeGalleryLayout("hair", hair.layout)} items={hairWork} lang={lang}
              alt={hairTitle} by={home.by} />
          </div>
        </div>
      </section>
    )}
    {nails.visible && work.length > 0 && (
      <section id="gallery" className="salon-home-gallery scroll-mt-20" aria-labelledby="salon-home-work">
        <div className="container-x">
          <h2 id="salon-home-work" className="sr-only">{home.galleryTitle}</h2>
          <WorkGallery layout={homeGalleryLayout("nails", nails.layout, settings.gallery_layouts?.home)} items={work} alt={home.nailsAlt} by={home.by} lang={lang} defaultHref="/about#gallery" />
        </div>
      </section>
    )}
    </div>
  );
}
