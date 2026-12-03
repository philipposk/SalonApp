"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";
import { greekAddress, visitorDict, LANG_COOKIE, type GreekAddress, type Lang } from "@/lib/i18n";

import { tryOnDict } from "@/lib/tryonText";

const Ctx = createContext<{ lang: Lang; address: GreekAddress }>({ lang: "el", address: "singular" });
export function LangProvider({ lang, address, children }: { lang: Lang; address?: GreekAddress; children: React.ReactNode }) {
  return <Ctx.Provider value={{ lang, address: greekAddress(address) }}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx).lang;
export const useGreekAddress = () => useContext(Ctx).address;
export const useT = () => { const { lang, address } = useContext(Ctx); return visitorDict(lang, address); };
export const useTryOnT = () => { const { lang, address } = useContext(Ctx); return tryOnDict(lang, address); };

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
