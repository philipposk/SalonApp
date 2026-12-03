"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// What the public pages know about a theme: enough to draw its swatch and switch to it.
// The colours themselves arrive as a stylesheet from the server (see lib/themes.ts).
export type ThemeLite = { id: string; name: string; mood: string; dark: boolean; bg: string; accent: string; soft: string; ink: string; muted: string };
type Choice = "auto" | "light" | "dark" | string;
export type ThemeOffer = { themes: ThemeLite[]; lightId: string; darkId: string; legacyDarkId: string; allowAll: boolean };
type ThemeCtx = ThemeOffer & { choice: Choice; active: ThemeLite; setChoice: (c: Choice) => void; setOffer: (o: ThemeOffer) => void };

const blank: ThemeLite = { id: "", name: "", mood: "", dark: false, bg: "255 255 255", accent: "0 0 0", soft: "240 240 240", ink: "0 0 0", muted: "90 90 90" };
const Ctx = createContext<ThemeCtx>({ themes: [], lightId: "", darkId: "", legacyDarkId: "", allowAll: false, choice: "auto", active: blank, setChoice: () => {}, setOffer: () => {} });
export const useTheme = () => useContext(Ctx);
const KEY = "emily-theme";

export function ThemeProvider({ children, ...fromServer }: ThemeOffer & { children: React.ReactNode }) {
  // The admin's theme page swaps this in place after a save, so the change shows without a reload.
  const [offer, setOffer] = useState<ThemeOffer>(fromServer);
  const { themes, lightId, darkId, legacyDarkId, allowAll } = offer;
  const [choice, set] = useState<Choice>("auto");
  const [sysDark, setSysDark] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const read = () => {
      try {
        const saved = localStorage.getItem(KEY);
        set(saved === "light" || saved === "dark" || themes.some((x) => x.id === saved) ? saved! : "auto");
      } catch {}
    };
    read();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSysDark(mq.matches);
    const sync = (e: StorageEvent) => { if (e.key === KEY || e.key === null) read(); };
    f(); setReady(true);
    mq.addEventListener?.("change", f);
    if (!mq.addEventListener) mq.addListener?.(f);
    window.addEventListener("storage", sync);
    return () => {
      mq.removeEventListener?.("change", f);
      if (!mq.removeEventListener) mq.removeListener?.(f);
      window.removeEventListener("storage", sync);
    };
  }, [themes]);

  const activeId = choice === "auto" ? (sysDark ? darkId : lightId) : choice === "light" ? lightId : choice === "dark" ? legacyDarkId : choice;
  const active = themes.find((x) => x.id === activeId) ?? themes[0] ?? blank;

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    if (choice === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", active.id);
  }, [ready, choice, active.id]);

  const setChoice = useCallback((c: Choice) => {
    set(c);
    try { if (c === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch {}
  }, []);

  const value = useMemo(() => ({ themes, lightId, darkId, legacyDarkId, allowAll, choice, active, setChoice, setOffer }), [themes, lightId, darkId, legacyDarkId, allowAll, choice, active, setChoice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Sun and moon switch for the header: flips between the salon's light and dark look.
export function ThemeToggle({ className = "", labels, children }: { className?: string; labels: { light: string; dark: string }; children: (dark: boolean) => React.ReactNode }) {
  const { lightId, darkId, active, setChoice } = useTheme();
  if (!lightId || lightId === darkId) return null;
  const label = active.dark ? labels.light : labels.dark;
  return <button type="button" onClick={() => setChoice(active.dark ? lightId : darkId)} aria-label={label} title={label} className={className}>{children(active.dark)}</button>;
}
