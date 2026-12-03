import type { Metadata, Viewport } from "next";
import { Inter, Great_Vibes } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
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

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#faf1ed" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings(); const lang = getLang();
  return (
    <html lang={lang} className={`${sans.variable} ${script.variable}`} suppressHydrationWarning>
      <body className="min-h-screen font-sans">
        <script dangerouslySetInnerHTML={{ __html: fxBootScript }} />
        <Backdrop fx={settings.home_fx} />
        <Motion />
        <LangProvider lang={lang}>
        <ThemeProvider defaultTheme={settings.default_theme}>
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
