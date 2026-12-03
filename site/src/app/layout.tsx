import type { Metadata, Viewport } from "next";
import { Inter, Great_Vibes } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { rgbToHex, themeBootScript, themeOffer, themeSetup, themeSheet } from "@/lib/themes";
import { ThemeFab } from "@/components/ThemeFab";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileBar } from "@/components/MobileBar";
import { getSettings } from "@/lib/data";
import { isSimple } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { dicts } from "@/lib/i18n";
import { LangProvider } from "@/components/Lang";
import { SITE_URL } from "@/lib/site";
import { Backdrop, fxBootScript } from "@/components/immersive/Backdrop";
import { Motion } from "@/components/immersive/Motion";

const script = Great_Vibes({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--font-script", display: "swap" });
const sans = Inter({ subsets: ["latin", "latin-ext", "greek"], weight: ["300", "400", "500", "600"], variable: "--font-sans", display: "swap" });

// Pages depend on the language cookie, so they render per request.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings(); const t = dicts[getLang()];
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${s.name} | ${t.meta.title}`, template: `%s | ${s.name}` },
    description: t.meta.desc,
    openGraph: { title: s.name, description: t.meta.desc, type: "website", siteName: s.name, locale: getLang() === "el" ? "el_GR" : "en_GB" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const s = await getSettings(); const su = themeSetup(s.themes, s.default_theme);
  return { width: "device-width", initialScale: 1, themeColor: [
    { media: "(prefers-color-scheme: light)", color: rgbToHex(su.light.vars.bg) },
    { media: "(prefers-color-scheme: dark)", color: rgbToHex(su.dark.vars.bg) },
  ] };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings(); const lang = getLang();
  // The salon's chosen themes become one small stylesheet; nothing about the editor ships to visitors.
  const su = themeSetup(settings.themes, settings.default_theme);
  const offer = themeOffer(su);
  return (
    <html lang={lang} className={`${sans.variable} ${script.variable}`} suppressHydrationWarning>
      <head>
        <style id="theme-sheet" dangerouslySetInnerHTML={{ __html: themeSheet(su) }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript(su) }} />
      </head>
      <body className="min-h-screen font-sans">
        <script dangerouslySetInnerHTML={{ __html: fxBootScript }} />
        <Backdrop fx={settings.home_fx} />
        <Motion />
        <LangProvider lang={lang}>
        <ThemeProvider {...offer}>
          <Header name={settings.name} phone={settings.phone} club={settings.club?.enabled !== false && !isSimple(settings)} simple={isSimple(settings)} />
          <main>{children}</main>
          <Footer settings={settings} simple={isSimple(settings)} />
          <MobileBar phone={settings.phone} />
          <ThemeFab />
        </ThemeProvider>
        </LangProvider>
      </body>
    </html>
  );
}
