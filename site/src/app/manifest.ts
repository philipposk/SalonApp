import type { MetadataRoute } from "next";

/** Add from the canonical salon domain to keep visits, booking and studio in the app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Emily Nail Bar",
    short_name: "Emily",
    lang: "el",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f8f2ed",
    theme_color: "#f8f2ed",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
