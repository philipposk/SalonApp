import { smallPhoto } from "@/lib/smallPhoto";
import { allowedWorkMedia } from "./workMedia";

export type WorkItem = {
  src: string;
  by: string | null;
  slug: string | null;
  kind?: "image" | "video";
  poster?: string;
  title?: string;
};

// Gallery instances share one lease. Opening any viewer stops a background
// preview, including on pages where two galleries fit in one viewport.
let preview: { owner: symbol; pause: () => void } | null = null;
let lightboxes = 0;
export const isPreviewOwner = (owner: symbol) => preview?.owner === owner;
export const inlinePreviewAllowed = () => lightboxes === 0;
export function claimInlinePreview(owner: symbol, pause: () => void) {
  if (!inlinePreviewAllowed()) return false;
  if (preview?.owner !== owner) preview?.pause();
  preview = { owner, pause };
  return true;
}
export function releaseInlinePreview(owner: symbol) {
  if (isPreviewOwner(owner)) preview = null;
}
export function holdInlinePreviews() {
  lightboxes++;
  preview?.pause();
  return () => { lightboxes--; };
}

/** Photos rendered before this catalogue existed remain legacy images. */
export function playableWork(items: WorkItem[]): WorkItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!allowedWorkMedia(item.src, item.kind) || seen.has(item.src)) return false;
    seen.add(item.src);
    return true;
  });
}

export function workStill(item: WorkItem): string | undefined {
  if (item.kind !== "video") return smallPhoto(item.src);
  return item.poster && allowedWorkMedia(item.poster) ? smallPhoto(item.poster) : undefined;
}

export function workLabel(item: WorkItem, { alt, by, lang }: { alt: string; by: string; lang: string }, index: number, count: number) {
  return `${item.title || alt}${item.kind === "video" ? lang === "el" ? ", βίντεο" : ", video" : ""}, ${index + 1}/${count}${item.by ? `, ${by} ${item.by}` : ""}`;
}

export function WorkPlayMark() {
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] grid place-items-center">
    <span className="grid size-10 place-items-center rounded-full border border-white/60 bg-black/70 text-white shadow-sm">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
    </span>
  </span>;
}

// Keep the full upload on disk, but frame this imported reel below its top caption on Home.
export const homeClipPosition = (item?: WorkItem) =>
  item?.kind === "video" && item.src.endsWith("/fd56775c-d292-4da3-a643-1ba8a76cb74a.mp4") ? "center bottom" : undefined;

/** In static gallery layouts, visitors opt in to motion through native inline controls. */
export function InlineWorkVideo({ item, label }: { item: WorkItem; label: string }) {
  return <video src={item.src} poster={workStill(item)}
    controls playsInline preload="none" disablePictureInPicture aria-label={label}
    style={{ objectPosition: homeClipPosition(item) }}
    className="block aspect-[4/5] w-full rounded-xl bg-black object-cover" />;
}
