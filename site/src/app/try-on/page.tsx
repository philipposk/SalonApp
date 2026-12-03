import type { Metadata } from "next";
import { TryOnTabs } from "@/components/TryOnTabs";
import { getSettings } from "@/lib/data";
import { tryOnCfg } from "@/lib/types";

export const metadata: Metadata = {
  title: "Try it on",
  description: "See nail designs and new hairstyles on your own photo before you book.",
};

export default async function TryOnPage({ searchParams }: { searchParams: { for?: string } }) {
  const cfg = tryOnCfg(await getSettings());
  return (
    <section className="container-x pb-10 pt-8 md:pt-12">
      <p className="eyebrow">Virtual try-on</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">See it on you first</h1>
      <p className="mt-4 max-w-xl text-muted">Hold your hand up to the camera and watch our nail colours appear on your own nails, live. Or take a selfie to preview a new cut or colour. Then book the look you love.</p>
      <TryOnTabs cfg={cfg} initial={searchParams.for === "hair" ? "hair" : "nails"} />
    </section>
  );
}
