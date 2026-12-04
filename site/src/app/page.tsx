import Link from "next/link";
import { getSettings, getStaff } from "@/lib/data";
import { homeGalleryDefaults } from "@/lib/photos";
import { homeGalleryItems, homeGalleryLayout, readHomeGalleryRow } from "@/lib/homeGallery";
import { getGalleryMedia } from "@/lib/galleryMedia";
import { WorkGallery } from "@/components/immersive/WorkGallery";
import { ArrowRightIcon } from "@/components/Icons";
import { HeroNails } from "@/components/immersive/HeroNails";
import { LegacyHomeLinks } from "@/components/LegacyHomeLinks";
import { fxFromQuery } from "@/lib/homeFx";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";

export default async function Home({ searchParams }: { searchParams?: { effects?: string } }) {
  const [settings, staff] = await Promise.all([getSettings(), getStaff()]);
  const media = await getGalleryMedia(settings, staff);
  const lang = getLang();
  const { home } = visitorDict(lang, settings.greek_address);
  const hair = readHomeGalleryRow(settings, "hair");
  const nails = readHomeGalleryRow(settings, "nails");
  const base = homeGalleryDefaults(staff);
  const hairWork = [...(media?.home.filter((item) => item.serviceGroup === "hair") ?? []), ...homeGalleryItems(base.hair, hair)];
  const work = [...(media?.home.filter((item) => item.serviceGroup === "nails") ?? []), ...homeGalleryItems(base.nails, nails)];
  const hairTitle = lang === "el" ? "Δουλειές του κομμωτηρίου" : "Hair portfolio";
  const nailsLayout = homeGalleryLayout(nails.layout, settings.gallery_layouts?.home);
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
          <WorkGallery layout={homeGalleryLayout(hair.layout, nailsLayout)} items={hairWork} lang={lang} physicalWheel inlineVideos frontVideoSlots={3}
            alt={hairTitle} by={home.by} />
        </div>
      </section>
    )}
    {nails.visible && work.length > 0 && (
      <section id="gallery" className="salon-home-gallery scroll-mt-20" aria-labelledby="salon-home-work">
        <div className="container-x">
          <h2 id="salon-home-work" className="sr-only">{home.galleryTitle}</h2>
          <WorkGallery layout={nailsLayout} items={work} alt={home.nailsAlt} by={home.by} lang={lang} inlineVideos defaultHref="/about#gallery" />
        </div>
      </section>
    )}
    </div>
  );
}
