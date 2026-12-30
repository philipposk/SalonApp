import { notFound } from "next/navigation";
import { GiftView } from "@/components/Club";
import { clubCfg, getPlans } from "@/lib/club";
import { clubDicts } from "@/lib/i18n-club";
import { getSettings } from "@/lib/data";
import { getLang } from "@/lib/lang";

export async function generateMetadata() { return { title: clubDicts[(await getLang())].giftTitle }; }

export default async function Page() {
  const [settings, plans] = await Promise.all([getSettings(), getPlans()]);
  const cfg = clubCfg(settings);
  if (!cfg.enabled || !cfg.gift) notFound();
  return <GiftView plans={plans.filter((p) => p.kind === "gift")} online={cfg.online} />;
}
