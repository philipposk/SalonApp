// Which admin sections this device opens often. The salon shares one login, so this is per device, kept only in its
// own storage. It holds section names and dates, nothing else.
export type TabUsage = Record<string, string[]>; // section -> days (YYYY-MM-DD) it was opened
const KEY = "emily-admin-tab-days";
const WINDOW = 14; // days that count
const OFTEN = 4; // opened on at least this many of them

export const usageDay = (d = new Date()) => d.toISOString().slice(0, 10);
const recent = (days: unknown, today: string) => {
  const from = usageDay(new Date(Date.parse(today) - (WINDOW - 1) * 86400000));
  return Array.isArray(days) ? days.filter((d): d is string => typeof d === "string" && d >= from && d <= today) : [];
};

// The owner's tabs are the default and keep their places; the first never moves. A section used often takes the place
// of the default used least, only when it was opened on more days than that one.
export function topTabs(defaults: string[], others: string[], usage: TabUsage, today: string): string[] {
  const n = (k: string) => recent(usage[k], today).length;
  const top = [...defaults];
  const often = others.filter((k) => n(k) >= OFTEN).sort((a, b) => n(b) - n(a));
  // Ties give up the place nearest to "More" first.
  const free = defaults.map((_, i) => i).slice(1).sort((a, b) => n(defaults[a]) - n(defaults[b]) || b - a);
  often.forEach((k, i) => { if (i < free.length && n(k) > n(defaults[free[i]])) top[free[i]] = k; });
  return top;
}

export function readUsage(): TabUsage {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function noteUsage(tab: string, today = usageDay()) {
  const all = readUsage(); const days = recent(all[tab], today);
  if (days.includes(today)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ ...all, [tab]: [...days, today] })); } catch {}
}
