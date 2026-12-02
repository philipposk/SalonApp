"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { themes, themeCss, type Theme } from "@/lib/themes";

const Ctx = createContext<{ theme: Theme; setTheme: (id: string) => void }>({ theme: themes[0], setTheme: () => {} });
export const useTheme = () => useContext(Ctx);

export function ThemeProvider({ defaultTheme, children }: { defaultTheme: string; children: React.ReactNode }) {
  const initial = themes.find((t) => t.id === defaultTheme) ?? themes[0];
  const [theme, set] = useState<Theme>(initial);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("emily-theme");
      const t = themes.find((x) => x.id === saved);
      if (t) set(t);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("style", themeCss(theme));
    document.documentElement.style.colorScheme = theme.dark ? "dark" : "light";
  }, [theme]);

  const setTheme = useCallback((id: string) => {
    const t = themes.find((x) => x.id === id);
    if (!t) return;
    set(t);
    try { localStorage.setItem("emily-theme", id); } catch {}
  }, []);

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}
