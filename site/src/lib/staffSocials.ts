import type { SalonSettings, Staff } from "./types";

export const STAFF_SOCIAL_PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type StaffSocialPlatform = (typeof STAFF_SOCIAL_PLATFORMS)[number];
export type StaffSocialLinks = Partial<Record<Exclude<StaffSocialPlatform, "instagram">, string>>;
export const STAFF_SOCIAL_LABELS: Record<StaffSocialPlatform, string> = {
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube",
};

const hosts: Record<StaffSocialPlatform, string[]> = {
  instagram: ["instagram.com", "www.instagram.com"],
  facebook: ["facebook.com", "www.facebook.com", "m.facebook.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  youtube: ["youtube.com", "www.youtube.com", "m.youtube.com"],
};

export function normalizeStaffSocialUrl(platform: StaffSocialPlatform, input: unknown): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (raw.length > 512 || !/^https:\/\/[^/]+\//i.test(raw) || /[\s\\]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !hosts[platform].includes(url.hostname) || url.username || url.password || url.port || url.pathname === "/") return null;
    // Keep only the numeric identifier required by Facebook's legacy profile URLs.
    const facebookId = platform === "facebook" && url.pathname === "/profile.php" ? url.searchParams.get("id") : null;
    if (platform === "facebook" && url.pathname === "/profile.php" && (!facebookId || !/^\d+$/.test(facebookId))) return null;
    url.search = facebookId ? `?id=${facebookId}` : "";
    url.hash = "";
    return url.href.length <= 512 ? url.href : null;
  } catch {
    return null;
  }
}

export function getPublicStaffSocials(
  staff: Pick<Staff, "instagram" | "social_links">,
  settings?: Pick<SalonSettings, "show_staff_socials">,
) {
  if (settings?.show_staff_socials === false) return [];
  return STAFF_SOCIAL_PLATFORMS.flatMap((platform) => {
    const href = normalizeStaffSocialUrl(platform, platform === "instagram" ? staff.instagram : staff.social_links?.[platform]);
    return href ? [{ platform, label: STAFF_SOCIAL_LABELS[platform], href }] : [];
  });
}
