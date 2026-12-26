// Only known public pages belong in analytics. In particular /gift/<code>,
// /book/manage, /account, /desk, /staff and /admin are never tracked.
const PUBLIC_PAGES = new Set([
  "/", "/about", "/availability", "/book", "/club", "/gift", "/privacy", "/services", "/shop", "/shop/bag", "/terms", "/try-on", "/visit",
]);
const SECRET_PARAM = /^(?:id|code|otp|reschedule|token|session|email|phone|.*[_-](?:id|code|token))$/i;

// Ad tags that look like private ids but only name a campaign; ad links carry them.
const AD_PARAM = /^(?:utm|campaign|adset|ad|gad_campaign)_?id$/i;

export function publicAnalyticsPath(rawPath: unknown, search = ""): string | null {
  if (typeof rawPath !== "string" || rawPath.length > 200) return null;
  for (const key of new URLSearchParams(search).keys()) {
    if (SECRET_PARAM.test(key.trim()) && !AD_PARAM.test(key.trim())) return null;
  }
  const path = rawPath.length > 1 ? rawPath.replace(/\/$/, "") : rawPath;
  if (PUBLIC_PAGES.has(path)) return path;
  // Group dynamic public content without recording user-controlled path segments.
  if (/^\/team\/[a-z\d][a-z\d-]{0,80}$/i.test(path)) return "/team/profile";
  if (/^\/shop\/[a-z\d][a-z\d-]{0,80}$/i.test(path)) return "/shop/product";
  return null;
}

export function publicAnalyticsReferrer(referrer: string | null): boolean {
  if (!referrer) return true;
  try {
    const url = new URL(referrer);
    return !!publicAnalyticsPath(url.pathname, url.search);
  } catch {
    return false;
  }
}
