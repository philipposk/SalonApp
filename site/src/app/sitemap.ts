import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getSettings, getStaff } from "@/lib/data";
import { isSimple } from "@/lib/types";

// Pages hidden by simple mode (shop, club, gift cards) stay out of the sitemap until they're switched on.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [settings, staff] = await Promise.all([getSettings(), getStaff()]);
  const simple = isSimple(settings);
  const team = staff.filter((s) => s.slug).map((s) => `/team/${s.slug}`);
  const pages = ["", "/about", "/services", "/visit", "/book", "/availability", "/try-on", ...(simple ? [] : ["/shop", "/club", "/gift"]), ...team, "/terms", "/privacy"];
  return pages.map((p) => ({
    url: `${SITE_URL}${p}`,
    changeFrequency: p === "/terms" || p === "/privacy" ? "yearly" : "weekly",
    priority: p === "" ? 1 : p === "/terms" || p === "/privacy" ? 0.3 : p.startsWith("/team/") ? 0.5 : 0.7,
  }));
}
export const dynamic = "force-dynamic";
