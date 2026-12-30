import Link from "next/link";
import { getProducts, getSettings } from "@/lib/data";
import { eur } from "@/lib/money";
import { ProductImage } from "@/components/ProductImage";
import { AddToBag } from "@/components/AddToBag";
import { getLang } from "@/lib/lang";
import { visitorDict, dicts, pick } from "@/lib/i18n";

export async function generateMetadata() { return { title: dicts[(await getLang())].shop.title }; }

export default async function Shop() {
  const [products, settings] = await Promise.all([getProducts(), getSettings()]);
  const lang = (await getLang()); const t = visitorDict(lang, settings.greek_address); const sh = t.shop;
  const cats = Array.from(new Set(products.map((p) => p.category)));
  return (
    <div className="container-x pb-16 pt-8">
      <div>
        <div>
          <span className="script-accent">{sh.script}</span>
          <h1 className="title mt-3 text-3xl sm:text-4xl">{sh.title}</h1>
          <div className="rule mt-6 w-16" aria-hidden />
          <p className="mt-6 max-w-lg text-muted">{sh.sub}</p>
        </div>
      </div>
      {products.length === 0 && <p className="mt-12 text-muted">{sh.empty}</p>}
      {cats.map((cat) => (
        <section key={cat} className="mt-14">
          <h2 className="title text-lg">{t.cat[cat] ?? cat}</h2>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {products.filter((p) => p.category === cat).map((p) => (
              <div key={p.id} className="group">
                <Link href={`/shop/${p.id}`} className="block overflow-hidden rounded-2xl">
                  <ProductImage p={p} className="transition duration-500 group-hover:scale-[1.03]" />
                </Link>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <Link href={`/shop/${p.id}`} className="min-w-0">
                    <div className="text-[11px] font-medium uppercase tracking-[.2em] text-gold">{p.brand}</div>
                    <div className="mt-1 text-sm leading-snug">{pick(lang, p.name, p.name_en)}</div>
                    <div className="mt-1 font-semibold tabular-nums text-accent">{eur(Number(p.price))}</div>
                  </Link>
                  <AddToBag id={p.id} inStock={p.in_stock} compact />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
