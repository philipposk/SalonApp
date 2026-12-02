/* eslint-disable @next/next/no-img-element */
import type { Product } from "@/lib/types";

// Product photo, or an elegant marble card with the brand until the salon adds a photo.
export function ProductImage({ p, className = "", small }: { p: Product; className?: string; small?: boolean }) {
  if (p.image) return <img src={p.image} alt={p.name} className={`aspect-square w-full rounded-2xl object-cover ${className}`} loading="lazy" />;
  return (
    <div className={`marble grid aspect-square w-full place-items-center rounded-2xl border border-line text-center ${className}`}>
      <div className="px-4">
        <div className={`font-display leading-tight text-accent ${small ? "text-sm" : "text-2xl sm:text-3xl"}`}>{p.brand}</div>
        {!small && <div className="rule mx-auto mt-3 w-10" aria-hidden />}
      </div>
    </div>
  );
}
