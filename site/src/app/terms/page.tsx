import { LegalPage } from "@/components/LegalPage";
import { getSettings } from "@/lib/data";
import { termsDoc } from "@/lib/legal";
import { getLang } from "@/lib/lang";

export async function generateMetadata() { return { title: (await getLang()) === "el" ? "Όροι χρήσης" : "Terms of use" }; }

export default async function Page() {
  const lang = (await getLang());
  const el = lang === "el";
  return (
    <>
      <LegalPage doc={termsDoc(await getSettings(), lang)} other={{ href: "/privacy", label: el ? "Πολιτική απορρήτου" : "Privacy policy" }} />
      <section id="try-on" className="container-x max-w-3xl scroll-mt-24 border-t border-line pb-12 pt-8 leading-relaxed">
        <h2 className="text-lg font-semibold">{el ? "Εικονική δοκιμή και άδειες" : "Virtual try-on and credits"}</h2>
        <p className="mt-3 text-sm text-muted">{el ? "Οι δοκιμές είναι ενδεικτικές. Οι αποχρώσεις διαφέρουν ανάλογα με την οθόνη και τον φωτισμό. Η δοκιμή νυχιών γίνεται στη συσκευή σου. Για τη δοκιμή μαλλιών με AI αποστέλλεται η φωτογραφία σου μόνο με τη συγκατάθεσή σου." : "Try-ons are a guide only. Colours vary by screen and lighting. Nail try-on runs on your device. The AI hair preview sends your photo only with your consent."}</p>
        <p className="mt-3 text-sm text-muted">
          {el ? "Εντοπισμός νυχιών: " : "Nail detection: "}
          <a className="underline" href="https://huggingface.co/mnemic/nails_seg_yolov8">mnemic/nails_seg_yolov8</a>
          {" · "}
          <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          {el ? ". Εξαγωγή σε ONNX και κβαντοποίηση 8 bit από το " : ". Converted to ONNX and quantized to 8 bits by "}
          <a className="underline" href="https://github.com/talentJay-ux/nail-tryon">talentJay-ux/nail-tryon</a>
          {". "}
          <a className="underline" href="/models/ATTRIBUTION.md">{el ? "Πλήρεις αναφορές" : "Full model credits"}</a>
        </p>
      </section>
    </>
  );
}
