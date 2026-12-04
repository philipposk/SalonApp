"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useRef, useState } from "react";
import { allowedWorkMedia } from "./workMedia";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/Icons";

export type WorkItem = { src: string; by: string | null; slug: string | null };
type Props = { items: WorkItem[]; alt: string; by: string; lang: string; onOpen: (index: number, opener: HTMLElement) => void; paused?: boolean; physicalWheel?: boolean };
const initiallyWarm = (i: number, slots: number) => Math.min(i, slots - i) <= 2;

// The salon's work. Without motion it is the plain photo wall; with motion the same
// photos stand on a slowly turning ring that can be dragged, swiped or stepped through.
export function WorkRing(props: Props) {
  const items = props.items.filter(({ src }) => allowedWorkMedia(src));
  const [ring, setRing] = useState(false);
  const canUseRing = items.length >= 8 || (!!props.physicalWheel && items.length >= 2);
  useEffect(() => { setRing(document.documentElement.classList.contains("fx") && canUseRing); }, [canUseRing]);
  if (!items.length) return null;
  if (ring && canUseRing) return <Ring {...props} items={items} />;
  if (items.length < 8) return <CompactRing {...props} items={items} />;
  return <Wall {...props} items={items} />;
}

// Preserve the familiar arched cards even when there aren't enough photos for
// the 3D ring. At most three real neighbours; no duplicated cards or idle loop.
function CompactRing({ items, alt, by, lang, onOpen, paused = false }: Props) {
  const [index, setIndex] = useState(0);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const keyFocus = useRef(false);
  const center = useRef<HTMLButtonElement>(null);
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
  return <div data-gallery-layout="compact-wheel" className="portfolio-wheel-clip mx-auto mt-2 w-full min-w-0 max-w-full sm:mt-4">
    <div id={ringId} role="group" aria-roledescription={count > 1 ? (el ? "καρουζέλ" : "carousel") : undefined} aria-label={alt}
      className={`fx-ring [--card:clamp(8.25rem,43vw,16rem)] ${count === 1 ? "!cursor-default" : ""}`}
      onKeyDown={(event) => {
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
          return <button key={i} type="button" className="fx-ring-card" aria-haspopup="dialog" draggable={false}
            ref={offset === 0 ? center : undefined}
            aria-label={`${alt}, ${i + 1}/${count}${item.by ? `, ${by} ${item.by}` : ""}`}
            onClick={(event) => onOpen(i, event.currentTarget)}
            style={offset === 0 ? { zIndex: 2 } : {
              zIndex: 1, opacity: .83, transform: `translateX(${offset * 66}%) translateY(11%) rotateY(${offset * -14}deg) scale(.83)`,
            }}>
            <img src={item.src} alt="" draggable={false} loading="lazy" decoding="async" />
          </button>;
        })}
      </div>
    </div>
    {count > 1 && <>
      <span className="sr-only" aria-live="polite">{active + 1}/{count}</span>
      <div className="flex items-center justify-center gap-5">
        <button type="button" aria-controls={ringId} aria-label={previous} disabled={!canStep(-1)} onClick={() => step(-1)} className={arrowClass}><ArrowLeftIcon size={18} /></button>
        <button type="button" aria-controls={ringId} aria-label={next} disabled={!canStep(1)} onClick={() => step(1)} className={arrowClass}><ArrowRightIcon size={18} /></button>
      </div>
    </>}
  </div>;
}

function Wall({ items, alt, by, lang, onOpen }: Props) {
  const [shown, setShown] = useState(24);
  return (
    <>
    <div className="mt-12 columns-2 gap-3 sm:columns-3 lg:columns-4">
      {items.slice(0, shown).map((g, i) => (
        <button key={i} type="button" aria-haspopup="dialog" onClick={(event) => onOpen(i, event.currentTarget)} className="group relative mb-3 block w-full overflow-hidden rounded-2xl">
          <img src={g.src} alt={alt} className="w-full transition duration-500 group-hover:scale-105" loading="lazy" />
          {g.by && <span className="sr-only">{by} {g.by}</span>}
        </button>
      ))}
    </div>
    {shown < items.length && (
      <div className="mt-6 text-center"><button type="button" onClick={() => setShown(shown + 24)} className="btn-ghost">{lang === "el" ? "Περισσότερες φωτογραφίες" : "More photos"}</button></div>
    )}
    </>
  );
}

function Ring({ items, alt, by, lang, onOpen, paused = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const hold = useRef(false);
  useEffect(() => { hold.current = paused; }, [paused]);
  const api = useRef<{ step: (d: number) => void }>({ step: () => {} });
  const ringId = useId();
  // The ring has a fixed number of cards; with more photos than cards, each card swaps to the
  // next photo while it is turned away, so any number of photos fit on a ring of the same size.
  const n = items.length, slots = Math.max(8, Math.min(n, 16)), stepDeg = 360 / slots;
  const mod = (v: number) => ((v % n) + n) % n;
  const [frame, setFrame] = useState(() => Array.from({ length: slots }, (_, idx) => ({ idx, warm: initiallyWarm(idx, slots) })));
  const wanted = useRef(frame);
  const [painted, setPainted] = useState<({ idx: number; src: string } | undefined)[]>([]);
  const el = lang === "el";

  useEffect(() => {
    const w = wrap.current, st = stage.current;
    if (!w || !st) return;
    let angle = 0, vel = 0, target: number | null = null, radius = 600, cardW = 220, raf = 0, visible = false;
    const planned = Array.from({ length: slots }, (_, idx) => ({ idx, warm: initiallyWarm(idx, slots) }));
    let dragging = false, moved = false, downX = 0, lastX = 0, lastT = 0, lastScroll = window.scrollY;

    const layout = () => {
      const width = w.clientWidth;
      cardW = Math.round(Math.min(260, Math.max(150, width * (width < 640 ? 0.46 : 0.21))));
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
      const projection = (i: number) => {
        const raw = i * stepDeg + angle, lap = -Math.round(raw / 360);
        return { idx: mod(i + lap * slots), distance: Math.abs(raw + lap * 360) };
      };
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
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || hold.current) return;
      if (!dragging) {
        if (target !== null) {
          angle += (target - angle) * 0.09;
          if (Math.abs(target - angle) < 0.02) { angle = target; target = null; }
        } else if (Math.abs(vel) > 0.02) {
          angle += vel; vel *= 0.945;
          if (Math.abs(vel) <= 0.02) target = Math.round(angle / stepDeg) * stepDeg; // settle on a photo
        }
      }
      if (angle !== paintedAngle) paint();
    };
    const perPx = () => 360 / (2 * Math.PI * radius) * 1.15;
    const down = (e: PointerEvent) => { dragging = true; moved = false; downX = lastX = e.clientX; lastT = e.timeStamp; vel = 0; target = null; };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      if (!moved && Math.abs(e.clientX - downX) > 6) { moved = true; try { w.setPointerCapture(e.pointerId); } catch {} w.classList.add("is-drag"); }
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
    const scroll = () => { const y = window.scrollY; if (visible && !hold.current && !dragging && target === null) angle -= (y - lastScroll) * 0.035; lastScroll = y; };
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") api.current.step(1); if (e.key === "ArrowRight") api.current.step(-1); };
    api.current.step = (d) => { const base = target ?? Math.round(angle / stepDeg) * stepDeg; target = base + d * stepDeg; vel = 0; };

    layout(); paint();
    const ro = new ResizeObserver(() => { layout(); paint(); }); ro.observe(w);
    const io = new IntersectionObserver(([en]) => {
      if (visible === en.isIntersecting) return;
      visible = en.isIntersecting;
      if (visible) paint();
    }, { rootMargin: "120px" }); io.observe(w);
    w.addEventListener("pointerdown", down); w.addEventListener("pointermove", move);
    w.addEventListener("pointerup", up); w.addEventListener("pointercancel", up);
    w.addEventListener("click", click, true); w.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      w.removeEventListener("pointerdown", down); w.removeEventListener("pointermove", move);
      w.removeEventListener("pointerup", up); w.removeEventListener("pointercancel", up);
      w.removeEventListener("click", click, true); w.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll);
    };
  }, [n, slots, stepDeg]);

  return (
    <div className="portfolio-wheel-clip mt-10 w-full min-w-0 max-w-full">
      <div ref={wrap} id={ringId} className="fx-ring" role="group" aria-roledescription="carousel" aria-label={alt}>
        <div ref={stage} className="fx-ring-stage">
          {frame.map(({ idx, warm }, i) => {
            const g = items[idx] ?? items[0];
            const previous = painted[i];
            const current = previous && items[previous.idx]?.src === previous.src ? previous : undefined;
            const ready = current?.src === g.src;
            const credit = current ? items[current.idx]?.by : null;
            // Keep the last decoded photo on the card until its replacement loads,
            // and keep both the label and the lightbox pointed at what is visible.
            return (
            <button key={i} type="button" aria-haspopup="dialog" aria-disabled={!current} tabIndex={current ? undefined : -1}
              onClick={(event) => { if (current) onOpen(current.idx, event.currentTarget); }} ref={(c) => { cards.current[i] = c; }} className="fx-ring-card" draggable={false}
              aria-label={current ? `${alt}, ${current.idx + 1}/${n}${credit ? `, ${by} ${credit}` : ""}` : alt}
              style={current ? undefined : { backgroundColor: "transparent", borderColor: "transparent", boxShadow: "none" }}>
              {current && !ready && <img key={current.src} src={current.src} alt="" draggable={false} />}
              {(warm || ready) && <img key={g.src} src={g.src} alt="" draggable={false} loading="eager" decoding="async"
                style={ready ? undefined : { position: "absolute", inset: 0, opacity: 0 }}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  const stillWanted = () => wanted.current[i]?.idx === idx && image.isConnected && image.getAttribute("src") === g.src;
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
      <div className="mt-2 flex items-center justify-center gap-5">
        <button type="button" onClick={() => api.current.step(1)} aria-label={el ? "Προηγούμενη φωτογραφία" : "Previous photo"} aria-controls={ringId} className="grid h-11 w-11 place-items-center text-ink transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeftIcon size={18} /></button>
        <button type="button" onClick={() => api.current.step(-1)} aria-label={el ? "Επόμενη φωτογραφία" : "Next photo"} aria-controls={ringId} className="grid h-11 w-11 place-items-center text-ink transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><ArrowRightIcon size={18} /></button>
      </div>
    </div>
  );
}
