// Gallery cards are about 200 points wide, but the salon's photos are full size (up to 500 KB each).
// The site's own resizer (see images in next.config.mjs) sends a copy that fits the card.
// Opening a photo still shows the original.
const RESIZABLE = /\.(?:jpe?g|png|webp|avif)$/i;

export function smallPhoto(src: string, width: 384 | 640 | 1080 = 640): string {
  const store = `${process.env.NEXT_PUBLIC_SUPABASE_URL || "-"}/storage/v1/object/public/salon-media/`;
  return RESIZABLE.test(src) && (src.startsWith("/salon/") || src.startsWith(store))
    ? `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75` : src;
}

/** The original address of a resized photo, or "" when it isn't one. */
export function fullPhoto(src: string): string {
  try {
    const u = new URL(src, "https://x.invalid");
    return u.pathname === "/_next/image" ? u.searchParams.get("url") ?? "" : "";
  } catch { return ""; }
}
