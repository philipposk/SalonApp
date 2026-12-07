"use client";
import { useEffect, useRef, useState } from "react";
import type { GalleryLayout } from "@/lib/types";
import type { WorkGroup } from "@/lib/workCategories";
import { WorkGallery } from "./WorkGallery";

const names = {
  en: { nails: "Nails", team: "Team", hair: "Hair", brows: "Brows", lashes: "Lashes", other: "Other" },
  el: { nails: "Νύχια", team: "Ομάδα", hair: "Μαλλιά", brows: "Φρύδια", lashes: "Βλεφαρίδες", other: "Άλλα" },
};

export function CategoryGallery({groups, layout = "filmstrip", label, lang, by}: {
  groups: WorkGroup[]; layout?: GalleryLayout; label: string; lang: string; by: string;
}) {
  const [active, setActive] = useState(groups[0]?.key);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    function readHash() {
      const match = groups.find(g => location.hash === "#gallery-" + g.key);
      setActive(match?.key ?? groups[0]?.key);
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    window.addEventListener("popstate", readHash);
    return () => { window.removeEventListener("hashchange", readHash); window.removeEventListener("popstate", readHash); };
  }, [groups]);
  const group = groups.find(g => g.key === active) ?? groups[0];
  if (!group) return null;
  const labels = names[lang === "el" ? "el" : "en"];
  function select(index: number, moveFocus: boolean) {
    const key = groups[index].key;
    setActive(key);
    // Browsing categories is one visit, not six entries on the Back stack.
    const url = new URL(location.href);
    url.hash = key === "nails" ? "gallery" : "gallery-" + key;
    window.history.replaceState(window.history.state, "", url);
    if (moveFocus) buttons.current[index]?.focus();
  }
  return <div className="min-w-0">
    <div role="tablist" aria-label={label} className="flex min-w-0 items-center gap-0.5 overflow-x-auto overscroll-x-contain border-b border-line px-0.5 py-1">
      {groups.map(({key}, i) => <button key={key} type="button" ref={el => { buttons.current[i] = el; }}
        role="tab" id={`gallery-${key}`} aria-controls={`works-${key}`} aria-selected={key === group.key}
        tabIndex={key === group.key ? 0 : -1}
        className={`min-h-11 min-w-11 shrink-0 scroll-mt-24 rounded-full px-1.5 sm:px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${key === group.key ? "bg-ink text-bg" : "text-muted hover:bg-soft hover:text-ink"}`}
        onClick={() => select(i, false)} onKeyDown={event => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          const iNext = event.key === "ArrowRight" ? (i + 1) % groups.length
            : event.key === "ArrowLeft" ? (i + groups.length - 1) % groups.length
            : event.key === "Home" ? 0 : event.key === "End" ? groups.length - 1 : -1;
          if (iNext >= 0) { event.preventDefault(); select(iNext, true); }
        }}>{labels[key]}</button>)}
    </div>
    {groups.map(({key}) => <div key={key} role="tabpanel" hidden={key !== group.key} id={`works-${key}`} aria-labelledby={`gallery-${key}`}>
      {key === group.key && <WorkGallery layout={layout} items={group.items} alt={labels[key]} by={by} lang={lang} openUncreditedPhoto
        recoverVideoPosters fullPhoto={key === "team"} />}
    </div>)}
  </div>;
}
