"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Small, markup-free motion layer: things rise into place as they scroll into view, and
// photos and cards lean towards the pointer. It only runs when the boot script allowed motion.
const REVEAL = "main section .script-accent, main section .title, main section .rule, main section .card, main section figure, main section .arch, main section .fx-ring, main section li, main section .chip, main section p";
const TILT = "[data-hero] [data-hero-photos] > *, #studio .arch, #team a.card, #shop a.group";

export function Motion() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fx") || !("IntersectionObserver" in window)) return;
    if (/^\/(book|admin|staff)/.test(path || "")) return;
    const timers: number[] = [];
    const io = new IntersectionObserver((entries) => {
      const fresh = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
      fresh.forEach((e, i) => {
        const el = e.target as HTMLElement;
        io.unobserve(el);
        el.style.transitionDelay = `${Math.min(i, 8) * 70}ms`;
        el.classList.add("rv-in");
        // Hand the element back to its own styles once it has arrived.
        timers.push(window.setTimeout(() => { el.classList.remove("rv", "rv-in"); el.style.transitionDelay = ""; }, 1500 + Math.min(i, 8) * 70));
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

    const setup = window.setTimeout(() => {
      const vh = window.innerHeight, seen = new Set<Element>();
      document.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        // Only animate the outermost match, and never something already on screen.
        for (let p = el.parentElement; p && p.tagName !== "MAIN"; p = p.parentElement) if (seen.has(p)) return;
        if (el.closest("[data-hero]") || el.getBoundingClientRect().top < vh * 0.95) return;
        seen.add(el); el.classList.add("rv"); io.observe(el);
      });
    }, 60);

    // Lean towards the pointer (mouse only)
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let hero: HTMLElement | null = null, raf = 0, px = 0, py = 0;
    const over = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest?.(TILT) as HTMLElement | null;
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.classList.add("fx-tilt");
      t.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`);
      t.style.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 7}deg`);
    };
    const out = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest?.(TILT) as HTMLElement | null;
      if (t && !t.contains(e.relatedTarget as Node)) { t.style.setProperty("--rx", "0deg"); t.style.setProperty("--ry", "0deg"); }
    };
    const drift = (e: PointerEvent) => {
      px = e.clientX / window.innerWidth - 0.5; py = e.clientY / window.innerHeight - 0.5;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; hero?.style.setProperty("--px", px.toFixed(3)); hero?.style.setProperty("--py", py.toFixed(3)); });
    };
    if (fine) {
      hero = document.querySelector<HTMLElement>("[data-hero]");
      document.addEventListener("pointermove", over, { passive: true });
      document.addEventListener("pointerout", out, { passive: true });
      if (hero) window.addEventListener("pointermove", drift, { passive: true });
    }
    return () => {
      clearTimeout(setup); timers.forEach(clearTimeout); io.disconnect(); cancelAnimationFrame(raf);
      document.querySelectorAll(".rv").forEach((el) => el.classList.remove("rv", "rv-in"));
      document.removeEventListener("pointermove", over); document.removeEventListener("pointerout", out); window.removeEventListener("pointermove", drift);
    };
  }, [path]);
  return null;
}
