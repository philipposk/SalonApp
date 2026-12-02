export const eur = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
