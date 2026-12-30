"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { SceneHandle } from "./scene";
import type { HomeFx } from "@/lib/homeFx";
import { slowInternet } from "@/lib/network";

// Pages that keep the plain, static look: booking and the team's back office stay light and quiet.
const quiet = (p: string) => p.startsWith("/book") || p.startsWith("/admin") || p.startsWith("/staff");

// Runs before first paint (see layout): marks the page as motion-friendly so the static marble
// can step aside for the live one without a flash. Kept tiny and dependency-free.
// ?fx=off turns the effects off, ?fx=force keeps them on even on a slow machine (for testing).
export const fxBootScript = `(function(){try{var d=document.documentElement,q=location.search,p=location.pathname;
if(p==='/'){try{var v=JSON.parse(new URLSearchParams(q).get('effects')||'null');if(v&&['normal','subtle','off'].includes(v.marble_intensity))d.dataset.marble=v.marble_intensity;}catch(e){}}
if(/fx=off/.test(q))return;var c=navigator.connection||{};
if(!/fx=force/.test(q)&&(matchMedia('(prefers-reduced-motion: reduce)').matches||c.saveData))return;
d.classList.add('fx');if(!/^\\/(book|admin|staff)/.test(p))d.classList.add('fx-wait');}catch(e){}})();`;

export function Backdrop({ fx }: { fx?: HomeFx }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const state = useRef<"idle" | "loading" | "ready" | "failed">("idle");
  const path = usePathname() || "/";

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fx") || state.current === "failed") return;
    const q = quiet(path);
    const fail = () => { state.current = "failed"; handle.current = null; root.classList.remove("fx-wait", "fx-gl"); };
    const apply = () => {
      const p = location.pathname, off = quiet(p);
      handle.current?.setObjects(p === "/");
      handle.current?.setActive(!off);
      root.classList.toggle("fx-gl", !off && !!handle.current);
      root.classList.toggle("fx-wait", !off && !handle.current);
    };
    if (state.current === "ready" || q) { apply(); return; }
    if (state.current === "loading") return;
    // On a weak connection the page itself comes first: the still marble stays, the moving one isn't downloaded.
    if (slowInternet() && !/fx=force/.test(location.search)) return fail();
    state.current = "loading";
    apply();
    // Let the page paint and become interactive first; three.js arrives as its own chunk.
    let fired = false;
    const id = window.setTimeout(async () => {
      fired = true;
      try {
        const { createScene, fxFromQuery } = await import("./scene");
        if (!ref.current) return fail();
        const nav = navigator as Navigator & { deviceMemory?: number };
        const lite = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820 || (nav.deviceMemory ?? 8) <= 4;
        const h = createScene({ canvas: ref.current, lite, force: /fx=force/.test(location.search), onFail: fail, fx: fxFromQuery(new URLSearchParams(location.search).get("effects")) ?? fx }) // ?effects=... previews an unsaved mix;
        if (!h) return fail();
        handle.current = h; state.current = "ready";
        apply();
      } catch { fail(); }
    }, 250);
    return () => { if (!fired) { clearTimeout(id); state.current = "idle"; } };
  }, [path]);

  useEffect(() => () => { handle.current?.dispose(); handle.current = null; state.current = "idle"; }, []);

  return <canvas ref={ref} className="fx-canvas" aria-hidden />;
}
