import type { WorkItem } from "@/components/immersive/workItem";
import { allowedWorkMedia } from "@/components/immersive/workMedia";
import type { GalleryServiceGroup, GalleryWorkItem } from "./galleryMedia";

export type WorkGroup = { key: GalleryServiceGroup; items: WorkItem[] };
const order: GalleryServiceGroup[] = ["nails", "team", "hair", "brows", "lashes", "other"];

/** Only feed this function public About entries; catalog labels win over archive labels. */
export function workCategories(managed: GalleryWorkItem[], archive: { hair: WorkItem[]; nails: WorkItem[] }, hiddenSources: string[] = []): WorkGroup[] {
  const groups = new Map(order.map(key => [key, [] as WorkItem[]]));
  const seen = new Set(hiddenSources);
  function add(key: GalleryServiceGroup, item: WorkItem) {
    if (seen.has(item.src) || !allowedWorkMedia(item.src, item.kind)) return;
    groups.get(key)?.push(item); seen.add(item.src);
  }
  for (const item of managed) add(item.serviceGroup, item);
  // team-wide.jpg crops this same photo; never render it as a second work.
  add("team", { src: "/salon/team.jpg", by: null, slug: null });
  archive.hair.forEach(item => add("hair", item));
  archive.nails.forEach(item => {
    // Untyped staff uploads aren't necessarily manicures. Keep them in Other
    // unless a managed record or a first-party archive already identifies them.
    const fromArchive = /^\/salon\/(?:more\/)?work-/i.test(item.src);
    add(fromArchive ? "nails" : "other", item);
  });
  return [...groups].flatMap(([key, items]) => items.length ? [{key,
    items: [...items.filter(item => item.kind === "video"), ...items.filter(item => item.kind !== "video")]
  }] : []);
}
