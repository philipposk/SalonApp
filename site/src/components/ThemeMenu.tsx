"use client";
import { useId, useRef } from "react";
import { useT } from "./Lang";
import { CloseIcon, MoonIcon, SunIcon } from "./Icons";
import { ThemeCards } from "./ThemeCards";
import { ThemeToggle, useTheme } from "./ThemeProvider";

export function ThemeMenu() {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const t = useT();
  const { active, themes, lightId, darkId, allowAll } = useTheme();
  const buttonClass = "theme-trigger grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line hover:border-accent hover:text-accent";
  if (!allowAll) return <ThemeToggle className={buttonClass} labels={{ light: t.theme.toLight, dark: t.theme.toDark }}>
    {(dark) => dark ? <SunIcon size={18} /> : <MoonIcon size={18} />}
  </ThemeToggle>;
  if (themes.length < 2) return null;
  const close = () => dialog.current?.close();
  const featured = Array.from(new Set([lightId, darkId]));
  const extras = themes.filter((theme) => !featured.includes(theme.id)).map((theme) => theme.id);
  return (
    <>
      <button type="button" className={buttonClass}
        onClick={() => dialog.current?.showModal()} aria-haspopup="dialog" aria-label={t.theme.pick} title={t.theme.pick}>
        {active.dark ? <MoonIcon size={18} /> : <SunIcon size={18} />}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} className="theme-menu"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
        }}>
        <div className="theme-menu__heading">
          <div><h2 id={titleId}>{t.theme.pick}</h2><p>{t.theme.autoSub}</p></div>
          <button type="button" onClick={close} className="theme-trigger grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line hover:border-accent" aria-label={t.theme.close}><CloseIcon size={19} /></button>
        </div>
        <ThemeCards compact onPick={close} ids={featured} />
        {extras.length > 0 && <details className="theme-menu__more">
          <summary>{t.theme.more}</summary>
          <div className="mt-3"><ThemeCards compact onPick={close} ids={extras} showAutomatic={false} /></div>
        </details>}
      </dialog>
    </>
  );
}
