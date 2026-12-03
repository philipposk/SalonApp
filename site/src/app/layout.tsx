import type { Metadata, Viewport } from "next";
import { Inter, Great_Vibes } from "next/font/google";
import "./globals.css";
import { ThemeProvider, type ThemeLite } from "@/components/ThemeProvider";
import { rgbToHex, themeBootScript, themeSetup, themeSheet } from "@/lib/themes";
import { ThemeFab } from "@/components/ThemeFab";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileBar } from "@/components/MobileBar";
import { getSettings } from "@/lib/data";
import { getLang } from "@/lib/lang";
import { dicts } from "@/lib/i18n";
import { LangProvider } from "@/components/Lang";
import { Backdrop, fxBootScript } from "@/components/immersive/Backdrop";
import { Motion } from "@/components/immersive/Motion";

const script = Great_Vibes({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--font-script", display: "swap" });
const sans = Inter({ subsets: ["latin", "latin-ext", "greek"], weight: ["300", "400", "500", "600"], variable: "--font-sans", display: "swap" });

// Pages depend on the language cookie, so they render per request.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings(); const t = dicts[getLang()];
  return {
    title: { default: `${s.name} | ${t.meta.title}`, template: `%s | ${s.name}` },
    description: t.meta.desc,
    openGraph: { title: s.name, description: t.meta.desc, type: "website", locale: getLang() === "el" ? "el_GR" : "en_GB" },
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
  const lite: ThemeLite[] = su.offered.map((x) => ({ id: x.id, name: x.name, mood: x.mood, dark: !!x.dark, bg: x.vars.bg, accent: x.vars.accent, soft: x.vars.soft, ink: x.vars.ink, muted: x.vars.muted }));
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
        <ThemeProvider themes={lite} lightId={su.light.id} darkId={su.dark.id} allowAll={su.allowAll}>
          <Header name={settings.name} phone={settings.phone} club={settings.club?.enabled !== false} />
          <main>{children}</main>
          <Footer settings={settings} />
          <MobileBar phone={settings.phone} />
          <ThemeFab />
        </ThemeProvider>
        </LangProvider>
      </body>
    </html>
  );
}
