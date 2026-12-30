"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { CloseIcon, MenuIcon, PhoneIcon } from "./Icons";
import { ThemeMenu } from "./ThemeMenu";
import { BagButton } from "./AddToBag";
import { LangSwitch, useLang, useT } from "./Lang";
import { deviceBookingsEnabled,myLabel } from "@/lib/deviceBookings";
import { AccountLink } from "./Club";
import { inApp } from "@/lib/app";
import { widgetInfo } from "@/lib/widgetsDevice";

// Fetched only on /admin, so visitors never download it.
const AdminSignOut = dynamic(() => import("./AdminSignOut").then((m) => m.AdminSignOut), { ssr: false });

export function Header({ name, phone, club, simple }: { name: string; phone?: string; club?: boolean; simple?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [staff, setStaff] = useState(false); // app versions that have the team's part (not the iPhone version in the App Store)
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
  useEffect(() => { if (open && inApp()) void widgetInfo().then((i) => setStaff(!!i?.admin)); }, [open]);
  // The open menu covers the whole screen: the page behind neither scrolls nor takes focus.
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement; const before = root.style.overflow;
    const behind = Array.from(header.current?.parentElement?.children ?? []).filter((el): el is HTMLElement => el instanceof HTMLElement && el !== header.current && !el.inert);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    root.style.overflow = "hidden"; behind.forEach((el) => { el.inert = true; });
    window.addEventListener("keydown", onKey);
    return () => { root.style.overflow = before; behind.forEach((el) => { el.inert = false; }); window.removeEventListener("keydown", onKey); };
  }, [open]);
  const isHome = path === "/";
  const onBook = path?.startsWith("/book");
  const onShop = path?.startsWith("/shop");
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  return (
    <header ref={header} className={`sticky top-0 ${open ? "z-[60] bg-bg" : `z-30 transition ${scrolled ? "border-b border-line bg-bg/85 backdrop-blur" : "bg-transparent"}`}`}>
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
      <div hidden={!open} className="absolute inset-x-0 top-full h-[calc(100dvh-4rem-env(safe-area-inset-top))] overflow-y-auto overscroll-contain border-t border-line bg-bg">
      <nav id="primary-mobile-navigation" className="container-x flex flex-col gap-1 pb-[max(env(safe-area-inset-bottom),24px)] pt-2">
          {links.map((l) => path === "/about" && l.href === "/about#gallery" ? (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</a>
          ) : (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</Link>
          ))}
          {!isHome && !onBook && <Link href="/book" onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{t.nav.book}</Link>}
          {club && <AccountLink className="rounded-lg px-2 py-3 text-base hover:bg-soft" />}
          <LangSwitch full />
          {/* The app has no footer and no address bar, so these are here. */}
          {open && inApp() && <div className="mt-2 flex flex-wrap gap-x-5 border-t border-line px-2 pt-2 text-sm text-muted">
            <Link href="/privacy" onClick={() => setOpen(false)} className="py-3">{lang === "el" ? "Πολιτική απορρήτου" : "Privacy policy"}</Link>
            <Link href="/terms" onClick={() => setOpen(false)} className="py-3">{lang === "el" ? "Όροι χρήσης" : "Terms of use"}</Link>
            {staff && !path?.startsWith("/admin") && <Link href="/admin" onClick={() => setOpen(false)} className="py-3">{lang === "el" ? "Είσοδος ομάδας" : "Staff sign-in"}</Link>}
          </div>}
          {open && path?.startsWith("/admin") && <AdminSignOut onDone={() => setOpen(false)} />}
      </nav>
      </div>
    </header>
  );
}
