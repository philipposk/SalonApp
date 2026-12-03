import { LegalPage } from "@/components/LegalPage";
import { getSettings } from "@/lib/data";
import { termsDoc } from "@/lib/legal";
import { getLang } from "@/lib/lang";

export function generateMetadata() { return { title: getLang() === "el" ? "Όροι χρήσης" : "Terms of use" }; }

export default async function Page() {
  const lang = getLang();
  return <LegalPage doc={termsDoc(await getSettings(), lang)} other={{ href: "/privacy", label: lang === "el" ? "Πολιτική απορρήτου" : "Privacy policy" }} />;
}
