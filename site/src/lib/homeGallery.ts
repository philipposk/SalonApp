import { allowedWorkMedia } from "@/components/immersive/workMedia";
import type { GalleryLayout } from "./types";

export type HomeGalleryKind = "hair" | "nails";
export type HomeGalleryItem = { src: string; by: string | null; slug: string | null };
export type HomeGalleryRow = {
  kind: HomeGalleryKind;
  layout: GalleryLayout | null;
  visible: boolean;
  added: string[];
  hidden: string[];
  revision: number;
};
export const MAX_ADDED_PHOTOS = 120;
export function readHomeGalleryRow(data: { home_galleries?: unknown }, kind: HomeGalleryKind): HomeGalleryRow {
  const galleries = data.home_galleries;
  const raw = galleries && typeof galleries === "object" ? (galleries as Partial<Record<HomeGalleryKind, Partial<HomeGalleryRow>>>)[kind] : undefined;
  const paths = (list: unknown, max: number): string[] => Array.isArray(list) ? [...new Set(list.filter(allowedWorkMedia))].slice(0, max) : [];
  return {
    kind, layout: raw?.layout === "wheel" || raw?.layout === "grid" || raw?.layout === "filmstrip" ? raw.layout : null,
    visible: raw?.visible !== false, added: paths(raw?.added, MAX_ADDED_PHOTOS), hidden: paths(raw?.hidden, 1000),
    revision: typeof raw?.revision === "number" && Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
  };
}

export function homeGalleryLayout(kind: HomeGalleryKind, saved?: GalleryLayout | null, oldNails?: GalleryLayout): GalleryLayout {
  const setting = saved ?? (kind === "nails" ? oldNails : undefined);
  return setting === "wheel" || setting === "filmstrip" || setting === "grid" ? setting : kind === "hair" ? "filmstrip" : "wheel";
}

export function homeGalleryItems(base: HomeGalleryItem[], row?: HomeGalleryRow): HomeGalleryItem[] {
  const muted = new Set(row?.hidden ?? []);
  const seen = new Set<string>();
  const added = (row?.added ?? []).map((src) => ({ src, by: null, slug: null }));
  return [...added, ...base.filter(({ src }) => !muted.has(src))].filter(({ src }) => {
    if (!allowedWorkMedia(src) || seen.has(src)) return false;
    seen.add(src);
    return true;
  });
}

/** Unlink assets from one gallery, never remove a shared storage object. */
export function homeGalleryDelta(base: HomeGalleryItem[], next: string[], previouslyHidden: string[]) {
  const kept = new Set(next.filter(allowedWorkMedia));
  const old = new Set(base.map(({ src }) => src).filter(allowedWorkMedia));
  return {
    added: [...kept].filter((src) => !old.has(src)),
    hidden: [...new Set([...previouslyHidden, ...old])].filter((src) => allowedWorkMedia(src) && !kept.has(src)),
  };
}
