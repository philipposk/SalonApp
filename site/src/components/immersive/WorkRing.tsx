"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useRef, useState } from "react";
import { claimInlinePreview, inlinePreviewAllowed, isPreviewOwner, playableWork, releaseInlinePreview, workLabel, workStill, WorkPlayMark, InlineWorkVideo, homeClipPosition, type WorkItem } from "./workItem";
import { slowInternet } from "@/lib/network";
import { resolveHomeRotation, type HomeRotationSpeed } from "@/lib/homePresentation";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/Icons";

export type { WorkItem } from "./workItem";
type Props = { items: WorkItem[]; alt: string; by: string; lang: string; onOpen: (index: number, opener: HTMLElement) => void; paused?: boolean; physicalWheel?: boolean; inlineVideos?: boolean; frontVideoSlots?: number; rotationSpeed?: HomeRotationSpeed };
const initiallyWarm = (i: number, slots: number) => Math.min(i, slots - i) <= 2;
// Controls remain available to keyboard and assistive-technology users without
// a visible toolbar beneath the salon's homepage galleries.
const homeControls = "home-gallery-controls";
function openingClip(items: WorkItem[], count: number) {
  const firstStill = items.findIndex((item) => item.kind !== "video");
  const leadingClips = firstStill < 0 ? items.length : firstStill;
  return Math.min(Math.floor(Math.max(0, leadingClips - 1) / 2), Math.floor(count / 2));
}

// The salon's work. Without motion it is the plain photo wall; with motion the same
// photos stand on a slowly turning ring that can be dragged, swiped or stepped through.
export function WorkRing(props: Props) {
  const items = playableWork(props.items);
  const [ring, setRing] = useState(false);
  const canUseRing = items.length >= 8 || (!!props.physicalWheel && items.length >= 2);
  useEffect(() => { setRing(document.documentElement.classList.contains("fx") && canUseRing); }, [canUseRing]);
  if (!items.length) return null;
  if (ring && canUseRing) return <Ring {...props} items={items} />;
  if (props.inlineVideos || items.length < 8) return <CompactRing {...props} items={items} />;
  return <Wall {...props} items={items} />;
}

// Preserve the familiar arched cards even when there aren't enough photos for
// the 3D ring. At most three real neighbours; no duplicated cards or idle loop.
function CompactRing({ items, alt, by, lang, onOpen, paused = false, inlineVideos = false, frontVideoSlots = 5 }: Props) {
  const [index, setIndex] = useState(() => inlineVideos ? openingClip(items, frontVideoSlots) : 0);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const keyFocus = useRef(false);
  const center = useRef<HTMLButtonElement>(null);
  const compact = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState(false);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const element = compact.current;
    if (!inlineVideos || !element) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const sync = () => setAuto(!motion.matches && !connection?.saveData);
    sync();
    motion.addEventListener("change", sync);
    connection?.addEventListener("change", sync);
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting && entry.intersectionRatio > .35);
    }, { threshold: [.35001] });
    observer.observe(element);
    return () => {
      motion.removeEventListener("change", sync);
      connection?.removeEventListener("change", sync);
      observer.disconnect();
    };
  }, [inlineVideos]);
  const ringId = useId();
  const count = items.length, active = Math.min(index, count - 1);
  const el = lang === "el";
  const previous = el ? "Προηγούμενη φωτογραφία" : "Previous photo";
  const next = el ? "Επόμενη φωτογραφία" : "Next photo";
  const wrap = count >= 3;
  const canStep = (by: number) => count > 1 && (wrap || (active + by >= 0 && active + by < count));
  function step(by: number, focus = false) {
    if (paused || !canStep(by)) return;
    keyFocus.current = focus;
    setIndex((active + by + count) % count);
  }
  useEffect(() => {
    if (keyFocus.current) {
      keyFocus.current = false;
      center.current?.focus({ preventScroll: true });
    }
  }, [active]);
  const arrowClass = "grid size-11 place-items-center text-ink transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30";
  return <div data-gallery-layout="compact-wheel" className="portfolio-wheel-clip relative mx-auto mt-2 w-full min-w-0 max-w-full sm:mt-4">
    <div ref={compact} id={ringId} role="group" aria-roledescription={count > 1 ? (el ? "καρουζέλ" : "carousel") : undefined} aria-label={alt}
      className={`fx-ring [--card:clamp(8.25rem,43vw,16rem)] ${count === 1 ? "!cursor-default" : ""}`}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLVideoElement) return; // Native player arrows seek; the gallery arrows remain available.
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (count < 2) return;
        event.preventDefault(); step(event.key === "ArrowLeft" ? -1 : 1, true);
      }}
      onPointerDown={(event) => {
        suppressClick.current = false;
        if (count < 2 || paused || !event.isPrimary || event.button !== 0) return;
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerCancel={() => { gesture.current = null; }}
      onPointerUp={(event) => {
        const start = gesture.current;
        gesture.current = null;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x, dy = Math.abs(event.clientY - start.y);
        if (Math.abs(dx) < 38 || Math.abs(dx) <= dy * 1.65) return;
        suppressClick.current = true;
        step(dx < 0 ? 1 : -1);
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current || event.detail === 0) return;
        event.preventDefault(); event.stopPropagation(); suppressClick.current = false;
      }}>
      <div className="fx-ring-stage !will-change-auto">
        {items.map((item, i) => {
          let offset = i - active;
          if (wrap && offset > count / 2) offset -= count;
          if (wrap && offset < -count / 2) offset += count;
          if (Math.abs(offset) > 1) return null;
          const still = workStill(item);
          if (inlineVideos && item.kind === "video" && offset === 0) return <div key={i} className="fx-ring-card" style={{ zIndex: 2 }}>
            {auto ? inView && !paused
              ? <HomepageClip key={item.src} item={item} poster={still} />
              : still && <img src={still} alt="" draggable={false} style={{ objectPosition: homeClipPosition(item) }} />
              : <InlineWorkVideo item={item} label={workLabel(item, {alt, by, lang}, i, count)} />}
          </div>;
          return <button key={i} type="button" className="fx-ring-card" aria-haspopup={inlineVideos && item.kind === "video" ? undefined : "dialog"} draggable={false}
            ref={offset === 0 ? center : undefined}
            aria-label={workLabel(item, { alt, by, lang }, i, count)}
            onClick={(event) => inlineVideos && item.kind === "video" ? step(offset) : onOpen(i, event.currentTarget)}
            style={offset === 0 ? { zIndex: 2 } : {
              zIndex: 1, opacity: .83, transform: `translateX(${offset * 66}%) translateY(11%) rotateY(${offset * -14}deg) scale(.83)`,
            }}>
            {still && <img src={still} alt="" draggable={false} loading="lazy" decoding="async" style={{ objectPosition: inlineVideos ? homeClipPosition(item) : undefined }} />}
            {item.kind === "video" && !inlineVideos && <WorkPlayMark />}
          </button>;
        })}
      </div>
    </div>
    {count > 1 && <>
      <span className="sr-only" aria-live="polite">{active + 1}/{count}</span>
      <div className={`flex items-center justify-center gap-5 ${inlineVideos ? homeControls : ""}`}>
        <button type="button" aria-controls={ringId} aria-label={previous} disabled={!canStep(-1)} onClick={() => step(-1)} className={arrowClass}><ArrowLeftIcon size={18} /></button>
        <button type="button" aria-controls={ringId} aria-label={next} disabled={!canStep(1)} onClick={() => step(1)} className={arrowClass}><ArrowRightIcon size={18} /></button>
      </div>
    </>}
  </div>;
}

function Wall({ items, alt, by, lang, onOpen, inlineVideos = false }: Props) {
  const [shown, setShown] = useState(24);
  return (
    <>
    <div className="mt-12 columns-2 gap-3 sm:columns-3 lg:columns-4">
      {items.slice(0, shown).map((g, i) => {
        const still = workStill(g);
        if (inlineVideos && g.kind === "video") return <div key={i} className="mb-3 break-inside-avoid"><InlineWorkVideo item={g} label={workLabel(g, {alt, by, lang}, i, items.length)} /></div>;
        return (
        <button key={i} type="button" aria-haspopup="dialog" onClick={(event) => onOpen(i, event.currentTarget)} className="group relative mb-3 block w-full overflow-hidden rounded-2xl">
          {still ? <img src={still} alt="" className="w-full transition duration-500 group-hover:scale-105" loading="lazy" />
            : <span aria-hidden="true" className="block aspect-[4/5] w-full bg-gradient-to-br from-soft to-surface" />}
          {g.kind === "video" && <WorkPlayMark />}
          <span className="sr-only">{workLabel(g, { alt, by, lang }, i, items.length)}</span>
        </button>
      );})}
    </div>
    {shown < items.length && (
      <div className="mt-6 text-center"><button type="button" onClick={() => setShown(shown + 24)} className="btn-ghost">{lang === "el" ? "Περισσότερες φωτογραφίες" : "More photos"}</button></div>
    )}
    </>
  );
}

function HomepageClip({ item, poster }: { item: WorkItem; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const clip = ref.current;
    // The clips are 1 to 6 MB each. On a weak connection their cover photo stays instead.
    if (!clip || slowInternet()) return;
    let disposed = false, inFlight = false, needsGesture = false;
    const showFrame = () => {
      if (!disposed && !clip.paused && clip.readyState >= 2 && clip.currentTime > 0) setStarted(true);
    };
    const showCover = () => { if (!disposed) setStarted(false); };
    const start = (fromGesture = false) => {
      if (disposed || document.hidden || inFlight || (!fromGesture && needsGesture) || !clip.paused || clip.error) return;
      clip.muted = true;
      inFlight = true;
      void clip.play().then(() => { needsGesture = false; }, (error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError") needsGesture = true;
        showCover();
      }).finally(() => { inFlight = false; });
    };
    const resume = () => start();
    const onGesture = (event: Event) => { if (event.isTrusted && needsGesture) start(true); };
    clip.addEventListener("timeupdate", showFrame);
    clip.addEventListener("playing", showFrame);
    clip.addEventListener("pause", showCover);
    clip.addEventListener("error", showCover);
    clip.addEventListener("canplay", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("click", onGesture, true);
    // An autoplay attribute can paint a native play button on iOS before the
    // first frame, even without controls. Ask for muted inline playback in JS
    // and keep the native element invisible until advancing frames exist.
    clip.defaultMuted = true;
    clip.muted = true;
    clip.playsInline = true;
    clip.src = item.src;
    start();
    return () => {
      disposed = true;
      clip.removeEventListener("timeupdate", showFrame);
      clip.removeEventListener("playing", showFrame);
      clip.removeEventListener("pause", showCover);
      clip.removeEventListener("error", showCover);
      clip.removeEventListener("canplay", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("click", onGesture, true);
      clip.pause();
    };
  }, [item.src]);
  return <span aria-hidden="true" className="pointer-events-none absolute inset-[5px] z-[1] overflow-hidden rounded-t-[999px] rounded-b-[.85rem]">
    {poster && !started && <img src={poster} alt="" draggable={false} style={{ objectPosition: homeClipPosition(item) }} />}
    <video ref={ref} muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback tabIndex={-1}
      data-home-video-ready={started ? "true" : "false"}
      style={{ objectPosition: homeClipPosition(item), opacity: started ? 1 : 0 }}
      className="home-inline-clip absolute inset-0 h-full w-full object-cover" />
  </span>;
}

function Ring({ items, alt, by, lang, onOpen, paused = false, inlineVideos = false, frontVideoSlots = 5, rotationSpeed = "normal" }: Props) {
  const portfolio = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const rotationButton = useRef<HTMLButtonElement>(null);
  const [rotationPaused, setRotationPaused] = useState(false);
  const rotationHold = useRef(false);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const hold = useRef(false);
  const media = useRef(items);
  media.current = items;
  const owner = useRef(Symbol("video preview"));
  const inlineVideo = useRef<HTMLVideoElement>(null);
  const [front, setFront] = useState<{ slot: number; index: number }[]>([]);
  const [centred, setCentred] = useState<{ slot: number; index: number } | null>(null);
  function stopPreview() {
    const video = inlineVideo.current;
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    releaseInlinePreview(owner.current);
    setCentred(null);
  }
  const syncPreview = useRef(() => {});
  useEffect(() => {
    hold.current = paused;
    syncPreview.current();
  }, [paused]);
  const api = useRef<{ step: (d: number) => void; centerSlot: (slot: number) => void }>({ step: () => {}, centerSlot: () => {} });
  const ringId = useId();
  // The ring has a fixed number of cards; with more photos than cards, each card swaps to the
  // next photo while it is turned away, so any number of photos fit on a ring of the same size.
  const n = items.length, slots = Math.max(8, Math.min(n, 16)), stepDeg = 360 / slots;
  const start = inlineVideos ? openingClip(items, frontVideoSlots) : 0;
  const mod = (v: number) => ((v % n) + n) % n;
  const [frame, setFrame] = useState(() => Array.from({ length: slots }, (_, idx) => ({ idx, warm: initiallyWarm(idx, slots) })));
  const wanted = useRef(frame);
  const [painted, setPainted] = useState<({ idx: number; src: string } | undefined)[]>([]);
  const el = lang === "el";

  useEffect(() => {
    const w = wrap.current, st = stage.current;
    if (!w || !st) return;
    let angle = -start * stepDeg, vel = 0, target: number | null = null, radius = 600, cardW = 220, raf = 0, visible = false;
    let mostlyVisible = false, previousCandidate = "";
    let previousFront = "";
    const planned = Array.from({ length: slots }, (_, idx) => ({ idx, warm: initiallyWarm(idx, slots) }));
    let dragging = false, moved = false, downX = 0, lastX = 0, lastT = 0, lastScroll = window.scrollY;
    let automaticTarget = false, automaticEase = 300, idleSince: number | null = null, lastFrame = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hoverCapability = window.matchMedia("(any-hover: hover)");
    const resetIdle = () => { idleSince = null; };
    let openingWait: number | null = null;
    let openingSettled = false;
    const visibilityChanged = () => { resetIdle(); updatePreview(); };

    const projection = (i: number) => {
      const raw = i * stepDeg + angle, lap = -Math.round(raw / 360);
      return { idx: mod(i + lap * slots), distance: Math.abs(raw + lap * 360) };
    };
    const updatePreview = () => {
      if (inlineVideos) {
        const next: { slot: number; index: number }[] = [];
        if (mostlyVisible && !document.hidden && !hold.current) {
          const seen = new Set<number>();
          const nearest = planned.map((_, slot) => ({ slot, ...projection(slot) })).sort((a, b) => a.distance - b.distance || a.slot - b.slot);
          for (const { slot, idx } of nearest) {
            if (seen.has(idx)) continue;
            seen.add(idx);
            if (media.current[idx]?.kind === "video") next.push({ slot, index: idx });
            if (seen.size === frontVideoSlots) break;
          }
        }
        next.sort((a, b) => a.slot - b.slot);
        const key = next.map(({ slot, index }) => `${slot}:${index}`).join(",");
        if (key !== previousFront) { previousFront = key; setFront(next); }
        return;
      }
      let candidate: { slot: number; index: number; src: string } | null = null;
      if (mostlyVisible && !document.hidden && !hold.current && inlinePreviewAllowed() && !dragging && target === null && Math.abs(vel) <= .02) {
        for (let i = 0; i < slots; i++) {
          const { idx, distance } = projection(i);
          const item = media.current[idx];
          if (distance <= 8 && item?.kind === "video") { candidate = { slot: i, index: idx, src: item.src }; break; }
        }
      }
      const next = candidate ? `${candidate.slot}:${candidate.index}:${candidate.src}` : "";
      if (next === previousCandidate) return;
      previousCandidate = next;
      if (!candidate) { stopPreview(); return; }
      if (claimInlinePreview(owner.current, stopPreview)) setCentred({ slot: candidate.slot, index: candidate.index });
    };
    syncPreview.current = updatePreview;
    const layout = () => {
      const width = w.clientWidth;
      const factor = inlineVideos ? Number.parseFloat(window.getComputedStyle(w).getPropertyValue("--home-gallery-scale")) : 1;
      const scale = Number.isFinite(factor) ? Math.min(1.2, Math.max(.72, factor)) : 1;
      cardW = Math.round(Math.min(260, Math.max(150, width * (width < 640 ? 0.46 : 0.21))) * scale);
      radius = (cardW / 2 / Math.tan(Math.PI / slots)) * 1.14;
      w.style.setProperty("--card", `${cardW}px`);
      w.style.perspective = `${width < 640 ? 760 : 1250}px`;
      cards.current.forEach((c, i) => { if (c) c.style.transform = `rotateY(${i * stepDeg}deg) translateZ(${radius}px)`; });
    };
    let paintedAngle = Number.NaN;
    const paint = () => {
      paintedAngle = angle;
      st.style.transform = `translateZ(${-radius}px) rotateX(-2.5deg) rotateY(${angle}deg)`;
      let changed = false;
      // Fewer than eight photos: preserve Ring's spacing with virtual slots,
      // but never expose two copies of the same photo at once. Keep whichever
      // slot is nearest the center; others cannot be clicked or tabbed to.
      const closest = slots > n ? new Map<number, { i: number; d: number }>() : null;
      if (closest) for (let i = 0; i < slots; i++) {
        const { idx, distance: d } = projection(i);
        const prior = closest.get(idx);
        if (!prior || d < prior.d) closest.set(idx, { i, d });
      }
      for (let i = 0; i < slots; i++) {
        const c = cards.current[i]; if (!c) continue;
        const { idx, distance: d } = projection(i);
        // Load approaching photos before they face the shopper. Native lazy-loading
        // can defer hidden/transformed images until after a 3D card becomes visible.
        const warm = (planned[i].idx === idx && planned[i].warm) || (visible && d <= 145);
        if (planned[i].idx !== idx || planned[i].warm !== warm) {
          planned[i] = { idx, warm };
          changed = true;
        }
        const on = d < 96 && (!closest || closest.get(idx)?.i === i);
        c.style.visibility = on ? "visible" : "hidden";
        if (on) { c.style.opacity = String(0.18 + 0.82 * Math.pow(Math.max(0, Math.cos((d * Math.PI) / 180 * 0.94)), 1.6)); c.style.pointerEvents = d < 62 ? "auto" : "none"; }
      }
      if (changed) {
        wanted.current = planned.slice();
        setFrame(wanted.current);
      }
      updatePreview();
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const gap = Math.min(34, now - lastFrame);
      lastFrame = now;
      if (!visible || hold.current) { resetIdle(); return; }
      const focused = document.activeElement;
      const interactiveFocus = focused !== rotationButton.current && (portfolio.current?.contains(focused) ?? false);
      const canRotate = rotationSpeed !== "off" && inlineVideos && mostlyVisible && !document.hidden && !reduced.matches && !rotationHold.current && !interactiveFocus && !(hoverCapability.matches && w.matches(":hover"));
      // On a cold mobile visit, let the opening clip begin before the first
      // advance swaps it out. A failed request must not stop the wheel.
      const centre = Math.round(-angle / stepDeg);
      const isVideo = media.current[mod(centre)]?.kind === "video";
      const timing = resolveHomeRotation(rotationSpeed, isVideo);
      if (canRotate && !openingSettled) {
        openingWait ??= now;
        const player = cards.current[((centre % slots) + slots) % slots]?.querySelector("video");
        openingSettled = !isVideo || !!player?.currentTime || now - openingWait >= 7000;
      }
      if (!canRotate || !openingSettled || dragging || target !== null || Math.abs(vel) > .02) resetIdle();
      else if (idleSince === null) idleSince = now;
      else if (timing && now - idleSince >= timing.dwell) {
        target = (Math.round(angle / stepDeg) - 1) * stepDeg;
        automaticTarget = true;
        automaticEase = timing.easing;
        resetIdle();
      }
      if (!dragging) {
        if (target !== null) {
          if (!automaticTarget || canRotate) {
            angle += (target - angle) * (automaticTarget ? 1 - Math.exp(-gap / automaticEase) : .09);
            if (Math.abs(target - angle) < (inlineVideos ? .25 : .02)) { angle = target; target = null; automaticTarget = false; }
          }
        } else if (Math.abs(vel) > 0.02) {
          angle += vel; vel *= 0.945;
          if (Math.abs(vel) <= 0.02) target = Math.round(angle / stepDeg) * stepDeg; // settle on a photo
        }
      }
      if (angle !== paintedAngle) paint();
    };
    const perPx = () => 360 / (2 * Math.PI * radius) * 1.15;
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      resetIdle(); automaticTarget = false; dragging = true; moved = false; downX = lastX = e.clientX; lastT = e.timeStamp; vel = 0; target = null;
      if (!inlineVideos) updatePreview();
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      if (!moved && Math.abs(e.clientX - downX) > 6) { moved = true; try { w.setPointerCapture(e.pointerId); } catch {} w.classList.add("is-drag"); updatePreview(); }
      if (moved) {
        angle += dx * perPx();
        const dt = Math.max(1, e.timeStamp - lastT);
        vel = Math.max(-9, Math.min(9, (dx * perPx()) / dt * 16));
      }
      lastX = e.clientX; lastT = e.timeStamp;
    };
    const up = () => {
      if (!dragging) return;
      dragging = false; w.classList.remove("is-drag");
      if (Math.abs(vel) <= 0.02) target = Math.round(angle / stepDeg) * stepDeg;
    };
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    const scroll = () => { const y = window.scrollY; if (!inlineVideos && visible && !hold.current && !dragging && target === null && !isPreviewOwner(owner.current)) angle -= (y - lastScroll) * 0.035; lastScroll = y; };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault(); api.current.step(e.key === "ArrowLeft" ? 1 : -1);
    };
    api.current.step = (d) => {
      const base = (!automaticTarget ? target : null) ?? Math.round(angle / stepDeg) * stepDeg;
      targeted(base + d * stepDeg);
    };
    function targeted(angle: number) { resetIdle(); automaticTarget = false; target = angle; vel = 0; updatePreview(); }

    api.current.centerSlot = (slot) => {
      const currentAngle = slot * stepDeg + angle;
      targeted(angle - (currentAngle - 360 * Math.round(currentAngle / 360)));
    };

    layout(); paint();
    const resize = () => { layout(); paint(); };
    const ro = new ResizeObserver(resize); ro.observe(w);
    if (inlineVideos) window.addEventListener("resize", resize);
    const io = new IntersectionObserver(([en]) => {
      if (visible === en.isIntersecting) return;
      visible = en.isIntersecting;
      if (visible) paint();
    }, { rootMargin: "120px" }); io.observe(w);
    const watchVideo = new IntersectionObserver(([entry]) => {
      resetIdle();
      mostlyVisible = entry.isIntersecting && (inlineVideos ? entry.intersectionRatio > .35 : entry.intersectionRatio >= .55);
      if (mostlyVisible && !dragging && target === null && media.current.some(({ kind }) => kind === "video")) {
        const snapped = Math.round(angle / stepDeg) * stepDeg;
        if (Math.abs(snapped - angle) > .02) { target = snapped; vel = 0; }
      }
      updatePreview();
    }, { threshold: [inlineVideos ? .35001 : .55] });
    watchVideo.observe(w);
    document.addEventListener("visibilitychange", visibilityChanged);
    w.addEventListener("pointerdown", down); w.addEventListener("pointermove", move);
    w.addEventListener("pointerup", up); w.addEventListener("pointercancel", up);
    w.addEventListener("click", click, true); w.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      watchVideo.disconnect(); document.removeEventListener("visibilitychange", visibilityChanged);
      syncPreview.current = () => {};
      if (isPreviewOwner(owner.current)) stopPreview();
      w.removeEventListener("pointerdown", down); w.removeEventListener("pointermove", move);
      w.removeEventListener("pointerup", up); w.removeEventListener("pointercancel", up);
      w.removeEventListener("click", click, true); w.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll);
      if (inlineVideos) window.removeEventListener("resize", resize);
    };
  }, [n, slots, stepDeg, inlineVideos, frontVideoSlots, start, rotationSpeed]);

  return (
    <div ref={portfolio} className="portfolio-wheel-clip relative mt-10 w-full min-w-0 max-w-full">
      <div ref={wrap} id={ringId} className="fx-ring" role="group" aria-roledescription="carousel" aria-label={alt}>
        <div ref={stage} className="fx-ring-stage">
          {frame.map(({ idx, warm }, i) => {
            const g = items[idx] ?? items[0];
            const still = workStill(g);
            const previous = painted[i];
            const current = warm && !still ? { idx, src: g.src }
              : previous && items[previous.idx]?.src === previous.src ? previous : undefined;
            const ready = current?.src === g.src;
            const currentItem = current ? items[current.idx] : undefined;
            const currentStill = currentItem && workStill(currentItem);
            const inline = g.kind === "video" && !paused && (inlineVideos ? front.some((clip) => clip.slot === i && clip.index === idx) : centred?.slot === i && centred?.index === idx);
            const inlineOnly = inlineVideos && currentItem?.kind === "video";
            // Keep the last decoded photo on the card until its replacement loads,
            // and keep both the label and the lightbox pointed at what is visible.
            return (
            <button key={i} type="button" aria-haspopup={inlineOnly ? undefined : "dialog"} aria-disabled={!current} tabIndex={current ? undefined : -1}
              onClick={(event) => {
                if (!current) return;
                if (inlineOnly) {
                  if (!inline) api.current.centerSlot(i);
                  return;
                }
                stopPreview(); onOpen(current.idx, event.currentTarget);
              }} ref={(c) => { cards.current[i] = c; }} className="fx-ring-card" draggable={false}
              aria-label={current && currentItem ? workLabel(currentItem, { alt, by, lang }, current.idx, n) : alt}
              style={current ? undefined : { backgroundColor: "transparent", borderColor: "transparent", boxShadow: "none" }}>
              {current && !ready && currentStill && <img key={current.src} src={currentStill} alt="" draggable={false} style={{ objectPosition: inlineVideos ? homeClipPosition(currentItem) : undefined }} />}
              {currentItem?.kind === "video" && !inline && !inlineVideos && <WorkPlayMark />}
              {inline && (inlineVideos ? <HomepageClip key={`video:${g.src}`} item={g} poster={still} /> :
                <video key={`video:${g.src}`} ref={inlineVideo} src={g.src} poster={still} autoPlay muted playsInline preload="none" onEnded={stopPreview} onError={stopPreview}
                disablePictureInPicture aria-hidden="true" tabIndex={-1}
                className="pointer-events-none absolute inset-[5px] z-[1] h-[calc(100%-10px)] w-[calc(100%-10px)] rounded-t-[999px] rounded-b-[.85rem] object-cover" />)}
              {(warm || ready) && still && <img key={g.src} src={still} alt="" draggable={false} loading="eager" decoding="async"
                style={{ objectPosition: inlineVideos ? homeClipPosition(g) : undefined, ...(ready ? {} : { position: "absolute", inset: 0, opacity: 0 }) }}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  const stillWanted = () => wanted.current[i]?.idx === idx && image.isConnected && [still, g.src, g.poster].includes(image.getAttribute("src") ?? undefined);
                  const reveal = () => {
                    if (!image.naturalWidth || !stillWanted()) return;
                    setPainted((last) => {
                      if (!stillWanted() || (last[i]?.src === g.src && last[i]?.idx === idx)) return last;
                      const next = last.slice();
                      next[i] = { idx, src: g.src };
                      return next;
                    });
                  };
                  if (typeof image.decode === "function") void image.decode().then(reveal, () => {});
                  else reveal();
                }} />}
            </button>
            );
          })}
        </div>
      </div>
      <div className={`mt-2 flex items-center justify-center gap-5 ${inlineVideos ? homeControls : ""}`}>
        <button type="button" onClick={() => api.current.step(1)} aria-label={el ? "Προηγούμενη φωτογραφία" : "Previous photo"} aria-controls={ringId} className="grid h-11 w-11 place-items-center text-ink transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeftIcon size={18} /></button>
        {inlineVideos && rotationSpeed !== "off" && <button ref={rotationButton} type="button" aria-controls={ringId}
          aria-label={rotationPaused ? (el ? "Συνέχιση περιστροφής" : "Resume rotation") : (el ? "Παύση περιστροφής" : "Pause rotation")}
          onClick={() => { rotationHold.current = !rotationHold.current; setRotationPaused(rotationHold.current); }}
          className="grid size-11 place-items-center text-muted transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            {rotationPaused ? <path d="M5.5 3.5 12 8l-6.5 4.5z" /> : <path d="M6 4v8m4-8v8" />}
          </svg>
        </button>}
        <button type="button" onClick={() => api.current.step(-1)} aria-label={el ? "Επόμενη φωτογραφία" : "Next photo"} aria-controls={ringId} className="grid h-11 w-11 place-items-center text-ink transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowRightIcon size={18} /></button>
      </div>
    </div>
  );
}
