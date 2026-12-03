import fs from "node:fs";
import path from "node:path";
import type { Staff } from "./types";

// Photos from the salon's own social pages, saved under public/salon/ with a manifest.
export type SalonPhoto = { file: string; kind: "profile" | "work" | "interior" | "person" | "promo"; caption?: string; date?: string; person?: string | null };

export function salonPhotos(): SalonPhoto[] {
  // manifest.json: the first picks; more/manifest.json: the wider Instagram set (newest first).
  // Older "interior" shots in more/ show the salon before its Nov 2026 renovation, so only their work photos are used.
  const read = (rel: string, onlyWork: boolean): SalonPhoto[] => {
    try {
      const list = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public", "salon", rel), "utf8")) as SalonPhoto[];
      return list
        .filter((p) => p && typeof p.file === "string" && (!onlyWork || p.kind === "work"))
        .map((p) => ({ ...p, file: p.file.startsWith("/") ? p.file : `/salon/${p.file}` }));
    } catch {
      return [];
    }
  };
  return [...read("manifest.json", false), ...read("more/manifest.json", true)];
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
