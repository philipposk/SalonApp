import { withBotId } from "botid/next/config";

// The browser may only talk to this site, the salon's database and Vercel's visitor counter.
// This also stops the hand-tracking library from sending usage numbers to Google, so the
// try-on page's promise that nothing leaves the device stays true.
const supabase = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin; } catch { return ""; } })();
const connect = ["'self'", "blob:", "data:", supabase, supabase.replace(/^http/, "ws"), "https://vitals.vercel-insights.com", "https://va.vercel-scripts.com"].filter(Boolean).join(" ");
const everyPage = [
  // Local development needs its own reload connection.
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: `connect-src ${connect}; frame-ancestors 'self'; base-uri 'self'; object-src 'none'` }] : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Only the galleries use the picture resizer (lib/smallPhoto.ts), for the salon's own photos.
  // A photo's address never gets a new picture, so a resized copy is kept for a month.
  images: {
    deviceSizes: [640, 828, 1080], imageSizes: [384], minimumCacheTTL: 2678400,
    remotePatterns: supabase ? [{ protocol: "https", hostname: new URL(supabase).hostname, pathname: "/storage/v1/object/public/salon-media/**" }] : [],
  },
  async headers() {
    // Photos and versioned models: the phone keeps them, instead of asking for each one again on every visit.
    const keep = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }];
    return [{ source: "/:path*", headers: everyPage },
      ...["/salon/:path*.(jpg|jpeg|png|webp|avif)", "/staff-avatars/:path*", "/models/:file(.+-v\\d+\\..+)", "/:file(studio-.+\\.webp)", "/logo.png"].map((source) => ({ source, headers: keep })),
      ...["/gift/:code", "/book/manage"].map((source) => ({
      source,
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }))];
  },
};
// Adds the addresses the quiet human check on the booking form uses, all on this site's own name.
export default withBotId(nextConfig);
