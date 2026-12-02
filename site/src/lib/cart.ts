"use client";
import { useCallback, useEffect, useState } from "react";
import type { CartLine } from "./types";

// The shopping bag lives in this browser only (localStorage), shared across tabs.
const KEY = "emily-bag";
const EVT = "emily-bag";

function read(): CartLine[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter((l) => l && typeof l.id === "string" && l.qty > 0) : []; } catch { return []; }
}
function write(lines: CartLine[]) {
  try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVT));
}

export function useBag() {
  const [lines, setLines] = useState<CartLine[]>([]);
  useEffect(() => {
    const f = () => setLines(read());
    f(); window.addEventListener(EVT, f); window.addEventListener("storage", f);
    return () => { window.removeEventListener(EVT, f); window.removeEventListener("storage", f); };
  }, []);
  const setQty = useCallback((id: string, qty: number) => {
    const cur = read().filter((l) => l.id !== id);
    write(qty > 0 ? [...cur, { id, qty: Math.min(qty, 20) }] : cur);
  }, []);
  const add = useCallback((id: string, n = 1) => { const cur = read().find((l) => l.id === id)?.qty ?? 0; setQty(id, cur + n); }, [setQty]);
  const clear = useCallback(() => write([]), []);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  return { lines, count, add, setQty, clear };
}

