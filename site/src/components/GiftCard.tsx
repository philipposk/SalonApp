import type { Lang } from "@/lib/i18n";
import { eur } from "@/lib/money";

// The four gift card looks. The same component draws the card on the gift page, on the link the buyer shares, and in print.
export const GIFT_STYLES = ["marble", "deep", "ribbon", "note"] as const;
export type GiftStyle = (typeof GIFT_STYLES)[number];
export const giftStyle = (s?: string | null): GiftStyle => ((GIFT_STYLES as readonly string[]).includes(s ?? "") ? (s as GiftStyle) : "marble");
export const giftCodeText = (code: string) => code.replace(/[^A-Za-z0-9]/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1-");

const Logo = () => <div className="logo"><b>Emily</b><i>Nail Bar</i></div>;
const Bow = () => (
  <svg viewBox="0 0 120 70" fill="#60171d" aria-hidden="true">
    <path d="M60 35C44 8 14 4 8 18c-5 12 14 26 52 17Zm0 0c16-27 46-31 52-17 5 12-14 26-52 17Z" />
    <path d="M60 35 40 68l12-4 4 6 8-30Zm0 0 20 33-12-4-4 6-8-30Z" opacity=".92" />
    <circle cx="60" cy="35" r="8" />
  </svg>
);

export function GiftCardFace({ style, amount, title, to, code, lang, className = "" }: { style?: string | null; amount: number; title?: string | null; to?: string | null; code?: string | null; lang: Lang; className?: string }) {
  const s = giftStyle(style); const el = lang === "el";
  const label = el ? "ΔΩΡΟΚΑΡΤΑ" : "Gift card";
  const name = (to ?? "").trim();
  const value = title ? <div className="amt t">{title}</div> : <div className="amt">{eur(amount)}</div>;
  const codeLine = code ? <div className="code">{giftCodeText(code)}</div> : null;
  if (s === "note") return (
    <div className={`gc note ${className}`}><div className="in">
      <span className="lab">Emily Nail Bar</span>
      <span className="big">{name ? `${el ? "Για" : "For"} ${name}` : el ? "Με αγάπη" : "With love"}</span>
      {value}<span className="lab">{label}</span>{codeLine}
    </div></div>
  );
  if (s === "ribbon") return (
    <div className={`gc ribbon ${className}`}><div className="in"><Logo />
      <div className="row"><div><div className="lab">{label}</div>{value}{codeLine}</div></div>
    </div><Bow /></div>
  );
  return (
    <div className={`gc ${s} ${className}`}><div className="in">
      <div className="top"><Logo /><div className="lab">{label}</div></div>
      <div className="row"><div>{value}{codeLine}</div><div className="to">{name ? `${el ? "για" : "for"} ${name}` : ""}</div></div>
    </div></div>
  );
}
