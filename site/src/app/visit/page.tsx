import { HoursTable } from "@/components/HoursTable";
import { getSettings } from "@/lib/data";
import { WhatsAppIcon } from "@/components/Icons";
import { waHref } from "@/lib/waLink";
import { dicts } from "@/lib/i18n";
import { localText } from "@/lib/i18n-local";
import { getLang } from "@/lib/lang";

export async function generateMetadata() {
  const [lang, s] = await Promise.all([getLang(), getSettings()]); const l = localText[lang];
  return { title: l.visitTitle, description: l.visitDesc(s.name, s.address, s.phone) };
}

export default async function VisitPage() {
  const s = await getSettings();
  const lang = (await getLang());
  const { nav, home } = dicts[lang];
  // Keep the universal Google Maps link in the same tab so mobile browsers
  // can hand it to the Google Maps app (with a web fallback).
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.name}, ${s.address}`)}`;
  const tel = s.phone ? `tel:${s.phone.replace(/[^0-9+]/g, "")}` : null;
  const wa = waHref(s, lang);
  return (
    <section className="salon-about">
      <div className="container-x">
        <h1 className="font-serif text-4xl sm:text-6xl">{nav.visit}</h1>
        <div className="mt-8 grid max-w-4xl gap-10 md:grid-cols-2 md:gap-16">
          <div>
            <p className="text-muted">{s.address}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={directions} className="btn-ghost">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z" />
                  <circle cx="12" cy="10" r="2.25" />
                </svg>
                {home.directions}<span className="sr-only"> (Google Maps)</span>
              </a>
              {tel && <a href={tel} className="btn-ghost">{s.phone}</a>}
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost"><WhatsAppIcon size={18} />WhatsApp</a>}
            </div>
            {s.email && <a href={`mailto:${s.email}`} className="mt-4 inline-block text-sm text-muted hover:text-ink">{s.email}</a>}
            <div className="mt-6 flex flex-wrap gap-4 text-sm">
              {s.instagram && <a className="salon-text-link" href={s.instagram} target="_blank" rel="noreferrer">Instagram</a>}
              {s.facebook && <a className="salon-text-link" href={s.facebook} target="_blank" rel="noreferrer">Facebook</a>}
              {s.tiktok && <a className="salon-text-link" href={s.tiktok} target="_blank" rel="noreferrer">TikTok</a>}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-lg font-medium">{home.hours}</h2>
            <HoursTable hours={s.hours} />
          </div>
        </div>
      </div>
    </section>
  );
}
