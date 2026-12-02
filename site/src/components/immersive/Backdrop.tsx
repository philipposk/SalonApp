"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { SceneHandle } from "./scene";

// Pages that keep the plain, static look: booking and the team's back office stay light and quiet.
const quiet = (p: string) => p.startsWith("/book") || p.startsWith("/admin") || p.startsWith("/staff");

// Runs before first paint (see layout): marks the page as motion-friendly so the static marble
// can step aside for the live one without a flash. Kept tiny and dependency-free.
export const fxBootScript = `(function(){try{var d=document.documentElement,q=location.search,p=location.pathname;
if(/fx=off/.test(q))return;var c=navigator.connection||{};
if(!/fx=force/.test(q)&&(matchMedia('(prefers-reduced-motion: reduce)').matches||c.saveData))return;
d.classList.add('fx');if(!/^\\/(book|admin|staff)/.test(p))d.classList.add('fx-wait');}catch(e){}})();`;

export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const failed = useRef(false);
  const path = usePathname() || "/";

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fx")) return;
    let dead = false;
    const fail = () => { failed.current = true; handle.current = null; root.classList.remove("fx-wait", "fx-gl"); };
    const start = async () => {
      if (dead || handle.current || failed.current || !ref.current) return;
      try {
        const { createScene } = await import("./scene");
        if (dead || !ref.current) return;
        const nav = navigator as Navigator & { deviceMemory?: number };
        const lite = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820 || (nav.deviceMemory ?? 8) <= 4;
        const h = createScene({ canvas: ref.current, lite, force: /fx=force/.test(location.search), onFail: fail });
        if (!h) return fail();
        handle.current = h;
        const p = location.pathname;
        h.setObjects(p === "/"); h.setActive(!quiet(p));
        if (!quiet(p)) { root.classList.add("fx-gl"); root.classList.remove("fx-wait"); }
      } catch { fail(); }
    };
    // Let the page paint and become interactive first.
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const id = idle ? idle(start, { timeout: 1200 }) : window.setTimeout(start, 300);
    return () => {
      dead = true;
      if (idle) (window as Window & { cancelIdleCallback?: (n: number) => void }).cancelIdleCallback?.(id); else clearTimeout(id);
      handle.current?.dispose(); handle.current = null;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fx") || failed.current) return;
    const q = quiet(path);
    handle.current?.setObjects(path === "/");
    handle.current?.setActive(!q);
    if (handle.current) root.classList.toggle("fx-gl", !q);
    else root.classList.toggle("fx-wait", !q);
  }, [path]);

  return <canvas ref={ref} className="fx-canvas" aria-hidden />;
}
