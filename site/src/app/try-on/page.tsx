import type { Metadata } from "next";
import { TryOnTabs } from "@/components/TryOnTabs";
import { getServices, getSettings } from "@/lib/data";
import { hairLivePreviewEnabled, isSimple, tryOnCfg } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { tryOnDict } from "@/lib/tryonText";

export async function generateMetadata(): Promise<Metadata> { const lang = getLang(); const t = tryOnDict(lang, (await getSettings()).greek_address); return { title: t.metaTitle, description: t.metaDesc }; }

export default async function TryOnPage({ searchParams }: { searchParams: { for?: string; mode?: string } }) {
  const settings = await getSettings(); const cfg = tryOnCfg(settings);
  const lang = getLang();
  const t = tryOnDict(lang, settings.greek_address);
  const initial = searchParams.for === "hair" ? "hair" : "nails";
  const liveEnabled = hairLivePreviewEnabled(settings);
  const nailsOnly = isSimple(settings) && initial !== "hair";
  const hairServices = nailsOnly ? [] : (await getServices()).filter((s) => s.id === "haircut" || s.id === "coiffure").map((s) => s.id);
  return (
    <section className="container-x pb-10 pt-8 md:pt-12">
      <h1 className="sr-only">{t.metaTitle}</h1>
      <TryOnTabs cfg={cfg} nailsOnly={nailsOnly} initial={initial} hairServices={hairServices} liveEnabled={liveEnabled} hairMode={searchParams.mode === "colour" ? "colour" : searchParams.mode === "style" || !liveEnabled ? "style" : "live"} />
    </section>
  );
}
