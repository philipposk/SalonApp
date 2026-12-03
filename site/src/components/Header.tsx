"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon, MoonIcon, PhoneIcon, SunIcon } from "./Icons";
import { ThemeToggle } from "./ThemeProvider";
import { BagButton } from "./AddToBag";
import { LangSwitch, useT } from "./Lang";
import { AccountLink } from "./Club";


export function Header({ name, phone, club, simple }: { name: string; phone?: string; club?: boolean; simple?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const t = useT();
  const links = [
    { href: "/#services", label: t.nav.services },
    { href: "/#team", label: t.nav.team },
    { href: "/#gallery", label: t.nav.gallery },
    ...(simple ? [] : [{ href: "/shop", label: t.nav.shop }]),
    { href: "/try-on", label: t.nav.tryon },
    { href: "/#visit", label: t.nav.visit },
  ];
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  useEffect(() => setOpen(false), [path]);
  const onBook = path?.startsWith("/book");
  const onShop = path?.startsWith("/shop");
  const toggle = (
    <ThemeToggle labels={{ light: t.theme.toLight, dark: t.theme.toDark }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line hover:border-accent hover:text-accent">
      {(dark) => (dark ? <SunIcon size={18} /> : <MoonIcon size={18} />)}
    </ThemeToggle>
  );
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  return (
    <header className={`sticky top-0 z-30 transition ${scrolled ? "border-b border-line bg-bg/85 backdrop-blur" : "bg-transparent"}`}>
      <div className="container-x flex h-16 items-center justify-between">
        <Link href="/" aria-label={name} className="flex flex-col items-center leading-none text-accent">
          <span className="font-script text-[2.1rem] leading-[.8]">{name.split(" ")[0]}</span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[.42em]">{name.split(" ").slice(1).join(" ")}</span>
        </Link>
        <nav className="hidden items-center gap-4 whitespace-nowrap text-sm lg:flex xl:gap-5">
          {links.map((l) => <Link key={l.href} href={l.href} className="text-muted hover:text-ink">{l.label}</Link>)}
          {tel && <a href={tel} aria-label={phone} title={phone} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line hover:border-accent hover:text-accent"><PhoneIcon size={18} /></a>}
          {onShop && <BagButton />}
          {club && <AccountLink className="whitespace-nowrap text-muted hover:text-ink" />}
          <LangSwitch />
          {toggle}
          {!onBook && <Link href="/book" className="btn-primary !py-2.5">{t.nav.book}</Link>}
        </nav>
        <div className="flex items-center gap-2 lg:hidden">
          {tel && <a href={tel} aria-label={`Call ${phone}`} className="grid h-10 w-10 place-items-center rounded-full border border-line "><PhoneIcon size={18} /></a>}
          {onShop ? <BagButton /> : !onBook && <Link href="/book" className="btn-primary !px-4 !py-2">{t.nav.bookShort}</Link>}
          {toggle}
          <button onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full border border-line" aria-label={t.nav.menu}>
            {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="container-x flex flex-col gap-1 border-t border-line bg-bg pb-4 pt-2 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</Link>
          ))}
          {club && <AccountLink className="rounded-lg px-2 py-3 text-base hover:bg-soft" />}
          <LangSwitch full />
        </nav>
      )}
    </header>
  );
}
