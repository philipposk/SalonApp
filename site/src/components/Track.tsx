"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { errorKind } from "@/lib/errorKind";
import { track } from "@/lib/track";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { publicAnalyticsPath } from "@/lib/analytics-path";

function beforeSend<T extends { url: string; route?: string }>(event: T): T | null {
  try {
    const current = new URL(location.href);
    const url = new URL(event.url, current.origin);
    if (url.origin !== current.origin || current.hash.includes("=") || !publicAnalyticsPath(current.pathname, current.search)) return null;
    const path = publicAnalyticsPath(url.pathname, url.search);
    if (!path) return null;
    return { ...event, url: new URL(path, current.origin).href, ...(event.route ? { route: path } : {}) };
  } catch { return null; }
}

// Counts each page view, and reports script errors so the team sees them under Admin > Traffic.
export function Track() {
  const path = usePathname();
  useEffect(() => { track("view", "", path); }, [path]);
  useEffect(() => {
    let sent = 0;
    const report = (error: unknown, file?: string) => { const kind = errorKind(error, { file, origin: location.origin }); if (kind && sent++ < 3) track("error", kind); };
    const onErr = (e: ErrorEvent) => report(e.error ?? e.message, e.filename);
    const onRej = (e: PromiseRejectionEvent) => report(e.reason);
    window.addEventListener("error", onErr); window.addEventListener("unhandledrejection", onRej);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); };
  }, []);
  if (!publicAnalyticsPath(path)) return null;
  return <><Analytics beforeSend={beforeSend} /><SpeedInsights beforeSend={beforeSend} /></>;
}
