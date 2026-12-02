"use client";
import { useEffect, useState } from "react";
import { NailTryOn } from "./NailTryOn";
import { HairTryOn } from "./HairTryOn";

export function TryOnTabs({ initial }: { initial: "nails" | "hair" }) {
  const [tab, setTab] = useState(initial);
  useEffect(() => { history.replaceState(null, "", `/try-on?for=${tab}`); }, [tab]);
  return (
    <>
      <div role="tablist" className="mt-8 inline-flex rounded-full border border-line bg-surface p-1">
        {([["nails", "💅 Nails"], ["hair", "💇‍♀️ Hair"]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`rounded-full px-5 py-2 text-sm font-medium transition ${tab === id ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>
      {/* both stay mounted so photos and previews survive switching tabs */}
      <div className="mt-8" hidden={tab !== "nails"}><NailTryOn /></div>
      <div className="mt-8" hidden={tab !== "hair"}><HairTryOn /></div>
    </>
  );
}
