// The iPhone and Android app (see /mobile) shows this site inside a small native shell.
// It adds "EmilyApp/<version>" to the browser name, so the server can draw the app's own
// layout (tab bar, no footer) and the browser code can use the phone's features.
export const APP_MARK = "EmilyApp/";
export const isAppUA = (ua: string | null | undefined) => !!ua && ua.includes(APP_MARK);
export const inApp = () => typeof navigator !== "undefined" && isAppUA(navigator.userAgent);
export const appPlatform = (): "ios" | "android" => (/Android/.test(navigator.userAgent) ? "android" : "ios");

type Bridge = { nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown> };

/** Calls a feature of the phone. Gives null outside the app, or when the phone says no. */
export async function native<T = unknown>(plugin: string, method: string, options: unknown = {}): Promise<T | null> {
  if (!inApp()) return null;
  const cap = (window as unknown as { Capacitor?: Bridge }).Capacitor;
  if (!cap?.nativePromise) return null;
  try { return ((await cap.nativePromise(plugin, method, options)) ?? {}) as T; } catch { return null; }
}

export const tap = () => void native("Haptics", "impact", { style: "LIGHT" });
export const buzzDone = () => void native("Haptics", "notification", { type: "SUCCESS" });

const toBase64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = no; r.readAsDataURL(b); });

// "Save" links can't download inside an app, so the picture opens in the phone's share sheet (Save image, Messages…).
export async function sharePicture(href: string, name: string) {
  const data = await toBase64(await (await fetch(href)).blob());
  const file = await native<{ uri: string }>("Filesystem", "writeFile", { path: name, data, directory: "CACHE" });
  if (file?.uri) await native("Share", "share", { files: [file.uri] });
}
