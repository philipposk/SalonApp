"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

const homeSections = new Map([
  ["#about", "/about"], ["#studio", "/about"], ["#team", "/about#team"],
  ["#gallery", "/about#gallery"], ["#services", "/services"], ["#visit", "/visit"],
]);

export function LegacyHomeLinks() {
  const router = useRouter();
  useEffect(() => {
    const target = homeSections.get(window.location.hash);
    if (target) router.replace(target);
  }, [router]);
  return null;
}
