export type HomeGallerySize = "small" | "normal" | "large";

export type HomePresentation = {
  layout: "sandwich" | "below";
  top: "hair" | "nails";
  hairSize: HomeGallerySize;
  nailsSize: HomeGallerySize;
};

const defaultPresentation: HomePresentation = {
  layout: "sandwich",
  top: "hair",
  hairSize: "small",
  nailsSize: "normal",
};

function readSize(value: unknown, fallback: HomeGallerySize): HomeGallerySize {
  return value === "small" || value === "normal" || value === "large" ? value : fallback;
}

export function readHomePresentation(settings: { home_presentation?: unknown }): HomePresentation {
  const value = settings.home_presentation;
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    layout: raw.layout === "below" || raw.layout === "sandwich" ? raw.layout : defaultPresentation.layout,
    top: raw.top === "hair" || raw.top === "nails" ? raw.top : defaultPresentation.top,
    hairSize: readSize(raw.hairSize, defaultPresentation.hairSize),
    nailsSize: readSize(raw.nailsSize, defaultPresentation.nailsSize),
  };
}

export function sameHomePresentation(a: HomePresentation, b: HomePresentation): boolean {
  return a.layout === b.layout && a.top === b.top && a.hairSize === b.hairSize && a.nailsSize === b.nailsSize;
}
