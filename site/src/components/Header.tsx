"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon, PhoneIcon } from "./Icons";
import { ThemeMenu } from "./ThemeMenu";
import { BagButton } from "./AddToBag";
import { LangSwitch, useLang, useT } from "./Lang";
import { deviceBookingsEnabled,myLabel } from "@/lib/deviceBookings";
import { AccountLink } from "./Club";


export function Header({ name, phone, club, simple }: { name: string; phone?: string; club?: boolean; simple?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const t = useT(); const lang=useLang();
  const links = [
    { href: "/about", label: t.nav.about },
    { href: "/about#gallery", label: "Gallery" },
    { href: "/services", label: t.nav.services },
    ...(simple ? [] : [{ href: "/shop", label: t.nav.shop }]),
    { href: "/try-on", label: t.nav.tryon },
    ...(deviceBookingsEnabled?[{href:"/book/manage",label:myLabel(lang)}]:[]),
    { href: "/visit", label: t.nav.visit },
  ];
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  useEffect(() => setOpen(false), [path]);
  const isHome = path === "/";
  const onBook = path?.startsWith("/book");
  const onShop = path?.startsWith("/shop");
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  return (
    <header className={`sticky top-0 z-30 transition ${scrolled ? "border-b border-line bg-bg/85 backdrop-blur" : "bg-transparent"}`}>
      <div className="container-x flex h-16 items-center justify-between">
        <Link href="/" aria-label={name} className="flex flex-col items-center leading-none text-accent">
          <span className="font-script text-[2.1rem] leading-[.8]">{name.split(" ")[0]}</span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[.42em]">{name.split(" ").slice(1).join(" ")}</span>
        </Link>
        <div className="flex items-center gap-2 xl:gap-4">
          <nav className={`hidden items-center gap-4 whitespace-nowrap text-sm ${isHome ? "" : "2xl:flex"}`}>
            {links.slice(2).map((l) => <Link key={l.href} href={l.href} className="text-muted hover:text-ink">{l.label}</Link>)}
            {tel && path !== "/visit" && <a href={tel} aria-label={phone} title={phone} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line hover:border-accent hover:text-accent"><PhoneIcon size={18} /></a>}
            {onShop && <BagButton />}
            {club && <AccountLink className="whitespace-nowrap text-muted hover:text-ink" />}
            <LangSwitch />
            {!onBook && <Link href="/book" className="btn-primary !py-2.5">{t.nav.book}</Link>}
          </nav>
          <div className={`items-center gap-2 2xl:hidden ${isHome ? "hidden" : "flex"}`}>
            {tel && path !== "/visit" && <a href={tel} aria-label={phone} className="hidden h-10 w-10 place-items-center rounded-full border border-line md:grid"><PhoneIcon size={18} /></a>}
            {onShop ? <BagButton /> : !onBook && <Link href="/book" className={`btn-primary !px-4 !py-2 ${path === "/visit" ? "" : "!hidden md:!inline-flex"}`}>{t.nav.bookShort}</Link>}
          </div>
          <ThemeMenu />
          <button type="button" onClick={() => setOpen((o) => !o)} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line`} aria-label={t.nav.menu} aria-expanded={open} aria-controls="primary-mobile-navigation">
            {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>
      </div>
      <nav id="primary-mobile-navigation" hidden={!open} className={`container-x flex-col gap-1 border-t border-line bg-bg pb-4 pt-2 ${open ? "flex" : "hidden"}`}>
          {links.map((l) => path === "/about" && l.href === "/about#gallery" ? (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</a>
          ) : (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</Link>
          ))}
          {!isHome && !onBook && <Link href="/book" onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{t.nav.book}</Link>}
          {club && <AccountLink className="rounded-lg px-2 py-3 text-base hover:bg-soft" />}
          <LangSwitch full />
      </nav>
    </header>
  );
}
