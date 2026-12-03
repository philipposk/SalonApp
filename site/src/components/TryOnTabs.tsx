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

function NailExample({ after }: { after: boolean }) {
  // A stylised swatch illustration, not a customer's photo or a tracked result.
  return <svg viewBox="0 0 270 150" className="block h-full w-full" aria-hidden="true">
    <rect width="270" height="150" fill={after ? "#ead7d7" : "#f2e7da"} />
    <g transform="translate(24 -8) rotate(-17 132 122)">
      {[0, 1, 2, 3].map((finger) => {
        const x = 33 + finger * 43; const y = [54, 25, 16, 39][finger];
        return <g key={finger}>
          <rect x={x} y={y} width="38" height="175" rx="19" fill="#c68e79" />
          <rect x={x+2} y={y+2} width="32" height="145" rx="16" fill="#daa38b" />
          <rect x={x+5} y={y+5} width="28" height="39" rx="14" fill={after ? "#781f37" : "#edbda7"} />
          <path d={`M${x+12} ${y+13}v17`} stroke={after ? "#f8bbc8" : "#ffe7d9"} strokeWidth="2.5" strokeLinecap="round" opacity=".56" />
        </g>;
      })}
    </g>
  </svg>;
}

function StudioExample({ tab, greek }: { tab: Tab; greek: boolean }) {
  return <details className="group mx-auto mb-4 w-full max-w-[25rem] rounded-2xl border border-line bg-surface/75 text-sm sm:mb-5">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium marker:content-none [&::-webkit-details-marker]:hidden">
      <span>{greek ? "Παράδειγμα" : "Example"}</span>
      <span className="ml-auto flex items-center gap-2" aria-hidden="true">
        <span className="block h-7 w-14 overflow-hidden rounded border border-line">
          {tab === "hair" ? <img src="/studio-hair-example.webp" alt="" width="56" height="28" className="block h-full w-full object-cover" />
            : <span className="grid h-full grid-cols-2"><NailExample after={false} /><NailExample after /></span>}
        </span>
        <span className="text-muted transition-transform group-open:rotate-45">+</span>
      </span>
    </summary>
    <div className="mx-auto max-w-[16rem] px-3 pb-3">
      {tab === "hair" ? (
        <img src="/studio-hair-example.webp" alt={greek ? "Συνθετικό πορτρέτο πριν και μετά από δοκιμή καρέ με AI" : "Synthetic portrait before and after an AI bob preview"} width="640" height="320" className="block h-auto w-full rounded-lg" loading="lazy" />
      ) : (
        <div className="grid grid-cols-2 gap-1 overflow-hidden rounded-lg" role="img" aria-label={greek ? "Εικονογράφηση: φυσικά νύχια και βυσσινί απόχρωση" : "Illustration of bare nails and a burgundy finish"}>
          <NailExample after={false} /><NailExample after />
        </div>
      )}
      <div className="mt-1.5 grid grid-cols-2 text-center text-xs text-muted">
        <span>{greek ? "Πριν" : "Before"}</span><span>{greek ? "Μετά" : "After"}</span>
      </div>
      <p className="mt-1 text-center text-[11px] text-muted">{tab === "hair" ? (greek ? "Δείγμα AI" : "AI sample") : (greek ? "Εικονογράφηση" : "Illustration")}</p>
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
