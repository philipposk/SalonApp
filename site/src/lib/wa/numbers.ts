// The number check, after the deal agents' assistant: every figure in a reply must come from
// something the turn actually saw (a data answer, a calculator result, the admin's own message,
// today's date). A figure from nowhere means the model guessed, and the reply is sent back once
// to be fixed. Small counts, times, dates and years are not checked.

// a date needs a real day and month ("45.50" is money, not a date)
const DATE = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/\d{2,4})?\b|\b(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.\d{2,4}\b/g;
const TIME = /\b\d{1,2}:\d{2}\b/g;
const NUM = /\d[\d.,]*\d|\d/g;

function candidates(tok: string): number[] {
  const out = new Set<number>();
  const plain = tok.replace(/[.,]/g, "");
  out.add(Number(plain));
  const lastDot = tok.lastIndexOf("."), lastComma = tok.lastIndexOf(",");
  const dec = Math.max(lastDot, lastComma);
  if (dec > 0) {
    // the last separator as the decimal point, the others as thousands
    out.add(Number(tok.slice(0, dec).replace(/[.,]/g, "") + "." + tok.slice(dec + 1)));
  }
  return Array.from(out).filter(Number.isFinite);
}

export type Backing = { values: number[]; digits: string };

export function backingFrom(texts: string[]): Backing {
  const values = new Set<number>();
  let digits = "";
  for (const t of texts) {
    for (const m of t.match(NUM) ?? []) for (const v of candidates(m)) values.add(Math.round(v * 100) / 100);
    digits += " " + t.replace(/[^\d]+/g, " ") + " " + t.replace(/(\d)[\s\-().+]+(?=\d)/g, "$1").replace(/[^\d]+/g, " ");
  }
  return { values: Array.from(values), digits };
}

function backed(v: number, b: Backing): boolean {
  for (const x of b.values) {
    if (Math.abs(x - v) < 0.006) return true;
    if (Math.round(x) === v || Math.round(x * 10) / 10 === v) return true; // the reply rounded a figure
    if (Math.abs(Math.abs(x) - Math.abs(v)) < 0.006) return true; // a minus written as words ("down 12")
  }
  return false;
}

export function unbackedNumbers(reply: string, b: Backing): string[] {
  const text = reply.replace(DATE, " ").replace(TIME, " ");
  const bad: string[] = [];
  for (const tok of text.match(NUM) ?? []) {
    const plain = tok.replace(/[.,]+$/, ""); // a full stop or comma after a number
    if (!plain) continue;
    const vals = candidates(plain);
    if (vals.some((v) => Number.isInteger(v) && v >= 0 && v <= 12)) continue; // small counts
    if (vals.some((v) => Number.isInteger(v) && v >= 2020 && v <= 2040)) continue; // years
    const d = plain.replace(/[.,]/g, "");
    if (d.length >= 6 && b.digits.includes(d)) continue; // phone numbers, card codes, ids
    if (vals.some((v) => backed(v, b))) continue;
    if (!bad.includes(plain)) bad.push(plain);
  }
  return bad;
}
