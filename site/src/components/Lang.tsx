"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";
import { dicts, LANG_COOKIE, type Lang } from "@/lib/i18n";

const Ctx = createContext<Lang>("el");
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
export const useT = () => dicts[useContext(Ctx)];

export function LangSwitch({ full }: { full?: boolean }) {
  const lang = useLang(); const t = useT(); const router = useRouter();
  const next: Lang = lang === "el" ? "en" : "el";
  const go = () => { document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`; document.documentElement.lang = next; router.refresh(); };
  if (full) return <button onClick={go} lang={next} className="rounded-lg px-2 py-3 text-left text-base text-muted hover:bg-soft">{t.nav.other}</button>;
  return (
    <button onClick={go} lang={next} aria-label={t.nav.other} title={t.nav.other}
      className="grid h-10 min-w-10 place-items-center rounded-full border border-line px-2 text-xs font-semibold tracking-wider">{t.nav.otherShort}</button>
  );
}
