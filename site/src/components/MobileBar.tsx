"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PhoneIcon } from "./Icons";
import { useT } from "./Lang";

// Sticky "Call / Book" bar on phones, the way most salon sites do it.
export function MobileBar({ phone }: { phone?: string }) {
  const path = usePathname();
  const t = useT();
  if (path === "/" || path === "/visit" || path?.startsWith("/book") || path?.startsWith("/admin") || path?.startsWith("/staff") || path === "/shop/bag") return null;
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  return (
    <>
      <div className="h-20 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur md:hidden">
        <div className="flex gap-3">
          {tel && <a href={tel} className="btn-ghost flex-1 justify-center !py-3"><PhoneIcon size={17} />{t.nav.call}</a>}
          <Link href="/book" className="btn-primary flex-1 justify-center !py-3">{t.nav.book}</Link>
        </div>
      </div>
    </>
  );
}
