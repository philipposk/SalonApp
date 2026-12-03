"use client";
import { useTheme } from "./ThemeProvider";
import { useT } from "./Lang";

const rgb = (v: string) => `rgb(${v.split(" ").join(",")})`;

export function ThemeCards({ compact = false, onPick, ids, showAutomatic = true }: { compact?: boolean; onPick?: () => void; ids?: string[]; showAutomatic?: boolean }) {
  const { themes, active, choice, setChoice } = useTheme();
  const t = useT();
  const visible = ids ? ids.flatMap((id) => themes.filter((theme) => theme.id === id)) : themes;
  return (
    <div className={compact ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"}>
      {showAutomatic && <button
        onClick={() => { setChoice("auto"); onPick?.(); }}
        aria-pressed={choice === "auto"}
        className={`overflow-hidden rounded-2xl border bg-surface text-left transition hover:-translate-y-0.5 ${choice === "auto" ? "border-accent ring-2 ring-accent/40" : "border-line"}`}
      >
        <div className={`swatch-auto ${compact ? "h-10" : "h-16"}`} />
        <div className={compact ? "px-2 py-1.5" : "px-3 py-2.5"}>
          <div className="text-xs font-semibold">{t.theme.auto}</div>
          {!compact && <div className="text-[11px] text-muted">{t.theme.autoSub}</div>}
        </div>
      </button>}
      {visible.map((x) => {
        const on = choice !== "auto" && x.id === active.id;
        return (
          <button
            key={x.id}
            onClick={() => { setChoice(x.id); onPick?.(); }}
            aria-pressed={on}
            className={`group overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${on ? "border-accent ring-2 ring-accent/40" : "border-line"}`}
            style={{ background: rgb(x.bg) }}
          >
            <div className={compact ? "flex h-10" : "flex h-16"}>
              <span className="flex-[3]" style={{ background: rgb(x.accent) }} />
              <span className="flex-[2]" style={{ background: rgb(x.soft) }} />
              <span className="flex-1" style={{ background: rgb(x.ink) }} />
            </div>
            <div className={compact ? "px-2 py-1.5" : "px-3 py-2.5"}>
              <div className="text-xs font-semibold" style={{ color: rgb(x.ink) }}>{x.name}</div>
              {!compact && x.mood && <div className="text-[11px]" style={{ color: rgb(x.muted) }}>{x.mood}</div>}
            </div>
          </button>
        );
      })}
    </div>
  );
}
