"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon, PhoneIcon } from "./Icons";

const links = [
  { href: "/#services", label: "Services" },
  { href: "/#team", label: "Team" },
  { href: "/#gallery", label: "Gallery" },
  { href: "/try-on", label: "Try on" },
  { href: "/#visit", label: "Visit" },
];

export function Header({ name, phone }: { name: string; phone?: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  useEffect(() => setOpen(false), [path]);
  const onBook = path?.startsWith("/book");
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  return (
    <header className={`sticky top-0 z-30 transition ${scrolled ? "border-b border-line bg-bg/85 backdrop-blur" : "bg-transparent"}`}>
      <div className="container-x flex h-16 items-center justify-between">
        <Link href="/" aria-label={name} className="flex flex-col items-center leading-none text-accent">
          <span className="font-script text-[2.1rem] leading-[.8]">{name.split(" ")[0]}</span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[.42em]">{name.split(" ").slice(1).join(" ")}</span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm md:flex">
          {links.map((l) => <Link key={l.href} href={l.href} className="text-muted hover:text-ink">{l.label}</Link>)}
          {tel && <a href={tel} className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-accent"><PhoneIcon size={16} />{phone}</a>}
          {!onBook && <Link href="/book" className="btn-primary !py-2.5">Book now</Link>}
        </nav>
        <div className="flex items-center gap-2 md:hidden">
          {tel && <a href={tel} aria-label={`Call ${phone}`} className="grid h-10 w-10 place-items-center rounded-full border border-line "><PhoneIcon size={18} /></a>}
          {!onBook && <Link href="/book" className="btn-primary !px-4 !py-2">Book</Link>}
          <button onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full border border-line" aria-label="Menu">
            {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="container-x flex flex-col gap-1 border-t border-line bg-bg pb-4 pt-2 md:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-2 py-3 text-base hover:bg-soft">{l.label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}
