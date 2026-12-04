"use client";
/* eslint-disable @next/next/no-img-element */
import { useId, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/Icons";
import { WorkRing, type WorkItem } from "./WorkRing";
import { WorkLightbox } from "./WorkLightbox";
import { playableWork, workLabel, workStill, WorkPlayMark } from "./workItem";

type Layout = "wheel" | "grid" | "filmstrip";
type Props = {
  items: WorkItem[]; alt: string; by: string; lang: string; layout?: Layout;
  defaultHref?: string; openUncreditedPhoto?: boolean; physicalWheel?: boolean;
};

type GalleryProps = Props & { onOpen: (index: number, opener: HTMLElement) => void };

export function WorkGallery(props: Props) {
  const { layout, alt, by, lang } = props;
  const items = playableWork(props.items);
  const [selected, setSelected] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (!items.length) return null;
  const gallery = { ...props, items, onOpen: (index: number, trigger: HTMLElement) => {
    opener.current = trigger;
    setSelected(index);
  } };
  return <>
    {layout === "grid" ? <PhotoGrid {...gallery} />
      : layout === "filmstrip" ? <Filmstrip {...gallery} />
      : <WorkRing {...gallery} paused={selected !== null} />}
    {selected !== null && <WorkLightbox items={items} index={selected % items.length} alt={alt} by={by} lang={lang}
      opener={opener.current} onClose={() => setSelected(null)}
      onStep={(direction) => setSelected((value) => ((value ?? 0) + direction + items.length) % items.length)} />}
  </>;
}

function PhotoLink({ item, props, position }: { item: WorkItem; props: GalleryProps; position: number }) {
  const { items, onOpen } = props;
  const still = workStill(item);
  return <button type="button" aria-haspopup="dialog" onClick={(event) => onOpen(position, event.currentTarget)}
    className="group relative block w-full overflow-hidden rounded-xl border border-line bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    aria-label={workLabel(item, props, position, items.length)}>
    {still ? <img src={still} alt="" draggable={false} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]" />
      : <span aria-hidden="true" className="block aspect-[4/5] w-full bg-gradient-to-br from-soft to-surface" />}
    {item.kind === "video" && <WorkPlayMark />}
  </button>;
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
  return <div data-gallery-layout="filmstrip" className="mt-8 min-w-0">
    <ul ref={strip} id={id} aria-label={props.alt} className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3">
      {props.items.map((item, position) => <li key={position} className="w-[66%] flex-none snap-start sm:w-[42%] md:w-[35%] lg:w-[27%]"><PhotoLink item={item} props={props} position={position} /></li>)}
    </ul>
    {props.items.length > 1 && <div className="mt-2 flex justify-center gap-4">
      <button type="button" aria-controls={id} aria-label={el ? "Προηγούμενη φωτογραφία" : "Previous photo"} onClick={() => step(-1)} className="grid size-11 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeftIcon size={18} /></button>
      <button type="button" aria-controls={id} aria-label={el ? "Επόμενη φωτογραφία" : "Next photo"} onClick={() => step(1)} className="grid size-11 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowRightIcon size={18} /></button>
    </div>}
  </div>;
}

export function SampleWorkDisclosure({ lang }: { lang: string }) {
  const [opened, setOpened] = useState(false);
  const id = useId();
  const label = lang === "el" ? "Δείγματα του σαλονιού, όχι προσωπικές δουλειές." : "Salon examples, not this technician’s work.";
  return <span className="group relative">
    <button type="button" aria-label={label} aria-controls={id} aria-expanded={opened}
      onClick={() => setOpened(!opened)} onKeyDown={(e) => { if (e.key === "Escape") setOpened(false); }}
      className="grid size-11 place-items-center rounded-full text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7.1-6.3-3.3-6.3 3.3 1.2-7.1-5.1-5 7.1-1z" /></svg>
    </button>
    <span id={id} aria-hidden={!opened} className={`absolute bottom-full left-1/2 -translate-x-1/2 z-10 w-48 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink shadow-lg ${opened ? "block" : "hidden group-hover:block"}`}>{label}</span>
  </span>;
}
