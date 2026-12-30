import { stem } from "./names";

// The euro check for clients, stricter than the number check: an amount must be a listed price, a total from the
// calculator, or a booking's price, however small it is, and next to a service it must be that service's price.
const EURO = /(?:€\s?(\d+(?:[.,]\d{1,2})?))|(?:(\d+(?:[.,]\d{1,2})?)\s?(?:€|ευρώ|euros?(?!\p{L})|eur(?!\p{L})))/giu;
export const eurosIn = (s: string): number[] => Array.from(s.matchAll(EURO), (m) => Number((m[1] ?? m[2]).replace(",", ".")));

export type Priced = { name?: string; name_en?: string; price?: number | string };
/** Amounts in the reply that are not in `known`. */
export const unknownEuros = (reply: string, known: number[]) => Array.from(new Set(eurosIn(reply).filter((v) => !known.some((k) => Math.abs(k - v) < 0.006))));

const SMALL = new Set(["και", "μόνο", "with", "only", "and", "για", "the", "for"].map(stem));
const stems = (s: string) => new Set((s.match(/\p{L}{3,}/gu) ?? []).map(stem).filter((w) => !SMALL.has(w)));
/** "Pedicure with polish 40€" when that service costs 19: the piece of text and the right price. Unclear wording passes. */
export function wrongPrices(reply: string, services: Priced[], totals: number[]): string[] {
  const out: string[] = [];
  for (const part of reply.split(/\n|[.;!?]\s|,\s| και | and /)) {
    const euros = eurosIn(part);
    if (euros.length !== 1 || totals.some((t) => Math.abs(t - euros[0]) < 0.006)) continue;
    const said = stems(part);
    const scored = services.map((s) => ({ s, n: Math.max(...[s.name, s.name_en].map((x) => [...Array.from(stems(x ?? ""))].filter((w) => said.has(w)).length)) }));
    const best = Math.max(0, ...scored.map((x) => x.n));
    if (!best) continue;
    const fits = scored.filter((x) => x.n === best).map((x) => x.s);
    if (!fits.some((s) => Math.abs(Number(s.price) - euros[0]) < 0.006)) out.push(`"${part.trim()}" (${fits.slice(0, 3).map((s) => `${s.name}: ${s.price}€`).join(", ")})`);
  }
  return out;
}
