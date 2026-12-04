// Persisted staff and salon gallery strings are never arbitrary media URLs.
export type WorkMediaKind = "image" | "video";
const IMAGE = /\.(?:png|jpe?g|webp|gif|avif)$/i;
const VIDEO = /\.(?:mp4|webm|mov)$/i;
const PATH = /^[a-z\d][a-z\d_./-]*$/i;

// Array.filter historically passes this predicate by name, so ignore its index.
export function allowedWorkMedia(src: unknown, kind: WorkMediaKind | number = "image"): src is string {
  if (typeof src !== "string" || src.length > 2000 || /[\s\\]/u.test(src)) return false;
  const extension = kind === "video" ? VIDEO : IMAGE;
  const safePath = (path: string) => PATH.test(path) && extension.test(path)
    && !path.split("/").some((part) => !part || part === "." || part === "..");
  if (src.startsWith("/salon/")) return safePath(src.slice("/salon/".length));
  try {
    const storage = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    const prefix = `${storage.origin}/storage/v1/object/public/salon-media/`;
    return storage.protocol === "https:" && src.startsWith(prefix) && safePath(src.slice(prefix.length));
  } catch { return false; }
}
