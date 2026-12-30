import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct, getProducts } from "@/lib/data";
import { eur } from "@/lib/money";
import { ProductImage } from "@/components/ProductImage";
import { AddToBag } from "@/components/AddToBag";
import { ArrowLeftIcon } from "@/components/Icons";
import { getLang } from "@/lib/lang";
import { dicts, pick } from "@/lib/i18n";


export async function generateMetadata(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const p = await getProduct(params.id);
  const lang = (await getLang());
  return { title: p ? `${p.brand} ${pick(lang, p.name, p.name_en)}` : dicts[lang].shop.title };
}

export default async function ProductPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const p = await getProduct(params.id);
  if (!p) notFound();
  const lang = (await getLang());const sh = dicts[lang].shop;
  return (
    <div className="container-x pb-16 pt-8">
      <Link href="/shop" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeftIcon size={15} />{sh.back}</Link>
      <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-16">
        <ProductImage p={p} />
        <div className="md:pt-6">
          <p className="eyebrow">{p.brand}</p>
          <h1 className="mt-3 text-3xl font-light leading-tight sm:text-4xl">{pick(lang, p.name, p.name_en)}</h1>
          <div className="mt-4 text-2xl font-semibold tabular-nums text-accent">{eur(Number(p.price))}</div>
          <div className="rule mt-6 w-16" aria-hidden />
          {p.description && <p className="mt-6 max-w-md text-lg text-muted">{pick(lang, p.description, p.description_en)}</p>}
          <div className="mt-8"><AddToBag id={p.id} inStock={p.in_stock} /></div>
          <p className="mt-6 max-w-md text-sm text-muted">{sh.keep}</p>
        </div>
      </div>
    </div>
  );
}
