// What the browser knows about the connection. iPhones don't tell; there everything loads as usual.
type Connection = { saveData?: boolean; effectiveType?: string };
export function slowInternet(): boolean {
  if (typeof navigator === "undefined") return false;
  const c = (navigator as Navigator & { connection?: Connection }).connection;
  return !!c && (c.saveData === true || /2g|3g/.test(c.effectiveType ?? ""));
}

/** Did a request fail because it never got through (no signal, or no answer in time)? */
export function lostConnection(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const e = (error ?? {}) as { name?: string; message?: string };
  return /Failed to fetch|Load failed|NetworkError|network connection|TimeoutError|AbortError|timed out|fetch failed/i.test(`${e.name ?? ""} ${e.message ?? ""} ${typeof error === "string" ? error : ""}`);
}
