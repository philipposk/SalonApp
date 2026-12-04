export type HomeGallerySize = "small" | "normal" | "large";

export const homeRotationSpeeds = ["off", "video-slow", "slow", "normal", "fast"] as const;
export type HomeRotationSpeed = (typeof homeRotationSpeeds)[number];
export const homeRotationTiming = {
  off: null,
  slow: { dwell: 8500, easing: 550 },
  normal: { dwell: 4800, easing: 300 },
  fast: { dwell: 3200, easing: 230 },
} as const satisfies Record<Exclude<HomeRotationSpeed, "video-slow">, { dwell: number; easing: number } | null>;
export function resolveHomeRotation(speed: HomeRotationSpeed, isVideo: boolean) {
  return homeRotationTiming[speed === "video-slow" ? isVideo ? "slow" : "normal" : speed];
}
export function isHomeRotationSpeed(value: unknown): value is HomeRotationSpeed {
  return homeRotationSpeeds.some((speed) => speed === value);
}

export type HomePresentation = {
  layout: "sandwich" | "below";
  top: "hair" | "nails";
  hairSize: HomeGallerySize;
  nailsSize: HomeGallerySize;
  hairRotation: HomeRotationSpeed;
  nailsRotation: HomeRotationSpeed;
};

const defaultPresentation: HomePresentation = {
  layout: "sandwich",
  top: "hair",
  hairSize: "small",
  nailsSize: "normal",
  hairRotation: "video-slow",
  nailsRotation: "normal",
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
    hairRotation: isHomeRotationSpeed(raw.hairRotation) ? raw.hairRotation : defaultPresentation.hairRotation,
    nailsRotation: isHomeRotationSpeed(raw.nailsRotation) ? raw.nailsRotation : defaultPresentation.nailsRotation,
  };
}

export function sameHomePresentation(a: HomePresentation, b: HomePresentation): boolean {
  return a.layout === b.layout && a.top === b.top && a.hairSize === b.hairSize && a.nailsSize === b.nailsSize
    && a.hairRotation === b.hairRotation && a.nailsRotation === b.nailsRotation;
}
