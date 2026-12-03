import QRCode from "qrcode";
import { getSettings } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "QR poster", robots: { index: false } };

// A4 poster for the shop: a big QR code to the booking page. Admin > Salon info links here.
export default async function PosterPage() {
  const s = await getSettings();
  const url = `${SITE_URL}/book`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#3c141b", light: "#0000" } });
  const [first, ...rest] = s.name.split(" ");
  return (
    <div className="poster-wrap container-x py-8">
      <style>{`@page { size: A4; margin: 0 }
@media print { header, footer, .fx-canvas, [data-noprint] { display: none !important } body { background: #fff !important } main { padding: 0 !important } .poster-wrap { padding: 0 !important; max-width: none !important } html, body { height: 297mm; overflow: hidden }
  .poster { box-shadow: none !important; border: 0 !important; margin: 0 !important; width: 210mm !important; height: 297mm !important; max-width: none !important; border-radius: 0 !important } }`}</style>
      <div data-noprint className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">Print on A4 (or bigger) and put it by the door or the desk. The code opens {url}.</p>
        <PrintButton />
      </div>
      <div className="poster mx-auto flex aspect-[210/297] w-full max-w-[560px] flex-col [container-type:inline-size] items-center justify-between rounded-2xl border border-gold/40 bg-white px-[8%] py-[9%] text-center text-[#3c141b] shadow-2xl">
        <div className="flex flex-col items-center leading-none">
          <span className="font-script text-[17cqw] leading-[.8]">{first}</span>
          <span className="mt-[2.5cqw] text-[2.6cqw] font-medium uppercase tracking-[.5em]">{rest.join(" ")}</span>
        </div>
        <div className="w-full">
          <div className="whitespace-nowrap text-[6.4cqw] font-semibold tracking-tight">Κλείστε ραντεβού online</div>
          <div className="mt-[1cqw] text-[3.4cqw] opacity-70">Book your appointment online</div>
          <div className="mx-auto mt-[6cqw] w-[64%]" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="mt-[5cqw] text-[3.8cqw] font-medium tracking-wide">{url.replace(/^https?:\/\//, "")}</div>
        </div>
        <div className="text-[2.9cqw] opacity-75">
          {s.phone && <div>Τηλ. {s.phone}</div>}
          {s.instagram && <div className="mt-1">Instagram @{s.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/@]/g, "")}</div>}
        </div>
      </div>
    </div>
  );
}
