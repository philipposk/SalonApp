import { LegalPage } from "@/components/LegalPage";
import { getSettings } from "@/lib/data";
import { privacyDoc } from "@/lib/legal";
import { getLang } from "@/lib/lang";

export function generateMetadata() { return { title: getLang() === "el" ? "Πολιτική απορρήτου" : "Privacy policy" }; }

export default async function Page() {
  const lang = getLang();
  return <LegalPage doc={privacyDoc(await getSettings(), lang)} other={{ href: "/terms", label: lang === "el" ? "Όροι χρήσης" : "Terms of use" }} />;
}
