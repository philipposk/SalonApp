"use client";
import { themes } from "@/lib/themes";
import { useTheme } from "./ThemeProvider";

const rgb = (v: string) => `rgb(${v.split(" ").join(",")})`;

export function ThemeCards({ compact = false, onPick }: { compact?: boolean; onPick?: () => void }) {
  const { theme, setTheme } = useTheme();
  return (
    <div className={compact ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"}>
      {themes.map((t) => {
        const active = t.id === theme.id;
        return (
          <button
            key={t.id}
            onClick={() => { setTheme(t.id); onPick?.(); }}
            aria-pressed={active}
            className={`group overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${active ? "border-accent ring-2 ring-accent/40" : "border-line"}`}
            style={{ background: rgb(t.vars.bg) }}
          >
            <div className={compact ? "flex h-10" : "flex h-16"}>
              <span className="flex-[3]" style={{ background: rgb(t.vars.accent) }} />
              <span className="flex-[2]" style={{ background: rgb(t.vars.soft) }} />
              <span className="flex-1" style={{ background: rgb(t.vars.ink) }} />
            </div>
            <div className={compact ? "px-2 py-1.5" : "px-3 py-2.5"}>
              <div className="text-xs font-semibold" style={{ color: rgb(t.vars.ink) }}>{t.name}</div>
              {!compact && <div className="text-[11px]" style={{ color: rgb(t.vars.muted) }}>{t.mood}</div>}
            </div>
          </button>
        );
      })}
    </div>
  );
}
