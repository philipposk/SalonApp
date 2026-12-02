"use client";
import Link from "next/link";
import { useState } from "react";
import { useBag } from "@/lib/cart";
import { BagIcon, CheckIcon } from "./Icons";
import { useT } from "./Lang";

export function AddToBag({ id, inStock, compact }: { id: string; inStock: boolean; compact?: boolean }) {
  const { add, lines } = useBag();
  const sh = useT().shop;
  const [added, setAdded] = useState(false);
  const inBag = lines.find((l) => l.id === id)?.qty ?? 0;
  if (!inStock) return <span className="chip">{sh.out}</span>;
  if (compact) return (
    <button onClick={() => { add(id); setAdded(true); setTimeout(() => setAdded(false), 1400); }} aria-label={sh.add}
      className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-accent transition hover:border-accent">
      {added ? <CheckIcon size={18} /> : <BagIcon size={18} />}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={() => { add(id); setAdded(true); }} className="btn-primary !px-8 !py-4 text-base">
        {added ? <><CheckIcon size={18} />{sh.added}</> : <><BagIcon size={18} />{sh.add}</>}
      </button>
      {inBag > 0 && <Link href="/shop/bag" className="btn-ghost !py-4">{sh.view(inBag)}</Link>}
    </div>
  );
}

export function BagButton() {
  const { count } = useBag();
  const sh = useT().shop;
  return (
    <Link href="/shop/bag" aria-label={sh.bagLabel(count)} className="relative grid h-10 w-10 place-items-center rounded-full border border-line">
      <BagIcon size={18} />
      {count > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-ink">{count}</span>}
    </Link>
  );
}
