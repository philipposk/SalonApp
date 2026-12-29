"use client";
import { useEffect, useId, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { noteUsage, readUsage, topTabs, usageDay } from "@/lib/tabUsage";
import { BagIcon, BottleIcon, CalendarIcon, CardIcon, ChartIcon, EyeIcon, GlobeIcon, HandIcon, MoreIcon, PeopleIcon, PhotosIcon, StarIcon, StoreIcon, SunIcon, TagIcon, WhatsAppIcon } from "./Icons";

type Icon = typeof MoreIcon;
type Section = [string, string, Icon];
// The owner chose these for the top row (Dec 29).
// They must fit on one phone row. Everything else is under "More", until this device uses it often (lib/tabUsage).
const MAIN: Section[] = [["all", "All bookings", CalendarIcon], ["online", "Online booking", GlobeIcon], ["traffic", "Traffic", EyeIcon], ["reports", "Statistics", ChartIcon]];
const MORE: Section[] = [["team", "Team", PeopleIcon], ["services", "Services", HandIcon], ["salon", "Salon info", StoreIcon], ["gallery", "Gallery styles", PhotosIcon], ["themes", "Themes and effects", SunIcon], ["members", "Members", CardIcon], ["deals", "Deals", TagIcon], ["club", "Club", StarIcon], ["orders", "Shop orders", BagIcon], ["products", "Products", BottleIcon], ["whatsapp", "WhatsApp", WhatsAppIcon]];
// An admin who doesn't see money doesn't get these (the database refuses them too).
export const NEEDS_MONEY = ["reports", "members", "club", "orders"];
// Personal logins: only their own page and bookings.
const PERSONAL: Section[] = [["profile", "My profile", PeopleIcon], ["bookings", "My bookings", CalendarIcon]];

// /admin#whatsapp, /admin#traffic and so on open that section. Other hashes (sign-in links) are ignored.
export function tabFromHash() {
  const k = typeof location === "undefined" ? "" : location.hash.slice(1);
  return [...MAIN, ...MORE].some(([x]) => x === k) ? k : "";
}

// How many shop orders nobody has handled yet.
export function useNewOrders(enabled: boolean, version?: unknown) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const c = sb(); if (!c || !enabled) return;
    const check = () => { if (document.visibilityState === "visible") c.from("site_orders").select("id", { count: "exact", head: true }).eq("status", "new").then(({ count, error }) => { if (!error) setN(count ?? 0); }); };
    check(); const id = setInterval(check, 60_000); document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, [enabled, version]);
  return n;
}

export function AdminTabs({ admin, money, tab, onPick, counts }: { admin: boolean; money: boolean; tab: string; onPick: (k: string) => void; counts: Record<string, number> }) {
  const a = useA();
  const panel = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [open]);
  // Worked out once, when the admin opens, so tabs never move while someone is using them.
  const may = ([k]: Section) => money || !NEEDS_MONEY.includes(k);
  const [topKeys] = useState(() => topTabs(MAIN.filter(may).map(([k]) => k), MORE.filter(may).map(([k]) => k), readUsage(), usageDay()));
  useEffect(() => { if (admin && tab) noteUsage(tab); }, [admin, tab]);
  const sections = [...MAIN, ...MORE].filter(may);
  const top = admin ? topKeys.map((k) => sections.find(([x]) => x === k)!) : PERSONAL;
  const rest = sections.filter(([k]) => !topKeys.includes(k));
  const hidden = admin ? rest.find(([k]) => k === tab) : undefined;
  const pick = (k: string) => { setOpen(false); onPick(k); };
  const badge = (n: number, className = "") => n > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold leading-none text-bg ${className}`}><span aria-hidden>{n}</span><span className="sr-only">{a("{0} new", n)}</span></span>;
  const item = (on: boolean, Icon: Icon, label: string, n: number) => ({
    className: `flex flex-col items-center gap-1 border-b-2 px-0.5 pb-2 pt-3 text-center text-[11px] leading-tight max-[389px]:text-[10px] max-[339px]:text-[9px] sm:text-sm ${on ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink"}`,
    children: <><span className="relative"><Icon size={22} />{badge(n, "absolute -right-4 -top-2")}</span><span>{label}</span></>,
  });
  return (
    <nav aria-label={a("Salon admin")} className="mt-8">
      <div className="grid border-b border-line" style={{ gridTemplateColumns: `repeat(${top.length + (admin ? 1 : 0)}, minmax(min-content, 1fr))` }}>
        {top.map(([k, l, Icon]) => <button key={k} type="button" onClick={() => pick(k)} aria-current={tab === k ? "page" : undefined} {...item(tab === k && !open, Icon, a(l), counts[k] ?? 0)} />)}
        {admin && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panel} {...item(open || !!hidden, MoreIcon, a("More sections"), rest.reduce((n, [k]) => n + (counts[k] ?? 0), 0))} />}
      </div>
      {admin && <div id={panel} hidden={!open} className="card mt-3 p-2">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {rest.map(([k, l]) => <button key={k} type="button" onClick={() => pick(k)} aria-current={tab === k ? "page" : undefined}
            className={`flex min-h-12 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${tab === k ? "bg-soft font-medium text-accent" : "hover:bg-soft"}`}>{a(l)}{badge(counts[k] ?? 0)}</button>)}
        </div>
      </div>}
      {hidden && <h2 className="mt-6 font-display text-2xl">{a(hidden[1])}</h2>}
    </nav>
  );
}
