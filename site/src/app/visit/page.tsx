import { MapLink } from "@/components/MapLink";
import { HoursTable } from "@/components/HoursTable";
import { getSettings } from "@/lib/data";
import { dicts } from "@/lib/i18n";
import { getLang } from "@/lib/lang";

export function generateMetadata() {
  return { title: dicts[getLang()].nav.visit };
}

export default async function VisitPage() {
  const s = await getSettings();
  const { nav, home } = dicts[getLang()];
  const tel = s.phone ? `tel:${s.phone.replace(/[^0-9+]/g, "")}` : null;
  return (
    <section className="salon-about">
      <div className="container-x">
        <h1 className="font-serif text-4xl sm:text-6xl">{nav.visit}</h1>
        <div className="mt-8 grid max-w-4xl gap-10 md:grid-cols-2 md:gap-16">
          <div>
            <p className="text-muted">{s.address}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <MapLink href={s.map_url} address={s.address} name={s.name} directions className="btn-ghost">{home.directions}</MapLink>
              {tel && <a href={tel} className="btn-ghost">{s.phone}</a>}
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
