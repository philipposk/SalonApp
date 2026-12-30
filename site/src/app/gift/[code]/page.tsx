import { notFound } from "next/navigation";
import { GiftActions } from "@/components/Club";
import { GiftCardFace } from "@/components/GiftCard";
import { clubCfg, getGift } from "@/lib/club";
import { clubDicts } from "@/lib/i18n-club";
import { locale } from "@/lib/i18n";
import { getSettings } from "@/lib/data";
import { getLang } from "@/lib/lang";
import { eur } from "@/lib/money";

export const dynamic = "force-dynamic";
// Each card's link is private to whoever was given it, so it stays out of search engines.
export async function generateMetadata() { return { title: clubDicts[(await getLang())].giftForYou, robots: { index: false, follow: false } }; }

export default async function Page(props: { params: Promise<{ code: string }> }) {
  const params = await props.params;
  const [settings, g] = await Promise.all([getSettings(), getGift(params.code)]);
  if (!clubCfg(settings).enabled) notFound();
  const lang = (await getLang());const t = clubDicts[lang];
  if (!g) return <div className="container-x max-w-xl py-20 text-center"><h1 className="title text-xl">{t.giftTitle}</h1><p className="mt-4 text-muted">{t.giftNone}</p></div>;
  const until = g.expires ? new Date(g.expires).toLocaleDateString(locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Athens" }) : "";
  return (
    <div className="container-x max-w-xl py-12 text-center">
      <span className="script-accent no-print">{t.giftScript}</span>
      <h1 className="title no-print mt-2 text-2xl">{t.giftForYou}</h1>
      <div className="mx-auto mt-8 max-w-md"><GiftCardFace style={g.style} amount={g.amount} title={g.title} to={g.recipient} code={g.code} lang={lang} /></div>
      {g.message && <p className="mx-auto mt-7 max-w-md whitespace-pre-line text-lg font-light italic">{g.message}</p>}
      {g.from && <p className="mt-3 text-sm text-muted">{t.giftFrom(g.from)}</p>}
      <p className="mx-auto mt-7 max-w-md text-sm text-muted">{g.used ? t.giftUsedNote : `${t.giftWorth(eur(g.amount))} ${t.giftUseHow} ${until ? t.giftValid(until) : ""}`}</p>
      <GiftActions code={g.code} used={g.used} />
    </div>
  );
}
