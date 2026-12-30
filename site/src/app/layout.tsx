import { NextPage } from "@/components/Skeleton";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter, Great_Vibes } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { rgbToHex, themeBootScript, themeOffer, themeSetup, themeSheet } from "@/lib/themes";
import { ThemeFab } from "@/components/ThemeFab";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileBar } from "@/components/MobileBar";
import { getSettings } from "@/lib/data";
import { waHref } from "@/lib/waLink";
import { isSimple } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";
import { localText } from "@/lib/i18n-local";
import { LangProvider } from "@/components/Lang";
import { SITE_URL } from "@/lib/site";
import { cleanHomeFx } from "@/lib/homeFx";
import { Backdrop, fxBootScript } from "@/components/immersive/Backdrop";
import { Motion } from "@/components/immersive/Motion";
import { Track } from "@/components/Track";
import { Offline } from "@/components/Offline";
import { AppShell } from "@/components/AppShell";
import { isAppUA } from "@/lib/app";
import type { SalonSettings } from "@/lib/types";

// Google reads this to show the salon (hours, phone, address) in search and on Maps.
function businessLd(s: SalonSettings) {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return {
    "@context": "https://schema.org", "@type": "NailSalon", "@id": `${SITE_URL}/#salon`,
    name: s.name, description: `${localText.el.text(s.name)} ${localText.en.text(s.name)}`, url: SITE_URL, image: `${SITE_URL}/opengraph-image.jpg`, logo: `${SITE_URL}/logo.png`,
    telephone: s.phone || undefined, email: s.email || undefined, priceRange: "€€",
    address: { "@type": "PostalAddress", streetAddress: "Λεωφόρος Κύπρου 6", postalCode: "162 32", addressLocality: "Βύρωνας, Αθήνα", addressCountry: "GR" },
    hasMap: s.map_url || undefined,
    sameAs: [s.instagram, s.facebook, s.tiktok].filter(Boolean),
    openingHoursSpecification: (s.hours || []).flatMap((h, i) => (h ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: days[i], opens: h.open, closes: h.close }] : [])),
    currenciesAccepted: "EUR", areaServed: "Αθήνα",
    // How an assistant opens a booking with the service and time filled in (free times: /availability).
    potentialAction: { "@type": "ReserveAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/book?service={service}&date={date}&time={time}`, actionPlatform: ["https://schema.org/DesktopWebPlatform", "https://schema.org/MobileWebPlatform"] }, result: { "@type": "Reservation", name: "Ραντεβού" } },
  };
}

// "subsets" is what every visit downloads up front. Rarer letters still load by themselves when a page has them.
const script = Great_Vibes({ subsets: ["latin"], weight: "400", variable: "--font-script", display: "swap" });
const sans = Inter({ subsets: ["latin", "greek"], weight: ["300", "400", "500", "600"], variable: "--font-sans", display: "swap" });

// Pages depend on the language cookie, so they render per request.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings(); const t = visitorDict((await getLang()), s.greek_address);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${s.name} | ${t.meta.title}`, template: `%s | ${s.name}` },
    description: t.meta.desc,
    appleWebApp: { capable: true, title: s.name, statusBarStyle: "default" },
    verification: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION } : undefined,
    openGraph: { title: s.name, description: t.meta.desc, type: "website", siteName: s.name, locale: (await getLang()) === "el" ? "el_GR" : "en_GB" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const s = await getSettings(); const su = themeSetup(s.themes, s.default_theme);
  // The app draws up to the edges of the screen, behind the clock and the home bar.
  return { width: "device-width", initialScale: 1, ...(isAppUA((await headers()).get("user-agent")) ? { viewportFit: "cover" as const } : {}), themeColor: [
    { media: "(prefers-color-scheme: light)", color: rgbToHex(su.light.vars.bg) },
    { media: "(prefers-color-scheme: dark)", color: rgbToHex(su.dark.vars.bg) },
  ] };
}

// The app keeps its start screen (with the salon's name) until this page can be drawn. This runs as soon as the
// page and its styles are here, long before the rest of the code; the app itself gives up after 15 seconds.
const hideStartScreen = `try{Capacitor.nativePromise("SplashScreen","hide",{}).catch(function(){})}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings(); const lang = (await getLang());
  const app = isAppUA((await headers()).get("user-agent"));
  // The salon's chosen themes become one small stylesheet; nothing about the editor ships to visitors.
  const su = themeSetup(settings.themes, settings.default_theme);
  const offer = themeOffer(su);
  return (
    <html lang={lang} className={`${sans.variable} ${script.variable}`} data-app={app ? "" : undefined} data-marble={cleanHomeFx(settings.home_fx).marble_intensity} suppressHydrationWarning>
      <head>
        <style id="theme-sheet" dangerouslySetInnerHTML={{ __html: themeSheet(su) }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript(su) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(businessLd(settings)).replace(/</g, "\\u003c") }} />
      </head>
      <body className="min-h-screen font-sans">
        <script dangerouslySetInnerHTML={{ __html: fxBootScript }} />
        <Backdrop fx={settings.home_fx} />
        <Motion />
        <LangProvider lang={lang} address={settings.greek_address}>
        <ThemeProvider {...offer}>
          <Offline app={app} />
          <Header name={settings.name} phone={settings.phone} club={settings.club?.enabled !== false && !isSimple(settings)} simple={isSimple(settings)} />
          <main>{children}</main>
          <NextPage />
          {app && <script dangerouslySetInnerHTML={{ __html: hideStartScreen }} />}
          {app ? <AppShell /> : <>
            <Footer settings={settings} simple={isSimple(settings)} />
            <MobileBar phone={settings.phone} wa={waHref(settings, lang)} />
          </>}
          <ThemeFab />
        </ThemeProvider>
        </LangProvider>
        <Track />
      </body>
    </html>
  );
}
