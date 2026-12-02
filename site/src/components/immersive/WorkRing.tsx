"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/Icons";

export type WorkItem = { src: string; by: string | null; slug: string | null };
type Props = { items: WorkItem[]; alt: string; by: string; lang: string };

// The salon's work. Without motion it is the plain photo wall; with motion the same
// photos stand on a slowly turning ring that can be dragged, swiped or stepped through.
export function WorkRing(props: Props) {
  const [ring, setRing] = useState(false);
  useEffect(() => { if (document.documentElement.classList.contains("fx") && props.items.length >= 8) setRing(true); }, [props.items.length]);
  return ring ? <Ring {...props} /> : <Wall {...props} />;
}

const href = (g: WorkItem) => (g.slug ? `/team/${g.slug}` : "/book");

function Wall({ items, alt, by }: Props) {
  return (
    <div className="mt-12 columns-2 gap-3 sm:columns-3 lg:columns-4">
      {items.map((g, i) => (
        <Link key={i} href={href(g)} className="group relative mb-3 block overflow-hidden rounded-2xl">
          <img src={g.src} alt={alt} className="w-full transition duration-500 group-hover:scale-105" loading="lazy" />
          {g.by && <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2.5 py-1 text-xs text-white backdrop-blur">{by} {g.by}</span>}
        </Link>
      ))}
    </div>
  );
}

function Ring({ items, alt, by, lang }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLAnchorElement | null)[]>([]);
  const api = useRef<{ step: (d: number) => void }>({ step: () => {} });
  const [front, setFront] = useState(0);
  const n = items.length, stepDeg = 360 / n;
  const el = lang === "el";

  useEffect(() => {
    const w = wrap.current, st = stage.current;
    if (!w || !st) return;
    let angle = 0, vel = 0, target: number | null = null, radius = 600, cardW = 220, raf = 0, visible = false;
    let dragging = false, moved = false, downX = 0, lastX = 0, lastT = 0, touchedAt = -1e9, lastScroll = window.scrollY, shown = -1;

    const layout = () => {
      const width = w.clientWidth;
      cardW = Math.round(Math.min(260, Math.max(150, width * (width < 640 ? 0.46 : 0.21))));
      radius = (cardW / 2 / Math.tan(Math.PI / n)) * 1.14;
      w.style.setProperty("--card", `${cardW}px`);
      w.style.perspective = `${width < 640 ? 760 : 1250}px`;
      cards.current.forEach((c, i) => { if (c) c.style.transform = `rotateY(${i * stepDeg}deg) translateZ(${radius}px)`; });
    };
    const paint = () => {
      st.style.transform = `translateZ(${-radius}px) rotateX(-2.5deg) rotateY(${angle}deg)`;
      let best = 0, bestD = 999;
      for (let i = 0; i < n; i++) {
        const c = cards.current[i]; if (!c) continue;
        const rel = ((((i * stepDeg + angle) % 360) + 540) % 360) - 180; // -180..180, 0 = facing us
        const d = Math.abs(rel);
        if (d < bestD) { bestD = d; best = i; }
        const on = d < 96;
        c.style.visibility = on ? "visible" : "hidden";
        if (on) { c.style.opacity = String(0.18 + 0.82 * Math.pow(Math.cos((d * Math.PI) / 180 * 0.94), 1.6)); c.style.pointerEvents = d < 62 ? "auto" : "none"; }
      }
      if (best !== shown) { shown = best; setFront(best); }
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      if (!dragging) {
        if (target !== null) {
          angle += (target - angle) * 0.09;
          if (Math.abs(target - angle) < 0.02) { angle = target; target = null; }
        } else if (Math.abs(vel) > 0.02) {
          angle += vel; vel *= 0.945;
          if (Math.abs(vel) <= 0.02) target = Math.round(angle / stepDeg) * stepDeg; // settle on a photo
        } else if (now - touchedAt > 3500) angle -= 0.035; // idle: turn slowly
      }
      paint();
    };
    const perPx = () => 360 / (2 * Math.PI * radius) * 1.15;
    const down = (e: PointerEvent) => { dragging = true; moved = false; downX = lastX = e.clientX; lastT = e.timeStamp; vel = 0; target = null; touchedAt = performance.now(); };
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
      dragging = false; touchedAt = performance.now(); w.classList.remove("is-drag");
      if (Math.abs(vel) <= 0.02) target = Math.round(angle / stepDeg) * stepDeg;
    };
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    const scroll = () => { const y = window.scrollY; if (visible && !dragging && target === null) angle -= (y - lastScroll) * 0.035; lastScroll = y; };
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") api.current.step(1); if (e.key === "ArrowRight") api.current.step(-1); };
    api.current.step = (d) => { const base = target ?? Math.round(angle / stepDeg) * stepDeg; target = base + d * stepDeg; vel = 0; touchedAt = performance.now(); };

    layout(); paint();
    const ro = new ResizeObserver(() => { layout(); paint(); }); ro.observe(w);
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { rootMargin: "120px" }); io.observe(w);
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
  }, [n, stepDeg]);

  const cur = items[front];
  return (
    <div className="mt-10">
      <div ref={wrap} className="fx-ring" role="group" aria-roledescription="carousel" aria-label={alt}>
        <div ref={stage} className="fx-ring-stage">
          {items.map((g, i) => (
            <Link key={i} href={href(g)} ref={(c) => { cards.current[i] = c; }} className="fx-ring-card" draggable={false} aria-label={`${alt} ${i + 1}/${n}`}>
              <img src={g.src} alt="" draggable={false} loading={i < 4 || i > n - 4 ? "eager" : "lazy"} decoding="async" />
            </Link>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-center gap-5">
        <button type="button" onClick={() => api.current.step(1)} aria-label={el ? "Προηγούμενη" : "Previous"} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent hover:text-accent"><ArrowLeftIcon size={18} /></button>
        <div className="min-w-[9.5rem] text-center" aria-live="polite">
          <div className="text-sm tabular-nums tracking-[.25em] text-muted">{String(front + 1).padStart(2, "0")} <span className="text-gold">/</span> {String(n).padStart(2, "0")}</div>
          <div className="mt-0.5 h-5 text-xs text-muted">{cur?.by ? `${by} ${cur.by}` : el ? "Σύρετε για να γυρίσει" : "Drag to turn"}</div>
        </div>
        <button type="button" onClick={() => api.current.step(-1)} aria-label={el ? "Επόμενη" : "Next"} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent hover:text-accent"><ArrowRightIcon size={18} /></button>
      </div>
    </div>
  );
}
