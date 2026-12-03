"use client";
import { useEffect, useRef, useState } from "react";
import type { HeroNailsHandle } from "./heroNails";

// The top of the home hero: two floating 3D nails (Admin > Salon info > Home page effects can switch it off).
// Until three.js loads, or where WebGL isn't available, two soft CSS nails stand in.
export function HeroNails() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let h: HeroNailsHandle | null = null, gone = false;
    const id = window.setTimeout(async () => {
      try {
        const { createHeroNails } = await import("./heroNails");
        if (gone || !ref.current) return;
        const nav = navigator as Navigator & { deviceMemory?: number };
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || /fx=off/.test(location.search);
        const lite = window.matchMedia("(pointer: coarse)").matches || (nav.deviceMemory ?? 8) <= 4;
        h = createHeroNails(ref.current, { still, lite });
        if (h) setLive(true);
      } catch { /* keep the CSS nails */ }
    }, 150);
    return () => { gone = true; clearTimeout(id); h?.dispose(); };
  }, []);
  return (
    <div className="hero-nails relative col-span-2 aspect-[8/5] w-full" aria-hidden>
      <div className="absolute inset-x-[18%] bottom-[6%] h-[10%] rounded-[50%] bg-ink/15 blur-2xl" />
      {!live && (
        <div className="absolute inset-0 flex items-center justify-center gap-[12%]">
          {[{ c: "linear-gradient(150deg,#7a1e2c,#4a0d18 60%,#9b4a55)", r: "-14deg" }, { c: "linear-gradient(180deg,#f3d6cf 0%,#ecc4bb 68%,#fff 72%)", r: "12deg" }].map((n, i) => (
            <div key={i} className="floaty h-[62%] w-[19%] rounded-[45%_45%_42%_42%/34%_34%_60%_60%] shadow-xl" style={{ background: n.c, ["--r" as string]: n.r, animationDelay: `${i * 1.3}s` }} />
          ))}
        </div>
      )}
      <canvas ref={ref} className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${live ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
