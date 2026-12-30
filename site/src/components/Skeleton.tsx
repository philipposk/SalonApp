"use client";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { useLang } from "./Lang";

// Grey shapes in the layout of what is coming, so nobody looks at an empty background on slow internet.
// They are part of every page's own code: they show the moment a link is tapped, with nothing to download.
// (Next's loading.tsx is not used on purpose: it would send every first visit as placeholders first,
// also to search engines and assistants, and would answer 200 for a page that doesn't exist.)
const Sk = ({ className = "" }: { className?: string }) => <span aria-hidden className={`sk block ${className}`} />;
const many = (n: number, f: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => f(i));

type Shape = "home" | "book" | "tryon" | "about" | "prices" | "grid" | "admin" | "text";
export function shapeOf(path: string): Shape {
  if (path === "/") return "home";
  if (path === "/book") return "book";
  if (path.startsWith("/try-on")) return "tryon";
  if (path === "/about" || path.startsWith("/team")) return "about";
  if (path === "/services") return "prices";
  if (path === "/shop") return "grid";
  if (/^\/(admin|staff|desk)/.test(path)) return "admin";
  return "text";
}

const Arches = () => <div className="flex items-end justify-center gap-3 overflow-hidden py-3">{many(3, (i) => <Sk key={i} className={`arch aspect-[3/4] shrink-0 ${i === 1 ? "w-[43vw] max-w-64" : "w-[35vw] max-w-52"}`} />)}</div>;
const Row = () => <div className="card flex items-start gap-4 p-5"><Sk className="h-6 w-6 shrink-0 !rounded-full" /><div className="flex-1 space-y-3"><Sk className="h-4 w-3/5" /><Sk className="h-3 w-11/12" /></div><Sk className="h-4 w-8" /></div>;

export function PageShapes({ shape }: { shape: Shape }) {
  if (shape === "home") return <div className="pt-1"><Arches /><Sk className="mx-auto my-4 h-14 w-48 !rounded-full" /><Arches /></div>;
  if (shape === "book") return (
    <div className="container-x pt-6">
      <div className="mb-6 flex gap-2"><Sk className="h-11 w-28 !rounded-full" />{many(3, (i) => <Sk key={i} className="h-11 w-11 !rounded-full" />)}</div>
      <div className="flex gap-2 overflow-hidden">{many(4, (i) => <Sk key={i} className="h-11 w-24 shrink-0 !rounded-full" />)}</div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">{many(6, (i) => <Row key={i} />)}</div>
    </div>
  );
  if (shape === "tryon") return (
    <div className="container-x pt-8">
      <Sk className="mx-auto h-12 w-64 max-w-full !rounded-full" />
      <Sk className="mx-auto mt-6 aspect-square w-full max-w-[25rem]" />
      <div className="mx-auto mt-5 flex max-w-[25rem] justify-between">{many(6, (i) => <Sk key={i} className="h-11 w-11 !rounded-full" />)}</div>
    </div>
  );
  if (shape === "about") return (
    <div className="container-x pt-12">
      <Sk className="h-10 w-3/5 max-w-sm" />
      <div className="mt-6 max-w-lg space-y-3">{many(4, (i) => <Sk key={i} className={`h-4 ${i === 3 ? "w-1/2" : "w-full"}`} />)}</div>
      <div className="mt-8 grid max-w-2xl grid-cols-2 gap-3"><Sk className="aspect-video" /><Sk className="aspect-video" /></div>
      <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{many(4, (i) => <div key={i} className="card flex min-h-20 items-center gap-3 px-4 py-4"><Sk className="h-12 w-12 shrink-0 !rounded-full" /><div className="flex-1 space-y-2"><Sk className="h-4 w-1/2" /><Sk className="h-3 w-3/4" /></div></div>)}</div>
    </div>
  );
  if (shape === "prices") return (
    <div className="container-x pt-20"><Sk className="mx-auto h-10 w-56" />
      <div className="mt-12 space-y-6">{many(7, (i) => <div key={i} className="flex justify-between gap-6"><div className="flex-1 space-y-2"><Sk className="h-4 w-1/2" /><Sk className="h-3 w-4/5" /></div><Sk className="h-5 w-10" /></div>)}</div>
    </div>
  );
  if (shape === "grid") return <div className="container-x pt-12"><Sk className="h-10 w-48" /><div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">{many(6, (i) => <div key={i} className="space-y-3"><Sk className="aspect-square" /><Sk className="h-4 w-2/3" /></div>)}</div></div>;
  if (shape === "admin") return (
    <div className="container-x pt-8">
      <div className="flex gap-2 overflow-hidden">{many(4, (i) => <Sk key={i} className="h-11 w-24 shrink-0 !rounded-full" />)}</div>
      <div className="mt-6 space-y-3">{many(5, (i) => <Row key={i} />)}</div>
    </div>
  );
  return (
    <div className="container-x pt-12"><Sk className="h-9 w-2/3 max-w-sm" />
      <div className="mt-8 max-w-xl space-y-3">{many(3, (i) => <Sk key={i} className={`h-4 ${i === 2 ? "w-3/5" : "w-full"}`} />)}</div>
      <div className="mt-8 max-w-xl space-y-3"><Sk className="h-28" /><Sk className="h-28" /></div>
    </div>
  );
}

/** Stands in for a whole page part that is still loading. */
export function PageSkeleton({ shape }: { shape: Shape }) {
  const el = useLang() === "el";
  return <div role="status"><span className="sr-only">{el ? "Φόρτωση…" : "Loading…"}</span><PageShapes shape={shape} /></div>;
}

/** Stands in for a list or a card inside a page. The words are for screen readers. */
export function LoadingRows({ label, rows = 3, className = "" }: { label: string; rows?: number; className?: string }) {
  return <div role="status" className={`w-full space-y-3 ${className}`}><span className="sr-only">{label}</span>{many(rows, (i) => <Row key={i} />)}</div>;
}

const GO = "emily-page-coming";
/** For buttons that change page by code: call it just before router.push. */
export const pageComing = (to: string) => window.dispatchEvent(new CustomEvent(GO, { detail: to }));

/** From the tap on a link until the next page is there, the next page's shapes take the old page's place (menus and background stay). */
export function NextPage() {
  const path = usePathname() || "/";
  const [next, setNext] = useState<{ from: string; to: string; top: number } | null>(null);
  useEffect(() => {
    const show = (to: string) => { const from = location.pathname; if (to !== from) setNext({ from, to, top: document.querySelector("header")?.offsetHeight ?? 0 }); };
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      // A link that opens a window on this page (a technician's profile) goes nowhere.
      if (!a?.href || a.getAttribute("aria-haspopup") === "dialog" || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      const to = new URL(a.href);
      // Files and downloads (/api, .ics) leave the page where it is.
      if (to.origin === location.origin && !/^\/api\/|\.[a-z0-9]+$/i.test(to.pathname)) show(to.pathname);
    };
    const go = (e: Event) => show((e as CustomEvent<string>).detail);
    const stop = () => setNext(null);
    document.addEventListener("click", click); window.addEventListener(GO, go);
    window.addEventListener("popstate", stop); window.addEventListener("pageshow", stop);
    return () => { document.removeEventListener("click", click); window.removeEventListener(GO, go); window.removeEventListener("popstate", stop); window.removeEventListener("pageshow", stop); };
  }, []);
  useEffect(() => {
    if (!next) return;
    // The page came, or it isn't coming: never leave anyone behind the shapes.
    if (next.from !== path) { setNext(null); return; }
    const id = setTimeout(() => setNext(null), 20_000);
    return () => clearTimeout(id);
  }, [next, path]);
  const coming = !!next && next.from === path;
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("page-coming", coming);
    return () => document.documentElement.classList.remove("page-coming");
  }, [coming]);
  if (!coming) return null;
  return <div className="sk-page" style={{ paddingTop: next.top }}><PageSkeleton shape={shapeOf(next.to)} /></div>;
}
