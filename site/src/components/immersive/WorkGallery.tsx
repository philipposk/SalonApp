"use client";
/* eslint-disable @next/next/no-img-element */
import type { HomeRotationSpeed } from "@/lib/homePresentation";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/Icons";
import { WorkRing, type WorkItem } from "./WorkRing";
import { WorkLightbox } from "./WorkLightbox";
import { playableWork, workLabel, workStill, WorkPlayMark, InlineWorkVideo } from "./workItem";

type Layout = "wheel" | "grid" | "filmstrip";
type Props = {
  items: WorkItem[]; alt: string; by: string; lang: string; layout?: Layout;
  recoverVideoPosters?: boolean; fullPhoto?: boolean; defaultHref?: string; openUncreditedPhoto?: boolean; physicalWheel?: boolean; inlineVideos?: boolean; frontVideoSlots?: number; rotationSpeed?: HomeRotationSpeed;
};

type GalleryProps = Props & { onOpen: (index: number, opener: HTMLElement) => void };

export function WorkGallery(props: Props) {
  const { layout, alt, by, lang } = props;
  const items = playableWork(props.items);
  const [selected, setSelected] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (!items.length) return null;
  const viewerItems = props.inlineVideos ? items.filter((item) => item.kind !== "video") : items;
  const gallery = { ...props, items, onOpen: (index: number, trigger: HTMLElement) => {
    if (props.inlineVideos && items[index]?.kind === "video") return;
    opener.current = trigger;
    setSelected(viewerItems.indexOf(items[index]));
  } };
  return <>
    {layout === "grid" ? <PhotoGrid {...gallery} />
      : layout === "filmstrip" ? <Filmstrip {...gallery} />
      : <WorkRing {...gallery} paused={selected !== null} />}
    {selected !== null && <WorkLightbox items={viewerItems} index={selected % viewerItems.length} alt={alt} by={by} lang={lang}
      opener={opener.current} onClose={() => setSelected(null)}
      onStep={(direction) => setSelected((value) => ((value ?? 0) + direction + viewerItems.length) % viewerItems.length)} />}
  </>;
}

function PhotoLink({ item, props, position }: { item: WorkItem; props: GalleryProps; position: number }) {
  const { items, onOpen } = props;
  const still = workStill(item);
  if (props.inlineVideos && item.kind === "video") return <InlineWorkVideo item={item} label={workLabel(item, props, position, items.length)} />;
  return <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen(position, event.currentTarget)}
    className="group relative block w-full overflow-hidden rounded-xl border border-line bg-surface sk-photo focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    aria-label={workLabel(item, props, position, items.length)}>
    {props.recoverVideoPosters && item.kind === "video" ? <GalleryVideoCover item={item} />
      : still ? <img src={still} alt="" draggable={false} loading="lazy" decoding="async" className={props.fullPhoto ? "aspect-[4/5] w-full object-contain" : "aspect-[4/5] w-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]"} />
      : <span aria-hidden="true" className="block aspect-[4/5] w-full bg-gradient-to-br from-soft to-surface" />}
    {item.kind === "video" && <WorkPlayMark />}
  </button>;
}

// A failed cover is not a failed reel. Decode a real frame only when that card
// approaches the viewport; never fetch a strip of entire videos to paint thumbnails.
function GalleryVideoCover({ item }: {item: WorkItem}) {
  const box = useRef<HTMLSpanElement>(null);
  const [missing, setMissing] = useState(!workStill(item));
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!missing || !box.current) return;
    if (typeof IntersectionObserver !== "function") { setNear(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); observer.disconnect(); }
    }, { rootMargin: "80px" });
    observer.observe(box.current); return () => observer.disconnect();
  }, [missing]);
  return <span aria-hidden="true" ref={box} className="block aspect-[4/5] w-full overflow-hidden bg-gradient-to-br from-soft to-surface">
    {!missing ? <img src={workStill(item)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" onError={() => setMissing(true)} />
      : near && !failed ? <video data-cover-fallback="" muted playsInline preload="metadata" tabIndex={-1}
        src={item.src + "#t=0.1"} onError={() => setFailed(true)} className="pointer-events-none h-full w-full object-cover" /> : null}
  </span>;
}

function PhotoGrid(props: GalleryProps) {
  const [shown, setShown] = useState(12);
  return <div data-gallery-layout="grid" className="mt-8">
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={props.alt}>
      {props.items.slice(0, shown).map((item, position) => <li key={position}><PhotoLink item={item} props={props} position={position} /></li>)}
    </ul>
    {shown < props.items.length && <div className="mt-5 text-center"><button type="button" className="btn-ghost" onClick={() => setShown(shown + 12)}>{props.lang === "el" ? "Περισσότερες φωτογραφίες" : "More photos"}</button></div>}
  </div>;
}

function Filmstrip(props: GalleryProps) {
  const strip = useRef<HTMLUListElement>(null);
  const id = useId();
  const el = props.lang === "el";
  function step(direction: number) {
    const element = strip.current;
    const first = element?.firstElementChild;
    if (!element || !first) return;
    element.scrollBy({ left: direction * (first.getBoundingClientRect().width + 12), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <div data-gallery-layout="filmstrip" className="relative mt-8 min-w-0">
    <ul ref={strip} id={id} aria-label={props.alt} className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3">
      {props.items.map((item, position) => <li key={position} className="w-[66%] flex-none snap-start sm:w-[42%] md:w-[35%] lg:w-[27%]"><PhotoLink item={item} props={props} position={position} /></li>)}
    </ul>
    {props.items.length > 1 && <div className={`mt-2 flex justify-center gap-4 ${props.inlineVideos ? "home-gallery-controls" : ""}`}>
      <button type="button" aria-controls={id} aria-label={el ? "Προηγούμενη φωτογραφία" : "Previous photo"} onClick={() => step(-1)} className="grid size-11 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeftIcon size={18} /></button>
      <button type="button" aria-controls={id} aria-label={el ? "Επόμενη φωτογραφία" : "Next photo"} onClick={() => step(1)} className="grid size-11 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowRightIcon size={18} /></button>
    </div>}
  </div>;
}
