import type { Metadata, Viewport } from "next";
import { Noto_Serif_Display, Inter, Great_Vibes } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeFab } from "@/components/ThemeFab";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileBar } from "@/components/MobileBar";
import { getSettings } from "@/lib/data";

const display = Noto_Serif_Display({ subsets: ["latin", "latin-ext", "greek"], weight: ["300", "400", "500", "600"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const script = Great_Vibes({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--font-script", display: "swap" });
const sans = Inter({ subsets: ["latin", "latin-ext", "greek"], variable: "--font-sans", display: "swap" });

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: { default: `${s.name} · Book online`, template: `%s · ${s.name}` },
    description: `${s.tagline} Book manicures, pedicures and more online in seconds.`,
    openGraph: { title: s.name, description: s.tagline, type: "website" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#faf1ed" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${script.variable}`}>
      <body className="min-h-screen font-sans">
        <ThemeProvider defaultTheme={settings.default_theme}>
          <Header name={settings.name} phone={settings.phone} />
          <main>{children}</main>
          <Footer settings={settings} />
          <MobileBar phone={settings.phone} />
          <ThemeFab />
        </ThemeProvider>
      </body>
    </html>
  );
}
