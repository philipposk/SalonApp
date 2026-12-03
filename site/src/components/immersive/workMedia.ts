// Staff gallery values are editable. Never turn arbitrary stored strings into links.
export function allowedWorkMedia(src: string): boolean {
  if (typeof src !== "string" || /[\s\\]/u.test(src)) return false;
  if (src.startsWith("/salon/")) {
    return /^\/salon\/[a-zA-Z0-9][a-zA-Z0-9_./-]*\.(?:png|jpe?g|webp|gif|avif)$/i.test(src)
      && !src.split("/").some((part) => part === "." || part === "..");
  }
  try {
    const url = new URL(src);
    const storage = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    return url.protocol === "https:" && url.origin === storage.origin && !url.username && !url.password
      && url.pathname.startsWith("/storage/v1/object/public/salon-media/");
  } catch { return false; }
}
