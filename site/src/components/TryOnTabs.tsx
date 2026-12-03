"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NailTryOn } from "./NailTryOn";
import { HairTryOn } from "./HairTryOn";
import type { tryOnCfg } from "@/lib/types";
import { CloseIcon, HandIcon, ScissorsIcon } from "./Icons";
import { useLang, useTryOnT } from "./Lang";

const tabs = ["nails", "hair"] as const;
type Tab = typeof tabs[number];

function StudioExample({ tab, greek }: { tab: Tab; greek: boolean }) {
  const hair = tab === "hair";
  const src = hair ? "/studio-hair-example.webp" : "/studio-nails-before-after.webp";
  const secondAfterSrc = hair ? "/studio-hair-auburn-bob.webp" : "/studio-nails-striped-almond.webp";
  const compareLabel = greek ? "Σύγκριση πριν και μετά" : "Compare before and after";
  const alt = hair
    ? (greek ? "Συνθετικό πορτρέτο πριν και μετά από δοκιμή καρέ με AI" : "Synthetic portrait before and after an AI bob preview")
    : (greek ? "Το ίδιο χέρι πριν και μετά την ψηφιακή δοκιμή βυσσινί απόχρωσης" : "The same hand before and after a digital burgundy-polish preview");
  const secondAfterAlt = hair
    ? (greek ? "Το ίδιο καρέ σε φυσικό χάλκινο κόκκινο" : "The same bob in a natural copper-red shade")
    : (greek ? "Το ίδιο χέρι με μακρύτερα βυσσινί νύχια και λεπτές λευκές ρίγες" : "The same hand with longer burgundy nails and fine ivory stripes");
  return <details data-studio-example className="group mx-auto mb-4 w-fit max-w-[25rem] rounded-2xl border border-line bg-surface/75 text-sm open:w-full sm:mb-5">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium marker:content-none [&::-webkit-details-marker]:hidden">
      <span className="sr-only group-open:hidden">{compareLabel}</span>
      <span className="sr-only hidden group-open:block">{greek ? "Κλείσιμο προεπισκόπησης" : "Close preview"}</span>
      <span className="ml-auto flex items-center gap-2" aria-hidden="true">
        <span data-studio-thumbnails className="grid h-7 w-[5.25rem] grid-cols-3 overflow-hidden rounded ring-1 ring-line group-open:hidden">
          <img src={src} alt="" width="56" height="28" className="col-span-2 block h-full w-full object-cover" />
          <img src={secondAfterSrc} alt="" width="28" height="28" className="block h-full w-full object-cover" />
        </span>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-muted group-open:hidden">
          <path d="M12 3h5v5m0-5-5 5M8 17H3v-5m0 5 5-5" />
        </svg>
        <span className="hidden text-muted group-open:block">
          <CloseIcon size={16} />
        </span>
      </span>
    </summary>
    <div className="mx-auto px-3 pb-3">
      <div className="grid grid-cols-3 items-start overflow-hidden rounded-lg">
        <img src={src} alt={alt} width="640" height="320" className="col-span-2 block h-auto w-full" loading="lazy" />
        <img src={secondAfterSrc} alt={secondAfterAlt} width="320" height="320" className="block h-auto w-full" loading="lazy" />
      </div>
      <div className="mt-1.5 grid grid-cols-3 text-center text-xs text-muted">
        <span>{greek ? "Πριν" : "Before"}</span>
        <span>{greek ? "Μετά 1" : "After 1"}</span>
        <span>{greek ? "Μετά 2" : "After 2"}</span>
      </div>
    </div>
  </details>;
}

export function TryOnTabs({ initial, cfg, hairServices, hairMode, liveEnabled }: {
  initial: Tab; cfg: ReturnType<typeof tryOnCfg>; hairServices: string[];
  hairMode: "style" | "colour" | "live"; liveEnabled: boolean;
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
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const example = root.querySelector<HTMLDetailsElement>("details[open]");
      if (example) { example.open = false; example.querySelector("summary")?.focus(); }
      else router.push("/");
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
          <div className="flex items-center gap-3">
            <span className="font-script text-[2rem] leading-none text-accent" aria-hidden>Emily</span>
            <span className="border-l border-line pl-3 text-[11px] font-semibold uppercase tracking-[.15em] text-muted">{studioTitle}</span>
          </div>
          <Link ref={closeRef} href="/" aria-label={greek ? "Κλείσιμο στούντιο" : "Close studio"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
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
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${tab === id ? "bg-accent text-accent-ink shadow-sm" : "text-muted hover:bg-soft hover:text-ink"}`}>
                {id === "nails" ? <HandIcon size={17} /> : <ScissorsIcon size={17} />}{t[id]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:px-7 sm:pt-5">
        <StudioExample key={exampleKey} tab={tab} greek={greek} />
        <div id="try-on-panel-nails" hidden={tab !== "nails"} role="tabpanel" aria-labelledby="try-on-tab-nails">
          <NailTryOn cfg={cfg} visible={tab === "nails"} />
        </div>
        <div id="try-on-panel-hair" hidden={tab !== "hair"} role="tabpanel" aria-labelledby="try-on-tab-hair">
          <HairTryOn hairServices={hairServices} initialMode={hairMode} liveEnabled={liveEnabled} visible={tab === "hair"} />
        </div>
      </div>
    </div>
  );
}
