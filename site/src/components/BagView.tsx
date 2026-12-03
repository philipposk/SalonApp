"use client";
import { LegalNote } from "./LegalNote";
import { track } from "@/lib/track";
import Link from "next/link";
import { useState } from "react";
import { useBag } from "@/lib/cart";
import { eur } from "@/lib/money";
import { reserveProducts, type ReserveResult } from "@/lib/data";
import type { Product } from "@/lib/types";
import { ProductImage } from "./ProductImage";
import { ArrowLeftIcon, CheckIcon, MinusIcon, PlusIcon } from "./Icons";
import { useLang, useT } from "./Lang";
import { pick } from "@/lib/i18n";

export function BagView({ products, address, phone }: { products: Product[]; address: string; phone: string }) {
  const { lines, setQty, clear } = useBag();
  const lang = useLang(); const t = useT(); const sh = t.shop; const b = t.book;
  const [d, setD] = useState({ name: "", phone: "", email: "", notes: "" });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<ReserveResult | null>(null);
  const items = lines.map((l) => ({ ...l, p: products.find((p) => p.id === l.id) })).filter((x) => x.p && x.p.in_stock) as { id: string; qty: number; p: Product }[];
  const total = items.reduce((a, x) => a + Number(x.p.price) * x.qty, 0);

  if (done?.ok) return (
    <div className="container-x max-w-xl pb-16 pt-12 text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent text-accent-ink"><CheckIcon size={34} /></div>
      <h1 className="title mt-6 text-3xl">{sh.done}</h1>
      <p className="mt-4 text-lg text-muted">{sh.doneSub(eur(done.total))}</p>
      {done.demo && <p className="mt-6 rounded-xl bg-soft p-4 text-sm">{sh.demo}</p>}
      {address && <p className="mt-6 text-sm text-muted">{address}</p>}
      {phone && <p className="mt-1 text-sm"><a className="text-accent underline underline-offset-4" href={`tel:${phone.replace(/[^0-9+]/g, "")}`}>{phone}</a></p>}
      <Link href="/shop" className="btn-ghost mt-8">{sh.backShop}</Link>
    </div>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setSending(true);
    const r = await reserveProducts(items.map(({ id, qty }) => ({ id, qty })), d);
    setSending(false); setDone(r);
    if (r.ok) { clear(); track("order"); }
  }

  return (
    <div className="container-x max-w-3xl pb-16 pt-8">
      <Link href="/shop" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeftIcon size={15} />{sh.back}</Link>
      <h1 className="title mt-6 text-3xl">{sh.bag}</h1>
      {items.length === 0 ? (
        <div className="mt-8"><p className="text-muted">{sh.bagEmpty}</p><Link href="/shop" className="btn-primary mt-6">{sh.browse}</Link></div>
      ) : (
        <>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {items.map(({ id, qty, p }) => (
              <div key={id} className="flex items-center gap-4 py-4">
                <Link href={`/shop/${id}`} className="w-20 shrink-0"><ProductImage p={p} small className="!rounded-xl" /></Link>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium uppercase tracking-[.2em] text-gold">{p.brand}</div>
                  <div className="text-sm leading-snug">{pick(lang, p.name, p.name_en)}</div>
                  <div className="mt-2 inline-flex items-center rounded-full border border-line">
                    <button disabled={sending} onClick={() => setQty(id, qty - 1)} aria-label={sh.less} className="grid h-9 w-9 place-items-center"><MinusIcon size={16} /></button>
                    <span className="w-6 text-center text-sm tabular-nums">{qty}</span>
                    <button disabled={sending} onClick={() => setQty(id, qty + 1)} aria-label={sh.more} className="grid h-9 w-9 place-items-center"><PlusIcon size={16} /></button>
                  </div>
                </div>
                <div className="font-semibold tabular-nums">{eur(Number(p.price) * qty)}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between text-lg"><span>{sh.total}</span><span className="font-semibold tabular-nums text-accent">{eur(Math.round(total * 100) / 100)}</span></div>
          <p className="mt-1 text-sm text-muted">{sh.payAt}</p>

          <form onSubmit={submit} className="card mt-10 grid gap-4 p-6">
            <h2 className="title text-lg">{sh.reserveTitle}</h2>
            <label className="grid"><span className="sr-only">{b.name}</span><input required placeholder={b.name} className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoComplete="name" /></label>
            <label className="grid"><span className="sr-only">{b.mobile}</span><input required type="tel" className="input" placeholder={b.mobile} pattern="[+0-9 ()-]{10,20}" title={t.errors.bad_phone} value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} autoComplete="tel" /></label>
            <label className="grid"><span className="sr-only">{b.email}</span><input type="email" placeholder={b.email} className="input" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} autoComplete="email" /></label>
            <label className="grid"><span className="sr-only">{sh.notes}</span><textarea rows={2} className="input" placeholder={sh.notes} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></label>
            <LegalNote kind="order" />
            {done && !done.ok && <p className="text-sm text-accent">{(t.errors as Record<string, string>)[done.error] ?? t.errors.generic}</p>}
            <button disabled={sending} className="btn-primary justify-center !py-4 text-base">{sending ? sh.reserving : sh.reserve(eur(Math.round(total * 100) / 100))}</button>
          </form>
        </>
      )}
    </div>
  );
}
