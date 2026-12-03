"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useRef } from "react";
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import type { Staff } from "@/lib/types";
import { staffTitle } from "@/lib/staff-title";
import { Avatar } from "./Avatar";
import { ArrowLeftIcon, CloseIcon } from "./Icons";
import { SampleWorkDisclosure } from "./immersive/WorkGallery";
import { useGreekAddress, useLang } from "./Lang";

type PublicProfile = Pick<Staff, "name" | "title" | "slug" | "photo_url" | "bio" | "specialties" | "gallery">;
type Props = {
  person: PublicProfile;
  children: ReactNode;
  className: string;
  onChoose?: () => void;
  inspiration?: string[];
};

export function StaffProfilePreview({ person, children, className, onChoose, inspiration = [] }: Props) {
  const greek = useLang() === "el";
  const plural = useGreekAddress() === "plural";
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const restoreOverflow = useRef<string | null>(null);
  const motion = useRef<{ id: number; x: number; y: number } | null>(null);
  const backdropDown = useRef(false);
  const fullProfile = `/team/${encodeURIComponent(person.slug)}`;
  const nameLabel = greek ? `Προφίλ: ${person.name}` : `Profile: ${person.name}`;
  const ownWork = person.gallery.length > 0;
  const visibleWork = (ownWork ? person.gallery : inspiration).slice(0, 6);

  function releaseScroll() {
    if (restoreOverflow.current !== null) {
      document.body.style.overflow = restoreOverflow.current;
      restoreOverflow.current = null;
    }
  }

  useEffect(() => releaseScroll, []);

  function open(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const dialog = dialogRef.current;
    if (!dialog || typeof dialog.showModal !== "function" || dialog.open) return;
    dialog.showModal();
    event.preventDefault(); // keep normal link behavior when opening the preview wasn't possible
    triggerRef.current = event.currentTarget;
    restoreOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
  }

  function close() { dialogRef.current?.close(); }

  function onClose() {
    releaseScroll();
    motion.current = null;
    backdropDown.current = false;
    triggerRef.current?.focus({ preventScroll: true });
    triggerRef.current = null;
  }

  function outside(event: MouseEvent<HTMLDialogElement> | PointerEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  }

  function gestureStart(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch" || !event.isPrimary || event.clientX < 24 || (event.target as Element).closest("a, button")) return;
    motion.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function gestureEnd(event: PointerEvent<HTMLElement>) {
    const start = motion.current;
    motion.current = null;
    if (!start || start.id !== event.pointerId) return;
    const x = event.clientX - start.x, y = Math.abs(event.clientY - start.y);
    // Only the header accepts a deliberate rightward swipe, never the photo/scroll area or native edge.
    if (x >= 96 && x > y * 2.4 && y <= 34) close();
  }

  return <>
    <a href={fullProfile} aria-label={nameLabel} aria-haspopup="dialog" className={className} onClick={open}>{children}</a>
    <dialog ref={dialogRef} aria-labelledby={headingId} onClose={onClose}
      onPointerDown={(event) => { backdropDown.current = outside(event); }}
      onClick={(event) => { if (backdropDown.current && outside(event)) close(); backdropDown.current = false; }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[calc(100dvh-max(1rem,env(safe-area-inset-top)))] w-full max-w-none overscroll-contain overflow-y-auto rounded-t-[1.65rem] border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50 sm:inset-0 sm:m-auto sm:max-h-[85dvh] sm:w-[min(34rem,calc(100vw-2rem))] sm:rounded-[1.65rem]">
      <header className="sticky top-0 z-10 grid min-h-16 touch-pan-y grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur-md"
        onPointerDown={gestureStart} onPointerUp={gestureEnd} onPointerCancel={() => { motion.current = null; }}>
        <button type="button" onClick={close} aria-label={greek ? "Πίσω" : "Back"}
          className="grid size-11 place-items-center rounded-lg hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <ArrowLeftIcon size={20} />
        </button>
        <h2 id={headingId} className="min-w-0 truncate text-center font-serif text-2xl">{person.name}</h2>
        <button ref={closeRef} type="button" onClick={close} aria-label={greek ? "Κλείσιμο προφίλ" : "Close profile"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <CloseIcon size={20} />
        </button>
      </header>
      <div className="space-y-5 px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-7">
        <div className="flex items-center gap-4">
          <Avatar name={person.name} src={person.photo_url} size={72} illustrated seed={person.slug} decorative />
          <div className="min-w-0">
            <p className="font-medium">{staffTitle(person.title, greek ? "el" : "en")}</p>
          </div>
        </div>
        {person.bio?.trim() && <p className="break-words text-sm leading-relaxed text-muted">{person.bio}</p>}
        {person.specialties.length > 0 && <ul className="flex flex-wrap gap-2">{person.specialties.map((label, index) => <li key={index} className="chip">{label}</li>)}</ul>}
        {visibleWork.length > 0 && <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visibleWork.map((src, index) => <img src={src} key={`${src}-${index}`}
              alt={ownWork ? (greek ? `Δουλειά: ${person.name}` : `Work by ${person.name}`) : (greek ? "Δουλειά του σαλονιού" : "Work from the salon")}
              loading="lazy" className="aspect-square w-full rounded-xl bg-soft object-cover" />)}
          </div>
          {!ownWork && <div className="flex justify-center"><SampleWorkDisclosure lang={greek ? "el" : "en"} /></div>}
        </div>}
      </div>
      <div className="border-t border-line px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7">
        {onChoose ? <button type="button" className="btn-primary min-h-11 w-full justify-center" onClick={() => { close(); onChoose(); }}>
          {greek ? (plural ? "Επιλέξτε" : "Επίλεξε") : "Choose"}
        </button> : <a className="btn-ghost min-h-11 w-full justify-center" href={fullProfile}>{greek ? "Πλήρες προφίλ" : "Full profile"}</a>}
      </div>
    </dialog>
  </>;
}
