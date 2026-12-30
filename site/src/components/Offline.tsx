"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLang } from "./Lang";

/** Says when the internet is gone, and lets the browser show the salon's own page (phone, address) instead of its error page. */
export function Offline({ app }: { app: boolean }) {
  const [gone, setGone] = useState(false);
  const el = useLang() === "el"; const path = usePathname() || "/";
  useEffect(() => {
    const look = () => setGone(!navigator.onLine);
    look(); window.addEventListener("online", look); window.addEventListener("offline", look);
    return () => { window.removeEventListener("online", look); window.removeEventListener("offline", look); };
  }, []);
  useEffect(() => {
    // The app has an offline page of its own, with the client's appointments on it.
    if (app || !("serviceWorker" in navigator)) return;
    const start = () => { void navigator.serviceWorker.register("/push-sw.js", { scope: "/" }).catch(() => {}); };
    const id = window.setTimeout(start, 4000); // after everything the page needs
    return () => clearTimeout(id);
  }, [app]);
  // The salon's appointment screen says it in its own way.
  if (!gone || path.startsWith("/staff/today")) return null;
  return <p role="status" className="app-above-tabs pointer-events-none fixed inset-x-0 bottom-24 z-50 px-4 text-center text-sm"><span className="inline-block rounded-full bg-ink px-4 py-2 text-bg shadow-lg">{el ? "Δεν υπάρχει σύνδεση στο internet." : "You are not connected to the internet."}</span></p>;
}
