"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { native, sharePicture, tap } from "@/lib/app";
import { forgetOnPhone, rememberOnPhone } from "@/lib/appReminders";
import { VISITS_CHANGED, deviceAction, deviceBookingsEnabled } from "@/lib/deviceBookings";
import { isTeamDevice } from "@/lib/track";
import { showVisits } from "@/lib/widgetsDevice";
import { CalendarIcon, HandIcon, HomeIcon, PinIcon, PlusIcon } from "./Icons";
import { useLang } from "./Lang";
import { useTheme } from "./ThemeProvider";

/** Everything only the iPhone and Android app has: the tab bar and the links to the phone's own features. */
export function AppShell() {
  const path = usePathname() || "/"; const router = useRouter();
  const lang = useLang(); const el = lang === "el";
  const { active } = useTheme();

  // The clock and battery at the top stay readable in the light and the dark look.
  useEffect(() => { if (active.id) void native("SystemBars", "setStyle", { style: active.dark ? "DARK" : "LIGHT" }); }, [active.id, active.dark]);
  useEffect(() => { void native("SplashScreen", "hide"); }, []);

  // Fresh appointments whenever the app is opened, a page changes, or a booking is made, moved or cancelled, for the reminders, the offline screen and the widget.
  useEffect(() => {
    if (!deviceBookingsEnabled) return;
    let turn = 0; // Only the newest answer counts.
    const load = async () => {
      const mine = ++turn;
      if (isTeamDevice()) { void showVisits(null, lang); return forgetOnPhone(); }
      const r = await deviceAction("list");
      if (mine !== turn || !r.ok) return;
      void showVisits(r.shared ? null : r.items ?? [], lang);
      await (r.shared ? forgetOnPhone() : rememberOnPhone(r.items ?? [], lang));
    };
    const seen = () => { if (document.visibilityState === "visible") void load(); };
    const changed = () => void load();
    void load(); document.addEventListener("visibilitychange", seen); window.addEventListener(VISITS_CHANGED, changed);
    return () => { turn = -1; document.removeEventListener("visibilitychange", seen); window.removeEventListener(VISITS_CHANGED, changed); };
  }, [lang, path]);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a?.href) return;
      if (a.hasAttribute("download")) { e.preventDefault(); void sharePicture(a.href, a.download || "emily.png").catch(() => {}); return; }
      // Our own pages that open "in a new tab" (terms, privacy) come up over the app, so a half-filled form is kept.
      if (a.target === "_blank" && a.origin === location.origin) { e.preventDefault(); e.stopPropagation(); void native("Browser", "open", { url: a.href }); }
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [router]);

  if (path.startsWith("/admin") || path.startsWith("/staff") || path.startsWith("/desk")) return null;
  const tabs = [
    { href: "/", label: el ? "Αρχική" : "Home", Icon: HomeIcon, on: path === "/" },
    { href: "/book", label: el ? "Κράτηση" : "Book", Icon: PlusIcon, on: path === "/book" },
    { href: "/book/manage", label: el ? "Ραντεβού" : "Visits", Icon: CalendarIcon, on: path.startsWith("/book/manage") },
    { href: "/try-on", label: el ? "Δοκιμή" : "Try on", Icon: HandIcon, on: path.startsWith("/try-on") },
    { href: "/visit", label: el ? "Κατάστημα" : "Salon", Icon: PinIcon, on: path === "/visit" || path === "/about" || path === "/services" },
  ];
  return (
    <nav aria-label={el ? "Κύριο μενού" : "Main menu"} className="app-tabs">
      {tabs.map(({ href, label, Icon, on }) => (
        <Link key={href} href={href} onClick={tap} aria-current={on ? "page" : undefined} className={on ? "text-accent" : "text-muted"}>
          <Icon size={23} /><span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
