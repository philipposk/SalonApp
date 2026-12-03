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
  const lang = getLang();
  const { nav, home } = dicts[lang];
  // Pinned to the salon’s verified Kyprou 6 location. Do not display a stale pin if
  // the salon changes its address; the Directions link continues to use that address.
  const showMap = /(?:Κύπρου|Kyprou|Kiprou)\s+6\b/i.test(s.address) && /(?:Βύρωνα|Vyrona|Virona)/i.test(s.address);
  const marker = "37.96105,23.753";
  const mapSrc = `https://www.openstreetmap.org/export/embed.html?bbox=23.7495%2C37.95935%2C23.7565%2C37.96275&layer=mapnik&marker=${encodeURIComponent(marker)}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.name}, ${s.address}`)}`;
  const tel = s.phone ? `tel:${s.phone.replace(/[^0-9+]/g, "")}` : null;
  return (
    <section className="salon-about">
      <div className="container-x">
        <h1 className="font-serif text-4xl sm:text-6xl">{nav.visit}</h1>
        <div className="mt-8 grid max-w-4xl gap-10 md:grid-cols-2 md:gap-16">
          <div>
            <p className="text-muted">{s.address}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <MapLink href={directions} address={s.address} name={s.name} directions className="btn-ghost">{home.directions}</MapLink>
              {tel && <a href={tel} className="btn-ghost">{s.phone}</a>}
            </div>
            {showMap && (
              <div className="mt-4 max-w-md overflow-hidden rounded-xl border border-line bg-surface">
                <iframe src={mapSrc} title={lang === "el" ? "Χάρτης: Κύπρου 6, Βύρωνας" : "Map: Kyprou 6, Vyronas"} loading="lazy"
                  referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                  className="block h-44 w-full border-0" />
              </div>
            )}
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
