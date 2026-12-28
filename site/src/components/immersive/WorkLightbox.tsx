"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from "@/components/Icons";
import type { WorkItem } from "./WorkRing";
import { holdInlinePreviews, workStill } from "./workItem";

const control = "grid size-11 shrink-0 place-items-center text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

type Props = {
  items: WorkItem[]; index: number; alt: string; by: string; lang: string;
  onClose: () => void; onStep: (direction: number) => void; opener: HTMLElement | null;
};

export function WorkLightbox({ items, index, alt, by, lang, onClose, onStep, opener }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const el = lang === "el";
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const releaseInline = holdInlinePreviews();
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    closeRef.current?.focus({ preventScroll: true });
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (dialog.open && typeof dialog.close === "function") dialog.close();
      releaseInline();
      document.body.style.overflow = old;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);
  const item = items[index];
  if (!item) return null;
  const isVideo = item.kind === "video";
  const includesVideo = items.some(({ kind }) => kind === "video");
  const close = onClose;
  return <dialog ref={ref} aria-label={alt} onCancel={(event) => { event.preventDefault(); close(); }}
    onKeyDown={(e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (items.length < 2 || (e.target instanceof Element && e.target.closest("video"))) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault(); onStep(e.key === "ArrowLeft" ? -1 : 1);
      }
    }}
    className="fixed inset-0 m-0 h-screen max-h-none w-screen max-w-none overflow-hidden border-0 bg-neutral-950 p-0 text-white backdrop:bg-neutral-950 supports-[height:100dvh]:h-[100dvh]">
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] gap-1 px-2"
      style={{ paddingTop: "max(.5rem, env(safe-area-inset-top))", paddingBottom: "max(.5rem, env(safe-area-inset-bottom))", paddingInline: "max(.5rem, env(safe-area-inset-left), env(safe-area-inset-right))" }}>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={close} className={control} aria-label={el ? "Πίσω στη συλλογή" : "Back to gallery"}><ArrowLeftIcon size={24} /></button>
        <span aria-live="polite" aria-atomic="true" className="sr-only">{index + 1} / {items.length}</span>
        <button type="button" onClick={close} ref={closeRef} className={control} aria-label={isVideo ? el ? "Κλείσιμο βίντεο" : "Close video" : el ? "Κλείσιμο φωτογραφίας" : "Close photo"}><CloseIcon size={26} /></button>
      </div>
      <figure className="relative m-0 grid min-h-0 min-w-0 place-items-center overflow-hidden">
        {isVideo ? <LightboxVideo key={item.src} item={item} label={`${item.title || alt}${el ? ", βίντεο" : ", video"}`} el={el} />
          : <img key={item.src} src={item.src} alt={alt} className="h-full w-full object-contain" draggable={false} />}
      </figure>
      <div className="grid min-h-11 w-full max-w-3xl grid-cols-[auto_1fr_auto] items-center gap-3 self-center justify-self-center px-2 pb-1 text-center">
        {items.length > 1 && <button type="button" onClick={() => onStep(-1)} className={`${control} col-start-1`} aria-label={includesVideo ? el ? "Προηγούμενο" : "Previous item" : el ? "Προηγούμενη φωτογραφία" : "Previous photo"}><ArrowLeftIcon size={26} /></button>}
        {item.by && <span className="col-start-2 row-start-1 min-w-0 break-words text-sm text-white/85">
          {item.slug ? <Link className="inline-flex min-h-11 items-center gap-1 px-2 font-medium hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" href={`/team/${encodeURIComponent(item.slug)}`} onClick={close}>{by} {item.by}</Link> : <>{by} {item.by}</>}
        </span>}
        {items.length > 1 && <button type="button" onClick={() => onStep(1)} className={`${control} col-start-3 row-start-1`} aria-label={includesVideo ? el ? "Επόμενο" : "Next item" : el ? "Επόμενη φωτογραφία" : "Next photo"}><ArrowRightIcon size={26} /></button>}
      </div>
    </div>
  </dialog>;
}

function LightboxVideo({ item, label, el }: { item: WorkItem; label: string; el: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = ref.current;
    // The visitor already pressed play on the card, so start straight away. If the
    // browser refuses sound (e.g. after a slow load), play muted; controls can unmute.
    let open = true;
    video?.play().catch((error: unknown) => {
      if (!open || !(error instanceof DOMException) || error.name !== "NotAllowedError") return;
      video.muted = true;
      video.play().catch(() => {});
    });
    // The keyed player is removed on slide change/close. Pause immediately
    // without clearing its source during React's development effect replay.
    return () => { open = false; video?.pause(); };
  }, []);
  return <>
    <video ref={ref} src={item.src} poster={workStill(item)} aria-label={label}
      className="h-full w-full object-contain" controls playsInline preload="auto" onError={() => setFailed(true)} />
    {failed && <p role="status" className="pointer-events-none absolute inset-x-4 bottom-12 text-center text-sm text-white">
      {el ? "Το βίντεο δεν ήταν διαθέσιμο." : "This video couldn’t play."}
    </p>}
  </>;
}
