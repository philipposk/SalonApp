"use client";
import { pageComing } from "./Skeleton";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NailTryOn } from "./NailTryOn";
import { HairTryOn } from "./HairTryOn";
import type { HairGridSettings } from "@/lib/hairGridSettings";
import type { tryOnCfg } from "@/lib/types";
import { CloseIcon, HandIcon, ScissorsIcon } from "./Icons";
import { useLang, useTryOnT } from "./Lang";
import { StudioSampleViewer, finishStudioExamples } from "./StudioSampleViewer";

const tabs = ["nails", "hair"] as const;
type Tab = typeof tabs[number];

const nailNames = [
  ["Πριν","Original"], ["Βυσσινί","Burgundy"], ["Λεπτές ρίγες","Pinstripes"], ["Κόκκινο","Red"],
  ["Γαλλικό","French tips"], ["Μωβ","Mauve"], ["Μπλε","Slate blue"], ["Πέρλα","Pearl chrome"],
  ["Σοκολατί","Espresso"], ["Πράσινο","Sage"], ["Γαλακτερό","Milky white"], ["Μαύρο και χρυσό","Black and gold"],
  ["Κοντό γαλλικό","Short French"], ["Μπλε σκακιέρα","Blue checkerboard"], ["Μαργαρίτες","Painted daisies"],
  ["Αμυγδαλωτό ταρταρούγα","Tortoiseshell almond"], ["Βυσσινί με χρυσό","Burgundy gold foil"], ["Ασημί στιλέτο","Chrome stiletto"],
  ["Πετρόλ με φύλλα","Teal botanical"], ["Λιλά μικρογαλλικό","Lilac micro-French"], ["Ροζ αύρα","Pink aura"], ["Μπλε πορσελάνη","Blue porcelain"],
  ["Διάφανο με στρας","Jelly & rhinestones"], ["Κόκκινο cat-eye","Red cat-eye"], ["Ανάγλυφες πέρλες","Raised pearls"],
  ["Τρισδιάστατοι φιόγκοι","3D bows"], ["Τρισδιάστατο ροζ λουλούδι","3D pink flower"], ["Ανάγλυφες σταγόνες","Gel droplets"],
  ["Ανάγλυφο κοχύλι","Shell texture"], ["Τρισδιάστατα λιλά λουλούδια","Lilac 3D flowers"],
] as const;
function NailExample({ greek }: {greek:boolean}) {
  const sampleName = greek ? "Παραδείγματα νυχιών" : "Nail examples", closeName = greek ? "Κλείσιμο προεπισκόπησης" : "Close preview";
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const gridRef=useRef<HTMLDetailsElement>(null);
  const samples = nailNames.map((names,i) => {
    const extra=i>=12,n=extra?i-12:i,cols=extra?4:3,rows=extra?5:4;
    const style={aspectRatio:"1",backgroundImage:`url(${!i?"/studio-nails-before-after.webp":extra?"/studio-nail-sample-extra.webp":"/studio-nail-sample-board.webp"})`,
      backgroundSize:!i?"200% 100%":`${cols*100}% ${rows*100}%`,
      backgroundPosition:!i?"left center":`${n%cols*100/(cols-1)}% ${Math.floor(n/cols)*100/(rows-1)}%`};
    return {name:names[greek ? 0 : 1], style};
  });
  return <><details ref={gridRef} data-studio-example className="group mx-auto mb-4 w-full max-w-[25rem] sm:mb-5">
    <summary className="salon-control mx-auto block w-full cursor-pointer list-none rounded-xl marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
      onClick={event => {
        const index = (event.target as Element).closest<HTMLElement>("[data-nail-thumb]")?.dataset.nailThumb;
        if (index !== undefined && !event.currentTarget.parentElement?.hasAttribute("open")) setViewerIndex(Number(index));
      }}>
      <span className="sr-only group-open:hidden">{sampleName}</span>
      <span className="sr-only hidden group-open:block">{closeName}</span>
      <span data-studio-thumbnails aria-hidden className="block overflow-hidden rounded-xl group-open:hidden">
        <span className="emily-example-film flex w-max">
          {[0, 1].map(copy => <span key={copy} className="flex shrink-0 gap-1 pr-1">{samples.map(({style},i) =>
            <span key={i} data-nail-thumb={i} className="block w-10 shrink-0 rounded-md bg-soft bg-no-repeat sm:w-12" style={style} />)}</span>)}
        </span>
      </span>
      <span aria-hidden className="ml-auto hidden h-11 w-11 place-items-center text-muted group-open:grid"><CloseIcon size={19} /></span>
    </summary>
    <div data-sample-grid className="grid grid-cols-3 gap-1 sm:gap-1.5" role="region" aria-label={sampleName}>
      {samples.map(({name,style},i) => <button key={i} type="button" aria-haspopup="dialog" aria-label={name}
        data-sample-cell={i} onClick={() => setViewerIndex(i)} style={style}
        className="relative block min-w-0 overflow-hidden rounded-md bg-soft bg-no-repeat focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        {i === 0 && <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] leading-tight text-white">{name}</span>}
      </button>)}
    </div>
    <style>{`
      @keyframes emily-example-film-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
      .emily-example-film{animation:emily-example-film-scroll 108s linear infinite}
      summary:focus-visible .emily-example-film{animation-play-state:paused}
      @media(hover:hover){summary:hover .emily-example-film{animation-play-state:paused}}
      @media(prefers-reduced-motion:reduce){.emily-example-film{animation:none}}
    `}</style>
  </details><StudioSampleViewer items={samples} index={viewerIndex} onClose={() => setViewerIndex(null)} onComplete={()=>{
    setViewerIndex(null);finishStudioExamples(gridRef.current);
  }} el={greek} /></>;
}

export function TryOnTabs({ initial, cfg, hairServices, gridSettings }: {
  initial: Tab; cfg: ReturnType<typeof tryOnCfg>; hairServices: string[];
  gridSettings: HairGridSettings;
}) {
  const [tab, setTab] = useState(initial);
  const [exampleKey, setExampleKey] = useState(0);
  const studioRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLAnchorElement>(null);
  const controls = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const router = useRouter();
  const t = useTryOnT();
  const greek = useLang() === "el";
  const studioTitle = greek ? "Στούντιο δοκιμής" : "Try On Studio";

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("for", tab);
    url.searchParams.delete("mode");
    history.replaceState(null, "", url);
  }, [tab]);

  useEffect(() => {
    const root = studioRef.current;
    const main = root?.closest("main");
    const shell = main?.parentElement;
    if (!root || !main || !shell) return;
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    const siblings = Array.from(shell.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el !== main);
    const previous = siblings.map((el) => [el, el.inert] as const);
    for (const [el] of previous) el.inert = true;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || root.querySelector("dialog[open]")) return;
      const example = root.querySelector<HTMLDetailsElement>("details[open]:not([data-always-open])");
      if (example) { example.open = false; example.querySelector("summary")?.focus(); }
      else { pageComing("/"); router.push("/"); }
    };
    root.addEventListener("keydown", onEscape);
    return () => {
      root.removeEventListener("keydown", onEscape);
      for (const [el, inert] of previous) el.inert = inert;
      document.body.style.overflow = overflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected && !root.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
  }, [router]);

  function select(next: Tab) {
    if (next !== tab) {
      setTab(next);
      studioRef.current?.scrollTo({ top: 0 });
      setExampleKey((value) => value + 1);
    }
  }

  return (
    <div ref={studioRef} data-try-on-studio className="fixed inset-0 z-[70] isolate overflow-y-auto overscroll-contain bg-bg text-ink">
      <div className="sticky top-0 z-30 border-b border-line bg-bg/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[.14] [background-image:url('/marble.svg')] [background-size:680px_auto]" aria-hidden />
        <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-7">
          <span className="font-script text-[2rem] leading-none text-accent" aria-hidden>Emily</span>
          <Link ref={closeRef} href="/" aria-label={greek ? "Κλείσιμο στούντιο" : "Close studio"} className="salon-control grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink hover:border-accent">
            <CloseIcon size={20} />
          </Link>
        </div>
        <div className="flex justify-center px-4 pb-2.5">
          <div role="tablist" aria-label={studioTitle} className="grid w-full max-w-[19rem] grid-cols-2 gap-1 rounded-full border border-line bg-surface p-1">
            {tabs.map((id) => (
              <button key={id} type="button" ref={(el) => { controls.current[id] = el; }} role="tab" id={`try-on-tab-${id}`}
                aria-selected={tab === id} aria-controls={`try-on-panel-${id}`} tabIndex={tab === id ? 0 : -1}
                onClick={() => select(id)}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === "Home" ? "nails" : event.key === "End" ? "hair" : tab === "nails" ? "hair" : "nails";
                  select(next); controls.current[next]?.focus();
                }}
                className={`salon-control inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3 text-sm ${tab === id ? "bg-accent text-accent-ink shadow-sm" : "text-muted hover:bg-soft hover:text-ink"}`}>
                {id === "nails" ? <HandIcon size={17} /> : <ScissorsIcon size={17} />}{t[id]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:px-7 sm:pt-5">
        {tab === "nails" && <NailExample key={exampleKey} greek={greek} />}
        <div id="try-on-panel-nails" hidden={tab !== "nails"} role="tabpanel" aria-labelledby="try-on-tab-nails">
          <NailTryOn cfg={cfg} visible={tab === "nails"} />
        </div>
        <div id="try-on-panel-hair" hidden={tab !== "hair"} role="tabpanel" aria-labelledby="try-on-tab-hair">
          <HairTryOn hairServices={hairServices} initialSettings={gridSettings} visible={tab === "hair"} />
        </div>
      </div>
    </div>
  );
}
