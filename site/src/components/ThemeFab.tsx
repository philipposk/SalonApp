"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { ThemeCards } from "./ThemeCards";
import { CloseIcon } from "./Icons";

export function ThemeFab() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  if (path?.startsWith("/book") || path?.startsWith("/staff") || path?.startsWith("/admin")) return null;
  return (
    <div className="fixed bottom-5 left-5 z-40 hidden md:block">
      {open && (
        <div className="card mb-3 w-[300px] p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Pick your colours</span>
            <button onClick={() => setOpen(false)} className="text-muted hover:text-ink" aria-label="Close"><CloseIcon size={16} /></button>
          </div>
          <ThemeCards compact />
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Change colours"
        className="swatch-ring grid h-12 w-12 place-items-center rounded-full shadow-lg ring-4 ring-surface transition hover:scale-105"
      >
        <span className="h-5 w-5 rounded-full bg-surface" />
      </button>
    </div>
  );
}
