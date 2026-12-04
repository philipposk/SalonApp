"use client";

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

type HairBudget = {
  armed: boolean;
  remaining_cents: number;
  budget_cents: number;
  alert_cents: number;
  reserved_cents: number;
  daily_budget_cents: number;
  daily_remaining_cents: number;
  daily_attempt_limit: number;
  daily_attempts: number;
  metered_estimate_cents?: number;
  threshold_reached_at: string | null;
  anonymous_limit?: number;
  verified_extra_limit?: number;
  daily_anonymous_attempts?: number;
  daily_verified_attempts?: number;
  quota_six_events_today?: number;
};

type Limits = { daily: string; lifetime: string; attempts: string; anon: string; email: string };
const limitInput = (budget: HairBudget): Limits => ({
  daily: String(budget.daily_budget_cents / 100), lifetime: String(budget.budget_cents / 100),
  attempts: String(budget.daily_attempt_limit), anon: String(budget.anonymous_limit ?? 3), email: String(budget.verified_extra_limit ?? 3),
});
function getHairBudget(data: unknown): HairBudget | null {
  if (!data || typeof data !== "object") return null;
  const b = data as HairBudget;
  return typeof b.armed === "boolean" &&
    [b.remaining_cents, b.budget_cents, b.alert_cents, b.reserved_cents, b.daily_budget_cents,
      b.daily_remaining_cents, b.daily_attempt_limit, b.daily_attempts].every(Number.isSafeInteger) ? b : null;
}

function HairBudgetCard({ lang }: { lang: string }) {
  const [budget, setBudget] = useState<HairBudget | null>(null);
  const [draft, setDraft] = useState<Limits | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "invalid" | "failed" | null>(null);
  useEffect(() => {
    const client = sb();
    if (!client) return;
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await client.rpc("site_tryon_lifetime_admin_status");
        const resolved = error ? null : getHairBudget(data);
        if (active && resolved) setBudget(resolved);
      } catch {
        // This card is optional during a staged database rollout.
      }
    };
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 60_000);
    return () => { active = false; clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  if (!budget) return null;
  const el = lang === "el";
  const currency = new Intl.NumberFormat(el ? "el-GR" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
  const amount = (cents: number) => currency.format(cents / 100);
  const fields: { key: keyof Limits; label: string; max: number; cents?: boolean }[] = [
    { key: "daily", label: el ? "Όριο ημέρας (€)" : "Daily budget (€)", max: 6, cents: true },
    { key: "lifetime", label: el ? "Συνολικό όριο (€)" : "Lifetime budget (€)", max: 50, cents: true },
    { key: "attempts", label: el ? "Απόπειρες ημέρας" : "Daily attempts", max: 60 },
    { key: "anon", label: el ? "Χωρίς email" : "Without email", max: 3 },
    { key: "email", label: el ? "Επιπλέον με email" : "Extra with email", max: 3 },
  ];
  async function saveLimits() {
    if (!draft || saving) return;
    const cents = (value: string) => /^\d+(?:[.,]\d{1,2})?$/.test(value) ? Math.round(Number(value.replace(",", ".")) * 100) : NaN;
    const count = (value: string) => /^\d+$/.test(value) ? Number(value) : NaN;
    const [day, life, attempts, anon, extra] = [cents(draft.daily), cents(draft.lifetime), count(draft.attempts), count(draft.anon), count(draft.email)];
    if (![day, life, attempts, anon, extra].every(Number.isSafeInteger) ||
      day < 0 || day > 600 || life < 0 || life > 5000 || attempts < 0 || attempts > 60 || anon < 0 || anon > 3 || extra < 0 || extra > 3) {
      setNotice("invalid"); return;
    }
    const client = sb();
    if (!client) { setNotice("failed"); return; }
    setSaving(true); setNotice(null);
    try {
      const { data, error } = await client.rpc("site_tryon_lifetime_admin_settings", {
        p_daily_attempt_limit: attempts, p_anonymous_limit: anon, p_verified_extra_limit: extra,
        p_daily_budget_cents: day, p_lifetime_budget_cents: life,
      });
      const saved = error ? null : getHairBudget(data);
      if (!saved) { setNotice("failed"); return; }
      setBudget(saved); setDraft(null); setNotice("saved");
    } catch { setNotice("failed"); }
    finally { setSaving(false); }
  }
  return (
    <section className="card p-5 text-sm" aria-label={el ? "Προϋπολογισμός κουρέματος AI" : "AI haircut budget"}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{el ? "Κούρεμα AI" : "AI haircut"}</h2>
        <span className="tabular-nums text-muted">
          {budget.armed ? (el ? "Συνολικό όριο" : "Lifetime limit") : (el ? "Συνολικό όριο ανενεργό" : "Lifetime limit not active")}{": "}{amount(budget.budget_cents)}
        </span>
      </div>
      {budget.armed && (
        <dl className="mt-2 grid grid-cols-2 gap-3 tabular-nums text-muted sm:grid-cols-3">
          {[
            [el ? "Διαθέσιμο σήμερα" : "Available today", amount(budget.daily_remaining_cents)],
            [el ? "Διαθέσιμο συνολικά" : "Available overall", amount(budget.remaining_cents)],
            [el ? "Σημερινές απόπειρες" : "Attempts today", `${budget.daily_attempts}/${budget.daily_attempt_limit}`],
            [el ? "Με επιβεβαιωμένο email" : "With verified email", budget.daily_verified_attempts ?? "–"],
            [el ? "Εξαντλήσεις ορίου σήμερα" : "Full allowances used today", budget.quota_six_events_today ?? "–"],
            [el ? "Καταγεγραμμένη εκτίμηση" : "Metered estimate", typeof budget.metered_estimate_cents === "number" ? amount(budget.metered_estimate_cents) : "–"],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="font-medium text-ink">{value}</dd></div>)}
        </dl>
      )}
      {budget.armed && budget.threshold_reached_at && <p role="status" className="mt-3 font-medium text-accent">
        {el ? "Οι δεσμεύσεις έφτασαν το όριο ειδοποίησης" : "Reservations reached the alert threshold"}: {amount(budget.alert_cents)}
      </p>}
      {typeof budget.anonymous_limit === "number" && (draft ? (
        <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void saveLimits(); }}>
          <div className="grid gap-3 sm:grid-cols-3">
            {fields.map(({ key, label, max, cents }) => <label key={key} className="text-sm text-muted">
              <span>{label}</span>
              <input aria-label={label} inputMode={cents ? "decimal" : "numeric"} maxLength={6} placeholder={String(max)} value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className="field mt-1 w-full" />
            </label>)}
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary min-h-11" disabled={saving}>{el ? "Αποθήκευση" : "Save"}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => { setDraft(null); setNotice(null); }} disabled={saving}>{el ? "Άκυρο" : "Cancel"}</button>
          </div>
        </form>
      ) : <button type="button" className="btn-ghost mt-3 min-h-11" onClick={() => { setNotice(null); setDraft(limitInput(budget)); }}>
        {el ? "Ρύθμιση ορίων" : "Edit limits"}
      </button>)}
      {notice && <p role="status" className="mt-2 text-muted">{notice === "saved" ? (el ? "Αποθηκεύτηκαν." : "Saved.")
        : notice === "invalid" ? (el ? "Έλεγξε τα επιτρεπόμενα όρια." : "Check the allowed limits.")
        : (el ? "Δεν αποθηκεύτηκαν." : "Could not save.")}</p>}
    </section>
  );
}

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
      <HairBudgetCard lang={lang} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{a("Visits to the website, counted without cookies. Team pages are not counted.")}</p>
        <div className="flex gap-2" role="group" aria-label={a("Period")}>
          {RANGES.map((r) => <button key={r} onClick={() => setDays(r)} aria-pressed={days === r} className={`rounded-full border px-3 py-1.5 text-sm ${days === r ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>{a(r === 365 ? "1 year" : "{0} days", r)}</button>)}
        </div>
      </div>
      {err && <div><p className="text-muted">{a("Couldn't load the numbers.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div>}
      {!t && !err && <p className="text-muted">{a("Loading…")}</p>}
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
        <details className="card p-5 text-sm">
          <summary className="cursor-pointer font-medium">{a("Page errors")} ({t.errors.length})</summary>
          {t.errors.length === 0 ? <p className="mt-3 text-muted">{a("No errors reported. Good.")}</p> : (
            <ul className="mt-3 space-y-2">
              {t.errors.map((e, i) => <li key={i} className="break-words"><span className="text-muted">{new Date(e.at).toLocaleString(lang === "el" ? "el-GR" : "en-GB", { dateStyle: "short", timeStyle: "short" })} {e.path}</span><br />{e.detail}</li>)}
            </ul>
          )}
        </details>
      </>}
    </div>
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
