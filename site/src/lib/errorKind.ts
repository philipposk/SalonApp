// Page errors are reported as one of a few fixed kinds. The raw text never leaves the phone:
// it can include private links or what somebody typed.
export type ErrorKind = "crash" | "load" | "script";

// Scripts that apps such as Instagram and Facebook add to pages opened inside them, and browser add-ons.
// The page itself keeps working, so these are not counted.
const FOREIGN = /Java (object|bridge|exception)|webkit\.messageHandlers|_AutofillCallbackHandler|instantSearchSDKJSBridge|iabjs|__gCrWeb|ResizeObserver|Script error/i;
const LOAD = /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch|Load failed|NetworkError|dynamically imported module|network connection/i;

const nameOf = (e: unknown) => (e instanceof Error && /^[A-Za-z]{3,30}$/.test(e.name) ? e.name : "Error");
const messageOf = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e ?? ""));

/** What to report for an error, or "" when it doesn't come from this site. `file` is the script that failed. */
export function errorKind(error: unknown, opts: { crashed?: boolean; file?: string; origin?: string } = {}): string {
  const text = messageOf(error);
  if (LOAD.test(text)) return "load";
  const react = text.match(/React error #(\d{3})/)?.[1];
  if (opts.crashed) return `crash:${react ? `React${react}` : nameOf(error)}`;
  if (!text || FOREIGN.test(text)) return "";
  if (opts.file && opts.origin && !opts.file.startsWith(opts.origin)) return "";
  return `script:${react ? `React${react}` : nameOf(error)}`;
}

/** Only the fixed shape is accepted, in the browser and again on the server. */
export const cleanErrorKind = (v: unknown): string => (typeof v === "string" && /^(crash|load|script)(:[A-Za-z]{3,30}\d{0,3})?$/.test(v) ? v : "");
