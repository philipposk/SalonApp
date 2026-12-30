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
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: everyPage }, ...["/gift/:code", "/book/manage"].map((source) => ({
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
