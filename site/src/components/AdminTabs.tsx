"use client";
import { useEffect, useId, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { CalendarIcon, GlobeIcon, MoreIcon, PeopleIcon, WhatsAppIcon } from "./Icons";

type Icon = typeof MoreIcon;
// The everyday sections always fit on one row, also on a phone. Everything else is under "More".
const MAIN: [string, string, Icon][] = [["all", "All bookings", CalendarIcon], ["online", "Online booking", GlobeIcon], ["team", "Team", PeopleIcon], ["whatsapp", "WhatsApp", WhatsAppIcon]];
const MORE: [string, string][] = [["services", "Services"], ["salon", "Salon info"], ["gallery", "Gallery styles"], ["themes", "Themes and effects"], ["traffic", "Traffic"], ["members", "Members"], ["deals", "Deals"], ["club", "Club"], ["orders", "Shop orders"], ["products", "Products"]];
// Personal logins: only their own page and bookings.
const PERSONAL: [string, string, Icon][] = [["profile", "My profile", PeopleIcon], ["bookings", "My bookings", CalendarIcon]];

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

export function AdminTabs({ admin, tab, onPick, counts }: { admin: boolean; tab: string; onPick: (k: string) => void; counts: Record<string, number> }) {
  const a = useA();
  const panel = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [open]);
  const hidden = admin ? MORE.find(([k]) => k === tab) : undefined;
  const pick = (k: string) => { setOpen(false); onPick(k); };
  const badge = (n: number, className = "") => n > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold leading-none text-bg ${className}`}><span aria-hidden>{n}</span><span className="sr-only">{a("{0} new", n)}</span></span>;
  const item = (on: boolean, Icon: Icon, label: string, n: number) => ({
    className: `flex min-w-0 flex-col items-center gap-1 border-b-2 px-0.5 pb-2 pt-3 text-center text-[11px] leading-tight max-[359px]:text-[9px] sm:text-sm ${on ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink"}`,
    children: <><span className="relative"><Icon size={22} />{badge(n, "absolute -right-4 -top-2")}</span><span>{label}</span></>,
  });
  return (
    <nav aria-label={a("Salon admin")} className="mt-8">
      <div className={`grid border-b border-line ${admin ? "grid-cols-5" : "grid-cols-2"}`}>
        {(admin ? MAIN : PERSONAL).map(([k, l, Icon]) => <button key={k} type="button" onClick={() => pick(k)} aria-current={tab === k ? "page" : undefined} {...item(tab === k && !open, Icon, a(l), counts[k] ?? 0)} />)}
        {admin && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panel} {...item(open || !!hidden, MoreIcon, a("More sections"), MORE.reduce((n, [k]) => n + (counts[k] ?? 0), 0))} />}
      </div>
      {admin && <div id={panel} hidden={!open} className="card mt-3 p-2">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {MORE.map(([k, l]) => <button key={k} type="button" onClick={() => pick(k)} aria-current={tab === k ? "page" : undefined}
            className={`flex min-h-12 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${tab === k ? "bg-soft font-medium text-accent" : "hover:bg-soft"}`}>{a(l)}{badge(counts[k] ?? 0)}</button>)}
        </div>
      </div>}
      {hidden && <h2 className="mt-6 font-display text-2xl">{a(hidden[1])}</h2>}
    </nav>
  );
}
