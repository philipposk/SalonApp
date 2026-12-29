// This browser's side of the team's notifications.
export type PushSupport = "ok" | "install" | "blocked" | "none";

/** iPhones only allow notifications for a site that was added to the Home Screen and opened from there. */
export function pushSupport(): PushSupport {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return iphone && !installed ? "install" : "none";
  return Notification.permission === "denied" ? "blocked" : "ok";
}

export async function currentPush(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager?.getSubscription()) ?? null;
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Call straight from the tap: the browser shows its question only then. */
export async function subscribePush(key: string): Promise<PushSubscription> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("denied");
  await navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

export const pushKeys = (s: PushSubscription) => {
  const { keys } = s.toJSON();
  return { p_endpoint: s.endpoint, p_p256dh: keys?.p256dh ?? "", p_auth: keys?.auth ?? "" };
};
