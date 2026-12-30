import { allowedWorkMedia, type WorkMediaKind } from "@/components/immersive/workMedia";
import { getSettings, getStaff } from "./data";
import type { SalonSettings, Staff } from "./types";
import seed from "./galleryMediaSeed.json";

export const SERVICE_GROUPS = ["nails", "hair", "brows", "lashes", "team", "other"] as const;
export type GalleryServiceGroup = (typeof SERVICE_GROUPS)[number];
export const MAX_GALLERY_MEDIA = 120;
const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const TECHNICIAN = /^[a-z0-9][a-z0-9_-]{0,80}$/i;
export type GalleryMediaEntry = {
  id: string; src: string; kind: WorkMediaKind; poster?: string; title: string; serviceGroup: GalleryServiceGroup;
  technicianId: string | null; showHome: boolean; showAbout: boolean; showService: boolean;
};
export type GalleryMediaCatalog = { revision: number; homePlacementVersion: 1; teamCategoryVersion?: 1; items: GalleryMediaEntry[] };
export type GalleryWorkItem = {
  id: string; src: string; by: string | null; slug: string | null; kind: WorkMediaKind; poster?: string;
  title: string; serviceGroup: GalleryServiceGroup;
};
export type GalleryMedia = {
  home: GalleryWorkItem[]; about: GalleryWorkItem[];
  services: Record<GalleryServiceGroup, GalleryWorkItem[]>;
  staff: Record<string, GalleryWorkItem[]>;
};
export type PublicGalleryTechnician = Pick<Staff, "id" | "name" | "slug">;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function homeMediaEligible(group: GalleryServiceGroup, kind: WorkMediaKind): boolean {
  return group !== "team" && (group === "nails" || group === "hair" || kind === "video");
}

export function homeReelOrder<T extends { kind: WorkMediaKind; serviceGroup: GalleryServiceGroup }>(items: T[]) {
  return {
    hair: [...items.filter((x) => x.serviceGroup === "hair" && x.kind === "video"),
      ...items.filter((x) => x.serviceGroup === "hair" && x.kind === "image")],
    nails: [...items.filter((x) => x.serviceGroup === "nails" && x.kind === "video"),
      ...items.filter((x) => x.serviceGroup !== "hair" && x.serviceGroup !== "nails" && x.kind === "video"),
      ...items.filter((x) => x.serviceGroup === "nails" && x.kind === "image")],
  };
}

export function readGalleryMedia(data: unknown): GalleryMediaCatalog | null {
  const value = object(object(data)?.gallery_media);
  if (!value || !Array.isArray(value.items)) return null;
  const revision = typeof value.revision === "number" && Number.isSafeInteger(value.revision) && value.revision >= 0 ? value.revision : 0;
  const legacyPlacement = value.homePlacementVersion !== 1;
  const ids = new Set<string>(), sources = new Set<string>();
  const items = value.items.slice(0,MAX_GALLERY_MEDIA).flatMap((raw): GalleryMediaEntry[] => {
    const item = object(raw);
    if (!item || typeof item.id !== "string" || !ID.test(item.id) || ids.has(item.id)
      || (item.kind !== "image" && item.kind !== "video") || !allowedWorkMedia(item.src,item.kind) || sources.has(item.src)) return [];
    let group = SERVICE_GROUPS.find((g) => g === item.serviceGroup);
    if (!group) return [];
    // These two owner-supplied group photos were filed under Other before Team
    // existed. Recognise only the byte-verified imports, never a face or caption.
    // Once the admin saves this schema, even an explicit reassignment to Other wins.
    if (value.teamCategoryVersion !== 1 && group === "other" && item.kind === "image" &&
        ["282bcaaf-9c5c-4b65-a182-aed2acc1a1f8","f203b766-01f4-4264-ad51-15c28134e9f8"].includes(item.id) &&
        item.src.endsWith("/" + item.id + ".jpg")) group = "team";
    ids.add(item.id); sources.add(item.src);
    const poster = item.kind === "video" && allowedWorkMedia(item.poster) ? item.poster : undefined;
    return [{ id:item.id,kind:item.kind,src:item.src,poster,
      title: typeof item.title === "string" ? item.title.trim().slice(0,90) : "", serviceGroup:group,
      technicianId: typeof item.technicianId === "string" && TECHNICIAN.test(item.technicianId) ? item.technicianId : null,
      // Before this version the admin could not enable brows or lashes for
      // Home. Include the already-published clips by default; later edits win.
      showHome: homeMediaEligible(group, item.kind) && (item.showHome === true ||
        (legacyPlacement && item.showAbout === true && item.kind === "video" && (group === "brows" || group === "lashes"))),
      showAbout: item.showAbout === true, showService: item.showService === true }];
  });
  return { revision, homePlacementVersion: 1, teamCategoryVersion: 1, items };
}

export function publicGalleryMedia(catalog: GalleryMediaCatalog, staff: PublicGalleryTechnician[]): GalleryMedia {
  const people = new Map(staff.map((person) => [person.id,person]));
  const media: GalleryMedia = { home:[],about:[],services:{nails:[],hair:[],brows:[],lashes:[],team:[],other:[]},staff:Object.create(null) };
  for (const entry of catalog.items) {
    const author = entry.technicianId ? people.get(entry.technicianId) : undefined;
    const item: GalleryWorkItem = { id:entry.id,src:entry.src,kind:entry.kind,poster:entry.poster,title:entry.title,
      serviceGroup:entry.serviceGroup,by:author?.name ?? null,slug:author?.slug ?? null };
    if (entry.showHome && homeMediaEligible(entry.serviceGroup, entry.kind)) media.home.push(item);
    if (entry.showAbout) media.about.push(item);
    if (entry.showService) media.services[entry.serviceGroup].push(item);
    if (author) (media.staff[author.slug] ??= []).push(item);
  }
  return media;
}

/** Static import is a one-time default, never a fallback for an intentionally emptied catalog. */
export function initialGalleryMedia(): GalleryMediaCatalog | null {
  const catalog = readGalleryMedia({gallery_media:{revision:0,items:seed.items}});
  return catalog?.items.length ? catalog : null;
}

/** When possible pass already loaded settings/staff to avoid extra DB reads. */
export async function getGalleryMedia(settings?: SalonSettings, staff?: PublicGalleryTechnician[]): Promise<GalleryMedia | null> {
  const catalog = readGalleryMedia(settings ?? await getSettings()) ?? initialGalleryMedia();
  return catalog ? publicGalleryMedia(catalog, staff ?? await getStaff()) : null;
}

/** Initially use the selected order within each type, videos first. Subsequent batches are newest first. */
export function prependGalleryBatch(current: GalleryMediaEntry[], batch: GalleryMediaEntry[]): GalleryMediaEntry[] {
  return current.length ? [...batch,...current] : [...batch.filter((item) => item.kind === "video"), ...batch.filter((item) => item.kind === "image")];
}

const MEDIA_FILES: Record<string,{kind:WorkMediaKind;mime:string;ext:string}> = {
  jpg:{kind:"image",mime:"image/jpeg",ext:"jpg"}, jpeg:{kind:"image",mime:"image/jpeg",ext:"jpg"},
  png:{kind:"image",mime:"image/png",ext:"png"}, webp:{kind:"image",mime:"image/webp",ext:"webp"},
  avif:{kind:"image",mime:"image/avif",ext:"avif"}, gif:{kind:"image",mime:"image/gif",ext:"gif"},
  mp4:{kind:"video",mime:"video/mp4",ext:"mp4"}, webm:{kind:"video",mime:"video/webm",ext:"webm"}, mov:{kind:"video",mime:"video/quicktime",ext:"mov"},
};
export function galleryUploadFormat(file: Pick<File,"name"|"type"|"size">) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const format = Object.hasOwn(MEDIA_FILES,extension) ? MEDIA_FILES[extension] : undefined;
  if (!format || !file.size || (file.type && file.type !== format.mime && file.type !== "application/octet-stream")) return null;
  return format;
}

type OriginalBucket = {
  upload(path: string, file: File, options: { contentType: string; upsert: false; cacheControl: string }): Promise<{error:unknown}>;
  getPublicUrl(path: string): {data:{publicUrl:string}};
};

/** Pass the untouched browser File directly to Storage, never through an encoder. */
export async function uploadGalleryOriginal(bucket: OriginalBucket, uid: string, itemId: string, file: File) {
  const format = galleryUploadFormat(file);
  if (!ID.test(uid) || !ID.test(itemId) || !format) throw new Error("Invalid gallery file or identity");
  const path = `${uid}/work/${itemId}.${format.ext}`;
  const {error} = await bucket.upload(path,file,{contentType:format.mime,upsert:false,cacheControl:"31536000"});
  if (error) throw error;
  const src = bucket.getPublicUrl(path).data.publicUrl;
  if (!allowedWorkMedia(src,format.kind)) throw new Error("Storage returned an invalid URL");
  return {src,kind:format.kind};
}
