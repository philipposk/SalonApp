// A small, safe calculator for the assistant: + - * / % ( ) and decimals. No names, no code.
// Every number the assistant writes that is not straight from the data has to come from here,
// so totals, averages and percentages are worked out, never guessed.
export function calculate(expr: string): number {
  const src = String(expr ?? "").replace(/\s+/g, "").replace(/,/g, ".").replace(/[×x]/g, "*").replace(/÷/g, "/");
  if (!src || src.length > 500 || /[^0-9.+\-*/%()]/.test(src)) throw new Error("only numbers and + - * / % ( ) are allowed");
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (!m) throw new Error(`a number was expected at position ${i + 1}`);
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const factor = (): number => {
    if (peek() === "-") { i++; return -factor(); }
    if (peek() === "+") { i++; return factor(); }
    if (peek() === "(") {
      i++;
      const v = expr1();
      if (peek() !== ")") throw new Error("a ) is missing");
      i++;
      return v;
    }
    return num();
  };
  const term = (): number => {
    let v = factor();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = src[i++];
      const r = factor();
      if (op === "*") v *= r;
      else if (op === "/") { if (r === 0) throw new Error("division by zero"); v /= r; }
      else { if (r === 0) throw new Error("division by zero"); v %= r; }
    }
    return v;
  };
  const expr1 = (): number => {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = src[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = expr1();
  if (i !== src.length) throw new Error(`unexpected "${src[i]}" at position ${i + 1}`);
  if (!Number.isFinite(v)) throw new Error("the result is not a number");
  return Math.round(v * 1e6) / 1e6;
}
