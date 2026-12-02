import Link from "next/link";
import type { SalonSettings } from "@/lib/types";
import { HoursTable } from "./HoursTable";

export function Footer({ settings: s }: { settings: SalonSettings }) {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="container-x grid gap-10 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="font-display text-2xl">{s.name}</div>
          <p className="mt-2 max-w-sm text-sm text-muted">{s.tagline}</p>
          <div className="mt-5 flex gap-3 text-sm">
            {s.instagram && <a className="chip hover:border-accent hover:text-accent" href={s.instagram} target="_blank" rel="noreferrer">Instagram</a>}
            {s.facebook && <a className="chip hover:border-accent hover:text-accent" href={s.facebook} target="_blank" rel="noreferrer">Facebook</a>}
            {s.tiktok && <a className="chip hover:border-accent hover:text-accent" href={s.tiktok} target="_blank" rel="noreferrer">TikTok</a>}
          </div>
        </div>
        <div className="text-sm">
          <div className="mb-3 font-semibold">Contact</div>
          <ul className="space-y-1.5 text-muted">
            {s.phone && <li><a href={`tel:${s.phone.replace(/[^0-9+]/g, "")}`} className="hover:text-ink">{s.phone}</a></li>}
            {s.email && <li><a href={`mailto:${s.email}`} className="hover:text-ink">{s.email}</a></li>}
            <li><a href={s.map_url} target="_blank" rel="noreferrer" className="hover:text-ink">{s.address}</a></li>
          </ul>
        </div>
        <div className="text-sm">
          <div className="mb-3 font-semibold">Opening hours</div>
          <HoursTable hours={s.hours} />
        </div>
      </div>
      <div className="container-x flex flex-wrap justify-between gap-2 border-t border-line py-6 text-xs text-muted">
        <span>© {new Date().getFullYear()} {s.name}</span>
        <span className="flex gap-4"><Link href="/book/manage" className="hover:text-ink">Manage a booking</Link><Link href="/staff" className="hover:text-ink">Staff login</Link></span>
      </div>
    </footer>
  );
}
