"use client";
import { useEffect, useState } from "react";
import { NailTryOn } from "./NailTryOn";
import { HairTryOn } from "./HairTryOn";
import type { tryOnCfg } from "@/lib/types";
import { HandIcon, ScissorsIcon } from "./Icons";
import { useLang } from "./Lang";
import { tryonDicts } from "@/lib/tryonText";

export function TryOnTabs({ initial, cfg, nailsOnly }: { initial: "nails" | "hair"; cfg: ReturnType<typeof tryOnCfg>; nailsOnly?: boolean }) {
  const [tab, setTab] = useState(initial);
  const t = tryonDicts[useLang()];
  useEffect(() => { history.replaceState(null, "", `/try-on?for=${tab}`); }, [tab]);
  return (
    <>
      {!nailsOnly && <div role="tablist" className="mt-8 inline-flex rounded-full border border-line bg-surface p-1">
        {([["nails", t.nails], ["hair", t.hair]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition ${tab === id ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
            {id === "nails" ? <HandIcon size={16} /> : <ScissorsIcon size={16} />}{label}
          </button>
        ))}
      </div>}
      {/* both stay mounted so photos and previews survive switching tabs */}
      <div className="mt-8" hidden={tab !== "nails"}><NailTryOn cfg={cfg} /></div>
      {!nailsOnly && <div className="mt-8" hidden={tab !== "hair"}><HairTryOn /></div>}
    </>
  );
}
