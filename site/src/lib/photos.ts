import fs from "node:fs";
import path from "node:path";

// Photos from the salon's own social pages, saved under public/salon/ with a manifest.
export type SalonPhoto = { file: string; kind: "profile" | "work" | "interior" | "person" | "promo"; caption?: string; date?: string; person?: string | null };

export function salonPhotos(): SalonPhoto[] {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "public", "salon", "manifest.json"), "utf8");
    const list = JSON.parse(raw) as SalonPhoto[];
    return list.filter((p) => p && typeof p.file === "string").map((p) => ({ ...p, file: p.file.startsWith("/") ? p.file : `/salon/${p.file}` }));
  } catch {
    return [];
  }
}
