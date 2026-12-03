/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServices, getSettings, getStaff, getStaffBySlug } from "@/lib/data";
import { Avatar } from "@/components/Avatar";
import { HoursTable } from "@/components/HoursTable";
import { SampleWorkDisclosure, WorkGallery } from "@/components/immersive/WorkGallery";
import { ArrowLeftIcon } from "@/components/Icons";
import { getLang } from "@/lib/lang";
import { salonInspirationByStaff } from "@/lib/photos";
import { getPublicStaffSocials } from "@/lib/staffSocials";
import { isStaffAvatarPreset } from "@/lib/staff-avatar-presets";
import { staffTitle } from "@/lib/staff-title";
import { dicts, pick } from "@/lib/i18n";


export async function generateMetadata({ params }: { params: { slug: string } }) {
  const p = await getStaffBySlug(params.slug);
  return { title: p ? `${p.name}, ${staffTitle(p.title, getLang())}` : "Team" };
}

export default async function Profile({ params }: { params: { slug: string } }) {
  const [p, services, visibleTeam, settings] = await Promise.all([getStaffBySlug(params.slug), getServices(), getStaff(), getSettings()]);
  if (!p) notFound();
  const lang = getLang(); const t = dicts[lang]; const tm = t.team;
  const socials = getPublicStaffSocials(p, settings);
  const bookable = visibleTeam.some((staff) => staff.id === p.id);
  const ownWork = p.gallery.length > 0;
  const inspiration = bookable && !ownWork ? salonInspirationByStaff(visibleTeam)[p.id] ?? [] : [];
  const gallery = ownWork ? p.gallery : inspiration;
  const galleryItems = gallery.map((src) => ({ src, by: ownWork ? p.name : null, slug: null }));
  const galleryAlt = ownWork ? tm.workBy(p.name) : (lang === "el" ? "Δουλειά του σαλονιού" : "Work from the salon");
  const offers = p.service_ids?.length ? services.filter((s) => p.service_ids.includes(s.id)) : services;
  return (
    <div className="container-x pb-10 pt-8">
      <Link href="/about#team" className="text-sm text-muted hover:text-ink inline-flex items-center gap-1.5"><ArrowLeftIcon size={15} />{tm.back}</Link>
      <div className="mt-8 grid gap-12 md:grid-cols-[320px_minmax(0,1fr)]">
        <aside>
          <Avatar name={p.name} src={p.photo_url} size={160} illustrated={bookable} seed={p.slug} decorative />
          {bookable && (!p.photo_url?.trim() || isStaffAvatarPreset(p.photo_url)) && <p className="mt-2 text-xs text-muted">{lang === "el" ? "Ενδεικτική εικονογράφηση" : "Illustrated placeholder"}</p>}
          <h1 className="title mt-6 text-3xl">{p.name}</h1>
          <p className="mt-1 text-muted">{staffTitle(p.title, lang)}</p>
          <div className="mt-4 flex flex-wrap gap-1.5">{p.specialties.map((t) => <span key={t} className="chip">{t}</span>)}</div>
          {bookable && <Link href={`/book?staff=${p.id}`} className="btn-primary mt-8 w-full !py-4">{tm.bookWith(p.name)}</Link>}
          {socials.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
            {socials.map(({ platform, label, href }) => <a key={platform} href={href} target="_blank" rel="noopener noreferrer" className="btn-ghost min-h-11 flex-1 justify-center">{label}</a>)}
          </div>}
          {bookable && <div className="mt-8 text-sm"><div className="mb-2 font-semibold">{tm.worksOn}</div><HoursTable hours={p.hours} /></div>}
        </aside>
        <div className="min-w-0">
          <p className="max-w-2xl text-xl font-light leading-relaxed">{p.bio}</p>
          {bookable && <><h2 className="mt-12 eyebrow">{tm.bookService(p.name)}</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {offers.map((s) => (
              <li key={s.id}>
                <Link href={`/book?service=${s.id}&staff=${p.id}`} className="card flex items-center justify-between p-4 transition hover:border-accent">
                  <span><span className="block font-medium">{pick(lang, s.name, s.name_en)}</span><span className="text-xs text-muted">{s.duration} {t.home.min}</span></span>
                  <span className="font-semibold tabular-nums text-accent">€{s.price}</span>
                </Link>
              </li>
            ))}
          </ul></>}
          <div className="mt-12 flex items-center gap-1">
            <h2 className="eyebrow">{tm.recent}</h2>
            {!ownWork && inspiration.length > 0 && <SampleWorkDisclosure lang={lang} />}
          </div>
          {galleryItems.length > 0 ? (
            <WorkGallery layout={settings.gallery_layouts?.staff} items={galleryItems} alt={galleryAlt} by={t.home.by} lang={lang} openUncreditedPhoto />
          ) : <p className="mt-4 text-muted">{tm.soon}</p>}
        </div>
      </div>
    </div>
  );
}
