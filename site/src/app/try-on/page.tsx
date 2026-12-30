import type { Metadata } from "next";
import { TryOnTabs } from "@/components/TryOnTabs";
import { getServices, getSettings } from "@/lib/data";
import { normalizeHairGridSettings } from "@/lib/hairGridSettings";
import { tryOnCfg } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { tryOnDict } from "@/lib/tryonText";

export async function generateMetadata(): Promise<Metadata> { const lang = (await getLang()); const t = tryOnDict(lang, (await getSettings()).greek_address); return { title: t.metaTitle, description: t.metaDesc }; }

export default async function TryOnPage(props: { searchParams: Promise<{ for?: string; mode?: string }> }) {
  const searchParams = await props.searchParams;
  const settings = await getSettings();const cfg = tryOnCfg(settings);
  const lang = (await getLang());
  const t = tryOnDict(lang, settings.greek_address);
  const initial = searchParams.for === "hair" ? "hair" : "nails";
  const gridSettings = normalizeHairGridSettings((settings as unknown as Record<string, unknown>).hair_grid);
  const hairServices = (await getServices()).filter((s) => s.id === "haircut" || s.id === "coiffure").map((s) => s.id);
  return (
    <section className="container-x pb-10 pt-8 md:pt-12">
      <h1 className="sr-only">{t.metaTitle}</h1>
      <TryOnTabs cfg={cfg} initial={initial} hairServices={hairServices} gridSettings={gridSettings} />
    </section>
  );
}
