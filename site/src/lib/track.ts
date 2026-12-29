// Browser side of the site's own visitor counter (see /api/hit and Admin > Traffic).
// No cookies: where the visit came from is kept in sessionStorage for this tab only.
import {deviceAction,deviceBookingsEnabled,teamMarker} from "./deviceBookings";
import { publicAnalyticsPath } from "./analytics-path";
import { cleanErrorKind } from "./errorKind";
import { appPlatform, inApp } from "./app";

export type TrackEvent = "view" | "book" | "order" | "club" | "gift" | "tryon" | "error";

const KEY = "emily-src";
type Src = { ref: string; utm: string; campaign: string };

// Where this visit came from: the ad/QR tag in the link, else the site that linked here, else direct.
function source(): Src {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return JSON.parse(saved) as Src;
  } catch {}
  const q = new URLSearchParams(location.search);
  let ref = "";
  try { const r = document.referrer ? new URL(document.referrer) : null; if (r && r.host !== location.host) ref = r.host; } catch {}
  const s: Src = { ref, utm: inApp() ? `app-${appPlatform()}` : q.get("utm_source") || q.get("src") || q.get("ref") || "", campaign: q.get("utm_campaign") || "" };
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  return s;
}

// Phones and computers that have signed in to the team area (/admin) are not counted, so the
// traffic numbers show clients only. Errors are still reported from them.
const TEAM_KEY = "emily-team-device";
// Only clear the previous booking draft saved on this browser, never actual bookings or other storage.
export const BOOKING_DETAILS_KEY = "emily-details";
export function forgetBookingDetails() { try { localStorage.removeItem(BOOKING_DETAILS_KEY); } catch {} }
export function markTeamDevice() {
  try { localStorage.setItem(TEAM_KEY, "1"); } catch {}
  forgetBookingDetails();
  if(deviceBookingsEnabled){
    // Set immediately, including when another tab is open or the network is down.
    try{document.cookie=teamMarker+"=1; Path=/; Max-Age=31536000; Secure; SameSite=Strict";}catch{}
    void deviceAction("team");
  }
}
export const isTeamDevice = () => { try { return localStorage.getItem(TEAM_KEY) === "1"; } catch { return false; } };

export function track(ev: TrackEvent, detail = "", path = typeof location !== "undefined" ? location.pathname : "/") {
  if (typeof window === "undefined") return;
  const safePath = publicAnalyticsPath(path, location.search);
  if (!safePath || !publicAnalyticsPath(location.pathname, location.search)) return;
  if (navigator.webdriver) return; // automated browsers
  if (ev !== "error" && isTeamDevice()) return;
  const kind = ev === "error" ? cleanErrorKind(detail) : "";
  const body = JSON.stringify({ ev, path: safePath, ...(kind ? { kind } : {}), lang: document.documentElement.lang, ...source() });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon("/api/hit", new Blob([body], { type: "application/json" }))) return;
  } catch {}
  fetch("/api/hit", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
}
