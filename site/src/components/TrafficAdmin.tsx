"use client";

import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { useLang } from "./Lang";

// Admin > Traffic: how many people visit, where they come from, what they look at, and which
// visits turned into bookings. Counted by the site itself, without cookies (see /api/hit).
type Row = { k: string; visitors?: number; views?: number; book?: number };
type Day = { d: string; visitors: number; views: number; book: number };
type Traffic = {
  from: string; views: number; visitors: number; events: Record<string, number>;
  days: Day[]; sources: Row[]; pages: Row[]; countries: Row[]; devices: Row[]; campaigns: Row[];
  errors: { at: string; path: string; detail: string }[];
};

const RANGES = [7, 30, 90, 365];
const PAGE_NAMES: Record<string, string> = { "/": "Home", "/book": "Book", "/book/manage": "Manage a booking", "/try-on": "Try-on", "/shop": "Shop", "/shop/bag": "Shop bag", "/club": "Club", "/gift": "Gift cards", "/account": "My card", "/terms": "Terms", "/privacy": "Privacy" };

export function TrafficAdmin() {
  const a = useA(); const lang = useLang();
  const [days, setDays] = useState(30);
  const [t, setT] = useState<Traffic | null>(null); const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    setErr(false); setT(null);
    const { data, error } = await sb()!.rpc("site_traffic", { p_days: days });
    if (error || !data) setErr(true); else setT(data as Traffic);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const nf = new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB");
  const country = (c: string) => { try { return c === "?" ? a("Unknown") : new Intl.DisplayNames([lang], { type: "region" }).of(c) ?? c; } catch { return c; } };
  const page = (p: string) => (PAGE_NAMES[p] ? a(PAGE_NAMES[p]) : p);
  const src = (s: string) => (s === "direct" ? a("Direct (typed, saved link, apps)") : s);

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{a("Visits to the website, counted without cookies. Team pages are not counted.")}</p>
        <div className="flex gap-2" role="group" aria-label={a("Period")}>
          {RANGES.map((r) => <button key={r} onClick={() => setDays(r)} aria-pressed={days === r} className={`rounded-full border px-3 py-1.5 text-sm ${days === r ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>{a(r === 365 ? "1 year" : "{0} days", r)}</button>)}
        </div>
      </div>
      {err && <div><p className="text-muted">{a("Couldn't load the numbers.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div>}
      {!t && !err && <LoadingRows label={a("Loading…")} />}
      {t && <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label={a("Visitors")} value={nf.format(t.visitors)} />
          <Tile label={a("Pages viewed")} value={nf.format(t.views)} />
          <Tile label={a("Bookings from the site")} value={nf.format(t.events.book ?? 0)} />
          <Tile label={a("Visitors who booked")} value={t.visitors ? `${Math.round(((t.events.book ?? 0) / t.visitors) * 1000) / 10}%` : "-"} />
        </div>
        {t.visitors === 0 && <p className="text-sm text-muted">{a("No visits counted yet in this period. Numbers appear within a minute of the first visit.")}</p>}
        {t.days.length > 0 && <DayBars days={t.days} from={t.from} span={days} a={a} lang={lang} />}
        <div className="grid gap-6 lg:grid-cols-2">
          <Bars title={a("Where visitors come from")} rows={t.sources.map((r) => ({ k: src(r.k), n: r.visitors ?? 0, note: r.book ? a("{0} booked", r.book) : "" }))} />
          <Bars title={a("Most viewed pages")} rows={t.pages.map((r) => ({ k: page(r.k), n: r.views ?? 0 }))} />
          <Bars title={a("Countries")} rows={t.countries.map((r) => ({ k: country(r.k), n: r.visitors ?? 0 }))} />
          <Bars title={a("Devices")} rows={t.devices.map((r) => ({ k: a(r.k === "mobile" ? "Mobile phone" : r.k === "tablet" ? "Tablet" : r.k === "desktop" ? "Computer" : "Unknown"), n: r.visitors ?? 0 }))} />
          {t.campaigns.length > 0 && <Bars title={a("Campaigns (links with utm_campaign)")} rows={t.campaigns.map((r) => ({ k: r.k, n: r.visitors ?? 0 }))} />}
          <div className="card p-5 text-sm">
            <div className="font-medium">{a("Other actions")}</div>
            <ul className="mt-3 space-y-1.5 text-muted">
              <li>{a("Shop reservations")}: <span className="text-ink tabular-nums">{t.events.order ?? 0}</span></li>
              <li>{a("New Club cards")}: <span className="text-ink tabular-nums">{t.events.club ?? 0}</span></li>
              <li>{a("Hair try-on previews")}: <span className="text-ink tabular-nums">{t.events.tryon ?? 0}</span></li>
            </ul>
            <p className="mt-4 text-xs text-muted">{a("Tip: on posters and posts, link to the site with ?src=qr or ?src=instagram so those visits show by name.")}</p>
          </div>
        </div>
<PageErrors errors={t.errors} a={a} lang={lang} page={page} />
      </>}
    </div>
  );
}

// Says in plain words what went wrong and whether anyone has to do something.
const ERROR_TEXT: Record<string, string> = {
  crash: "The page stopped and the visitor saw “Something went wrong”.",
  load: "Part of the page didn't download, usually a weak connection.",
  script: "A small part of the page failed. The rest kept working.",
  old: "Older record without details.",
};
function PageErrors({ errors, a, lang, page }: { errors: Traffic["errors"]; a: (s: string, ...x: (string | number)[]) => string; lang: string; page: (p: string) => string }) {
  const groups = new Map<string, { kind: string; code: string; path: string; n: number; last: string }>();
  for (const e of errors) {
    const [head, code = ""] = e.detail.split(":");
    const kind = head in ERROR_TEXT ? head : "old";
    const key = `${kind}|${kind === "old" ? "" : code}|${e.path}`;
    const g = groups.get(key);
    if (g) { g.n++; if (e.at > g.last) g.last = e.at; } else groups.set(key, { kind, code: kind === "old" ? "" : code, path: e.path, n: 1, last: e.at });
  }
  const when = (at: string) => new Date(at).toLocaleString(lang === "el" ? "el-GR" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <details className="card p-5 text-sm">
      <summary className="cursor-pointer font-medium">{a("Technical problems on visitors' phones")}</summary>
      <p className="mt-3 text-muted">{a("The latest 20 times something on the website failed on a visitor's phone. It is for whoever looks after the website; the salon doesn't need to do anything.")}</p>
      {errors.length === 0 ? <p className="mt-3 text-muted">{a("No errors reported. Good.")}</p> : (
        <ul className="mt-3 space-y-3">
          {Array.from(groups.values()).map((g) => <li key={`${g.kind}${g.code}${g.path}`}>
            <div>{page(g.path)}: {a(ERROR_TEXT[g.kind])}</div>
            <div className="text-xs text-muted">{g.n === 1 ? a("Once, {0}", when(g.last)) : a("{0} times, last {1}", g.n, when(g.last))}{g.code ? `, ${g.code}` : ""}</div>
          </li>)}
        </ul>
      )}
    </details>
  );
}

const Tile = ({ label, value }: { label: string; value: string }) => (
  <div className="card p-4"><div className="text-xs text-muted">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div></div>
);

function Bars({ title, rows }: { title: string; rows: { k: string; n: number; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="card p-5 text-sm">
      <div className="font-medium">{title}</div>
      {rows.length === 0 ? <p className="mt-3 text-muted">-</p> : (
        <ul className="mt-3 space-y-2.5">
          {rows.map((r) => (
            <li key={r.k} title={`${r.k}: ${r.n}`}>
              <div className="flex justify-between gap-3"><span className="truncate">{r.k}</span><span className="shrink-0 tabular-nums text-muted">{r.note ? <span className="mr-2 text-accent">{r.note}</span> : null}{r.n}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-soft"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(2, (r.n / max) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Visitors per day, one thin bar each; hover or tap shows the day's numbers.
function DayBars({ days, from, span, a, lang }: { days: Day[]; from: string; span: number; a: (s: string, ...x: (string | number)[]) => string; lang: string }) {
  const by = new Map(days.map((d) => [d.d, d]));
  const all: Day[] = [];
  const start = new Date(from + "T12:00:00Z");
  for (let i = 0; i < span; i++) { const d = new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10); all.push(by.get(d) ?? { d, visitors: 0, views: 0, book: 0 }); }
  const max = Math.max(1, ...all.map((d) => d.visitors));
  const [hover, setHover] = useState<Day | null>(null);
  const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString(lang === "el" ? "el-GR" : "en-GB", { day: "numeric", month: "short" });
  const shown = hover ?? all[all.length - 1];
  return (
    <div className="card p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <span className="font-medium">{a("Visitors per day")}</span>
        <span className="text-muted" aria-live="polite">{fmt(shown.d)}: <span className="text-ink">{a("{0} visitors", shown.visitors)}</span>, {a("{0} pages", shown.views)}{shown.book ? `, ${a("{0} booked", shown.book)}` : ""}</span>
      </div>
      <div className="mt-4 flex h-32 items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
        {all.map((d) => (
          <button key={d.d} type="button" aria-label={`${fmt(d.d)}: ${d.visitors}`} onMouseEnter={() => setHover(d)} onFocus={() => setHover(d)} onClick={() => setHover(d)}
            className="group flex h-full flex-1 items-end">
            <span className={`block w-full rounded-t-[4px] ${hover?.d === d.d ? "bg-ink" : "bg-accent"}`} style={{ height: `${d.visitors ? Math.max(3, (d.visitors / max) * 100) : 1}%`, opacity: d.visitors ? 1 : 0.25 }} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted"><span>{fmt(all[0].d)}</span><span>{fmt(all[all.length - 1].d)}</span></div>
    </div>
  );
}
