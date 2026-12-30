import { AccountView } from "@/components/Club";
import { clubCfg, getPlans } from "@/lib/club";
import { clubDicts } from "@/lib/i18n-club";
import { getSettings } from "@/lib/data";
import { getLang } from "@/lib/lang";

export async function generateMetadata() { return { title: clubDicts[(await getLang())].account, robots: { index: false } }; }

export default async function Page() {
  const [settings, plans] = await Promise.all([getSettings(), getPlans()]);
  return <AccountView cfg={clubCfg(settings)} plans={plans} />;
}
