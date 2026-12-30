import Link from "next/link";
import { notFound } from "next/navigation";
import { BuyButton, ClubCta } from "@/components/Club";
import { clubCfg, getDeals, getPlans } from "@/lib/club";
import { clubDicts, visitorClubDict } from "@/lib/i18n-club";
import { getSettings } from "@/lib/data";
import { pick } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { eur } from "@/lib/money";

export async function generateMetadata() { const t = clubDicts[(await getLang())]; return { title: t.title, description: t.sub }; }

export default async function Page() {
  const lang = (await getLang());
  const [settings, deals, plans] = await Promise.all([getSettings(), getDeals(), getPlans()]);
  const t = visitorClubDict(lang, settings.greek_address);
  const cfg = clubCfg(settings);
  if (!cfg.enabled) notFound();
  const topups = plans.filter((p) => p.kind === "topup"); const sub = plans.find((p) => p.kind === "subscription");
  const perkArgs: [number, string, string][] = [
    [cfg.stamps_needed, eur(cfg.stamp_reward), eur(cfg.stamp_min)], [0, "", ""], [0, "", ""], [0, eur(cfg.referral), ""], [0, "", ""], [cfg.circle_max, "", ""],
  ];
  const perks = t.perks.map((p, i) => ({ t: p.t, d: p.d(...perkArgs[i]), show: i === 1 ? cfg.birthday : i === 3 ? cfg.referral > 0 : true })).filter((p) => p.show);
  return (
    <div>
      <section className="marble">
        <div className="container-x py-16 text-center sm:py-20">
          <span className="script-accent">{t.script}</span>
          <h1 className="title mt-3 text-3xl sm:text-4xl">{t.title}</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted">{t.sub}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3"><ClubCta /><Link href="/book" className="btn-ghost">{t.book}</Link></div>
        </div>
      </section>

      <section className="container-x py-14">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {perks.map((p) => <div key={p.t} className="card p-6"><h2 className="text-lg font-medium">{p.t}</h2><p className="mt-2 text-sm text-muted">{p.d}</p></div>)}
        </div>
      </section>

      <section id="deals" className="container-x py-10">
        <span className="script-accent">{t.dealsScript}</span>
        <h2 className="title mt-2 text-2xl">{t.dealsTitle}</h2>
        {deals.length ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {deals.map((d) => (
              <div key={d.id} className="card flex items-start gap-5 p-6">
                <div className="text-3xl font-light text-accent">{t.off(d.percent)}</div>
                <div><h3 className="font-medium">{pick(lang, d.title, d.title_en)}</h3><p className="mt-1 text-sm text-muted">{pick(lang, d.body, d.body_en)}</p>
                  <div className="mt-3 flex gap-2">{d.members_only && <span className="chip">{t.membersOnly}</span>}{d.group_min > 1 && <span className="chip">{t.groupOnly}</span>}</div></div>
              </div>
            ))}
          </div>
        ) : <p className="mt-4 text-muted">{t.dealsNone}</p>}
      </section>

      {cfg.prepaid && !!topups.length && (
        <section id="card" className="container-x py-10">
          <span className="script-accent">{t.cardScript}</span>
          <h2 className="title mt-2 text-2xl">{t.cardTitle}</h2>
          <p className="mt-3 max-w-xl text-muted">{t.cardSub}</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {topups.map((p) => (
              <div key={p.id} className="card flex flex-col items-start gap-3 p-6">
                <div className="text-sm text-muted">{pick(lang, p.name, p.name_en)}</div>
                <div className="text-3xl font-light">{eur(p.credit)}</div>
                <div className="text-sm">{t.pays(eur(p.price), eur(p.credit))}</div>
                <div className="mt-2"><BuyButton plan={p} online={cfg.online} /></div>
              </div>
            ))}
          </div>
        </section>
      )}

      {cfg.subscription && sub && (
        <section id="plan" className="container-x py-10">
          <span className="script-accent">{t.planScript}</span>
          <h2 className="title mt-2 text-2xl">{t.planTitle}</h2>
          <div className="card mt-6 flex max-w-2xl flex-col items-start gap-4 p-6">
            <p className="text-muted">{t.planSub(eur(sub.price), eur(sub.credit))}</p>
            <BuyButton plan={sub} online={cfg.online} label={t.planStart} />
          </div>
        </section>
      )}

      {cfg.gift && (
        <section className="container-x py-10">
          <span className="script-accent">{t.giftScript}</span>
          <h2 className="title mt-2 text-2xl">{t.giftTitle}</h2>
          <p className="mt-3 max-w-xl text-muted">{t.giftSub}</p>
          <Link href="/gift" className="btn-ghost mt-5">{t.giftTitle}</Link>
        </section>
      )}
    </div>
  );
}
