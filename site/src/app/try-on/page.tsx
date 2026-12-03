import type { Metadata } from "next";
import { TryOnTabs } from "@/components/TryOnTabs";
import { getServices, getSettings } from "@/lib/data";
import { isSimple, tryOnCfg } from "@/lib/types";
import { getLang } from "@/lib/lang";
import { tryonDicts } from "@/lib/tryonText";

export function generateMetadata(): Metadata { const t = tryonDicts[getLang()]; return { title: t.metaTitle, description: t.metaDesc }; }

export default async function TryOnPage({ searchParams }: { searchParams: { for?: string } }) {
  const settings = await getSettings(); const cfg = tryOnCfg(settings);
  const lang = getLang();
  const t = tryonDicts[lang];
  const initial = searchParams.for === "hair" ? "hair" : "nails";
  const nailsOnly = isSimple(settings) && initial !== "hair";
  const hairServices = nailsOnly ? [] : (await getServices()).filter((s) => s.id === "haircut" || s.id === "coiffure").map((s) => s.id);
  return (
    <section className="container-x pb-10 pt-8 md:pt-12">
      <p className="eyebrow">{t.eyebrow}</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">{t.title}</h1>
      <p className="mt-4 max-w-xl text-muted">{initial === "hair" ? (lang === "el" ? "Δείτε πώς σας ταιριάζουν διαφορετικές αποχρώσεις μαλλιών." : "See how different hair colours look on you.") : t.idleText}</p>
      <TryOnTabs cfg={cfg} nailsOnly={nailsOnly} initial={initial} hairServices={hairServices} />
    </section>
  );
}
