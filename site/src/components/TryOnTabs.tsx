"use client";
import { useEffect, useState } from "react";
import { NailTryOn } from "./NailTryOn";
import { HairTryOn } from "./HairTryOn";
import type { tryOnCfg } from "@/lib/types";
import { HandIcon, ScissorsIcon } from "./Icons";
import { useTryOnT } from "./Lang";

export function TryOnTabs({ initial, cfg, nailsOnly, hairServices, hairMode, liveEnabled }: { initial: "nails" | "hair"; cfg: ReturnType<typeof tryOnCfg>; nailsOnly?: boolean; hairServices: string[]; hairMode: "style" | "colour" | "live"; liveEnabled: boolean }) {
  const [tab, setTab] = useState(initial);
  const t = useTryOnT();
  useEffect(() => {
    if (!nailsOnly) {
      const url = new URL(window.location.href);
      url.searchParams.set("for", tab);
      history.replaceState(null, "", url);
    }
  }, [tab, nailsOnly]);
  return (
    <>
      {!nailsOnly && <div role="tablist" className="inline-flex rounded-full border border-line bg-surface p-1">
        {([["nails", t.nails], ["hair", t.hair]] as const).map(([id, label]) => (
          <button key={id} role="tab" id={`try-on-tab-${id}`} aria-selected={tab === id} onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition ${tab === id ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
            {id === "nails" ? <HandIcon size={16} /> : <ScissorsIcon size={16} />}{label}
          </button>
        ))}
      </div>}
      {/* both stay mounted so photos and previews survive switching tabs */}
      <div className="mt-4" hidden={tab !== "nails"} role="tabpanel" aria-labelledby={!nailsOnly ? "try-on-tab-nails" : undefined}><NailTryOn cfg={cfg} visible={tab === "nails"} /></div>
      {!nailsOnly && <div className="mt-4" hidden={tab !== "hair"} role="tabpanel" aria-labelledby="try-on-tab-hair"><HairTryOn hairServices={hairServices} initialMode={hairMode} liveEnabled={liveEnabled} visible={tab === "hair"} /></div>}
    </>
  );
}
