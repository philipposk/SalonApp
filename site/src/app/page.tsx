import Link from "next/link";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { homeGalleryDefaults } from "@/lib/photos";
import { homeGalleryItems, homeGalleryLayout, readHomeGalleryRow } from "@/lib/homeGallery";
import { getGalleryMedia, homeReelOrder } from "@/lib/galleryMedia";
import { readHomePresentation } from "@/lib/homePresentation";
import { WorkGallery } from "@/components/immersive/WorkGallery";
import { HeroNails } from "@/components/immersive/HeroNails";
import { HomeFacts } from "@/components/HomeFacts";
import { LegacyHomeLinks } from "@/components/LegacyHomeLinks";
import { fxFromQuery } from "@/lib/homeFx";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";
import { WhatsAppIcon } from "@/components/Icons";
import { waHref, waLabel } from "@/lib/waLink";
import { SITE_URL } from "@/lib/site";
export const metadata = { alternates: { canonical: SITE_URL } };

export default async function Home(props: { searchParams?: Promise<{ effects?: string }> }) {
  const searchParams = await props.searchParams;
  const [settings, staff, services] = await Promise.all([getSettings(), getStaff(), getServices()]);
  const media = await getGalleryMedia(settings, staff);
  const lang = (await getLang());
  const { home } = visitorDict(lang, settings.greek_address);
  const hair = readHomeGalleryRow(settings, "hair");
  const nails = readHomeGalleryRow(settings, "nails");
  const base = homeGalleryDefaults(staff);
  const reels = homeReelOrder(media?.home ?? []);
  const hairWork = [...reels.hair, ...homeGalleryItems(base.hair, hair)];
  const work = [...reels.nails, ...homeGalleryItems(base.nails, nails)];
  const hairTitle = lang === "el" ? "Δουλειές του κομμωτηρίου" : "Hair portfolio";
  const nailsLayout = homeGalleryLayout(nails.layout, settings.gallery_layouts?.home);
  const preview = fxFromQuery(typeof searchParams?.effects === "string" ? searchParams.effects : null);
  const showPreviewNails = preview?.hero_nails === true;
  const presentation = readHomePresentation(settings);
  const showHair = hair.visible && hairWork.length > 0;
  const showNails = nails.visible && work.length > 0;
  const galleryCount = Number(showHair) + Number(showNails);
  const galleries = {
    hair: showHair ? (
      <section id="hair-gallery" className="salon-home-gallery scroll-mt-20" data-home-size={presentation.hairSize} aria-labelledby="salon-home-hair">
        <div className="container-x">
          <h2 id="salon-home-hair" className="sr-only">{hairTitle}</h2>
          <WorkGallery layout={homeGalleryLayout(hair.layout, nailsLayout)} items={hairWork} lang={lang} physicalWheel inlineVideos frontVideoSlots={3} rotationSpeed={presentation.hairRotation}
            alt={hairTitle} by={home.by} />
        </div>
      </section>
    ) : null,
    nails: showNails ? (
      <section id="gallery" className="salon-home-gallery scroll-mt-20" data-home-size={presentation.nailsSize} aria-labelledby="salon-home-work">
        <div className="container-x">
          <h2 id="salon-home-work" className="sr-only">{home.galleryTitle}</h2>
          <WorkGallery layout={nailsLayout} items={work} alt={home.nailsAlt} by={home.by} lang={lang} inlineVideos rotationSpeed={presentation.nailsRotation} defaultHref="/about#gallery" />
        </div>
      </section>
    ) : null,
  };
  const top = galleries[presentation.top];
  const bottom = galleries[presentation.top === "hair" ? "nails" : "hair"];
  const between = presentation.layout === "sandwich";
  const wa = waHref(settings, lang);
  return (
    <div className="salon-home-marble" data-home-layout={galleryCount ? presentation.layout : "empty"} data-home-galleries={galleryCount}>
      <LegacyHomeLinks />
      <h1 id="salon-home-title" className="sr-only">{settings.name}</h1>
      {between && top}
      <section data-hero className="salon-landing" aria-labelledby="salon-home-title">
        <div className="salon-landing__center">
          <Link href="/book" className="btn-primary salon-landing__book">{home.book}</Link>
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-ink underline-offset-4 hover:underline"><WhatsAppIcon size={18} />{waLabel(lang)}</a>}
          {showPreviewNails && <div className="absolute inset-x-0 bottom-6 mx-auto max-w-36"><HeroNails /></div>}
        </div>
      </section>
      {!between && top}
      {bottom}
      <HomeFacts settings={settings} services={services} lang={lang} />
    </div>
  );
}
