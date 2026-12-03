"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { track } from "@/lib/track";

// Counts each page view, and reports script errors so the team sees them under Admin > Traffic.
export function Track() {
  const path = usePathname();
  useEffect(() => { track("view", "", path); }, [path]);
  useEffect(() => {
    let sent = 0;
    const report = (msg: string) => { if (sent++ < 3 && msg && !/ResizeObserver|Script error/.test(msg)) track("error", msg); };
    const onErr = (e: ErrorEvent) => report(`${e.message} ${e.filename ? `@ ${e.filename.split("/").pop()}:${e.lineno}` : ""}`.trim());
    const onRej = (e: PromiseRejectionEvent) => report(`unhandled: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`);
    window.addEventListener("error", onErr); window.addEventListener("unhandledrejection", onRej);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); };
  }, []);
  return null;
}
