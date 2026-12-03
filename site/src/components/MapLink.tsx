"use client";
import { useEffect, useState, type ReactNode } from "react";

// Apple devices (iPhone, iPad, Mac) open Apple Maps; everyone else gets the
// salon's Google Maps link, which opens the Google Maps app on Android.
// The page renders with the Google link and swaps after load, so nothing
// breaks without JavaScript.
export function MapLink({ href, address, name, directions, className, children }: { href: string; address: string; name: string; directions?: boolean; className?: string; children: ReactNode }) {
  const [url, setUrl] = useState(href);
  useEffect(() => {
    const ua = navigator.userAgent;
    if (!/iPhone|iPad|iPod|Macintosh/.test(ua) || /Android/.test(ua) || !address) return;
    setUrl(directions
      ? `https://maps.apple.com/?daddr=${encodeURIComponent(address)}`
      : `https://maps.apple.com/?q=${encodeURIComponent(`${name}, ${address}`)}`);
  }, [href, address, name, directions]);
  return <a href={url} target="_blank" rel="noreferrer" className={className}>{children}</a>;
}
