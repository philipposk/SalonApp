import Link from "next/link";
import type { SalonSettings } from "@/lib/types";
import {deviceBookingsEnabled,myLabel} from "@/lib/deviceBookings";
import { getLang,getT } from "@/lib/lang";

export async function Footer({ settings: s, simple }: { settings: SalonSettings; simple?: boolean }) {
  const t = await getT();
  return (
    <footer className="salon-footer">
      <div className="container-x flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 py-5 text-xs text-muted">
        <span>© {new Date().getFullYear()} {s.name}</span>
        <nav className="flex flex-wrap gap-x-4 gap-y-2" aria-label={t.footer.contact}>
          <Link href="/visit" className="hover:text-ink">{t.footer.contact}</Link>
          <Link href="/availability" className="hover:text-ink">{t.footer.times}</Link>
          {!simple && <Link href="/shop" className="hover:text-ink">{t.footer.shop}</Link>}
          <Link href="/book/manage" className="hover:text-ink">{deviceBookingsEnabled?myLabel((await getLang())):t.footer.manage}</Link>
          <Link href="/terms" className="hover:text-ink">{t.footer.terms}</Link>
          <Link href="/privacy" className="hover:text-ink">{t.footer.privacy}</Link>
        </nav>
      </div>
    </footer>
  );
}
