import fs from "node:fs";
import path from "node:path";
import type { Staff } from "./types";

// Photos from the salon's own social pages, saved under public/salon/ with a manifest.
export type SalonPhoto = { file: string; kind: "hair" | "profile" | "work" | "interior" | "person" | "promo"; caption?: string; date?: string; person?: string | null };

export function salonPhotos(): SalonPhoto[] {
  // manifest.json: the first picks; more/manifest.json: the wider Instagram set (newest first).
  // Older "interior" shots in more/ show the salon before its Nov 2026 renovation, so only their work photos are used.
  const read = (rel: string, kinds?: SalonPhoto["kind"][]): SalonPhoto[] => {
    try {
      const list = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public", "salon", rel), "utf8")) as SalonPhoto[];
      return list
        .filter((p) => p && typeof p.file === "string" && (!kinds || kinds.includes(p.kind)))
        .map((p) => ({ ...p, file: p.file.startsWith("/") ? p.file : `/salon/${p.file}` }));
    } catch {
      return [];
    }
  };
  return [...read("manifest.json"), ...read("more/manifest.json", ["work"]), ...read("hair/manifest.json", ["hair"])];
}

// The salon's existing archive plus homepage photos explicitly supplied by the owner.
const APPROVED_ARCHIVE_HAIR = [
  "/salon/more/work-DIMYp25szuk-1.jpg",
  "/salon/work-Dc_qY-rjLRN.jpg",
];
export function homeGalleryDefaults(staff: Pick<Staff, "name" | "slug" | "gallery">[]) {
  const sources = salonPhotos();
  const files = new Set(sources.map(({ file }) => file));
  const uploads = sources.filter(({ file, kind }) => kind === "hair" && file.startsWith("/salon/hair/")).map(({ file }) => file);
  const knownHair = new Set([...APPROVED_ARCHIVE_HAIR, ...uploads]);
  return {
    hair: [...new Set([...uploads, ...APPROVED_ARCHIVE_HAIR])].filter((src) => files.has(src)).map((src) => ({ src, by: null, slug: null })),
    nails: salonWorkPhotos(staff).filter(({ src }) => !knownHair.has(src)),
  };
}

// Use the same portfolio and ordering on both the landing page and About.
export function salonWorkPhotos(staff: Pick<Staff, "name" | "slug" | "gallery">[]) {
  const photos = [
    ...staff.flatMap((person) => person.gallery.map((src) => ({ src, by: person.name, slug: person.slug }))),
    ...salonPhotos().filter((photo) => photo.kind === "work").map((photo) => ({ src: photo.file, by: null, slug: null })),
  ];
  const seen = new Set<string>();
  return photos.filter(({ src }) => {
    if (seen.has(src)) return false;
    seen.add(src);
    return true;
  });
}

// A stable, balanced shuffle of uncredited salon work. This is display-only:
// no photo is assigned to an artist or written into any staff gallery.
export function salonInspirationByStaff(staff: Pick<Staff, "id" | "gallery">[]): Record<string, string[]> {
  const ids = [...new Set(staff.map((person) => person.id))].sort();
  if (!ids.length) return {};
  const claimed = new Set(staff.flatMap((person) => person.gallery));
  const images = [...new Set(salonPhotos().filter((photo) => photo.kind === "work" && !photo.person && !claimed.has(photo.file)).map((photo) => photo.file))];
  const order = (value: string) => {
    let n = 2166136261;
    for (let i = 0; i < value.length; i++) n = Math.imul(n ^ value.charCodeAt(i), 16777619);
    return n >>> 0;
  };
  images.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const groups = new Map(ids.map((id) => [id, [] as string[]]));
  images.forEach((src, index) => groups.get(ids[index % ids.length])?.push(src));
  return Object.fromEntries(groups);
}
