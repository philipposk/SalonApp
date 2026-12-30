"use client";

import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { locale } from "@/lib/i18n";
import { fmtDate, fmtTime } from "@/lib/slots";
import { eur, reportLines, title, type Kind, type Nums, type Report } from "@/lib/wa/report";
import { useLang } from "./Lang";
import { ReportPhones } from "./ReportPhones";

// Admin > Reports: this week's main numbers, then every morning, evening and weekly brief, newest first.
// The database writes the briefs on its own, also when nobody gets them on WhatsApp.
type Row = Report & { id: string; updated_at: string };
const KINDS: [Kind | null, string][] = [[null, "All"], ["morning", "Morning"], ["evening", "Evening"], ["weekly", "Weekly"]];
const PAGE = 20;

export function ReportsAdmin() {
  const c = sb()!; const a = useA();
  const [week, setWeek] = useState<{ this: Nums; next: Nums } | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [end, setEnd] = useState(false); const [err, setErr] = useState(false); const [busy, setBusy] = useState(false);
  // A link from WhatsApp (/admin?report=…#reports) opens its brief, however old it is.
  const [linked, setLinked] = useState<Row | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async (k: Kind | null, before: string | null) => {
    const mine = ++asked.current;
    setBusy(true); setErr(false);
    const { data, error } = await c.rpc("site_reports_list", { p_kind: k, p_before: before });
    if (mine !== asked.current) return; // another filter was picked meanwhile
    setBusy(false);
    if (error) { setErr(true); return; }
    const got = (data ?? []) as Row[];
    setRows((r) => (before ? [...(r ?? []), ...got] : got)); setEnd(got.length < PAGE);
  }, [c]);
  useEffect(() => { setRows(null); void load(kind, null); }, [kind, load]);
  useEffect(() => {
    c.rpc("site_report_week").then(({ data }) => { if (data) setWeek(data as { this: Nums; next: Nums }); });
    const id = new URLSearchParams(location.search).get("report");
    if (id && /^[0-9a-f-]{36}$/.test(id)) c.rpc("site_reports_list", { p_id: id }).then(({ data }) => { const r = (data as Row[] | null)?.[0]; if (r) { setLinked(r); setOpen(r.id); } });
  }, [c]);

  const list = [...(linked ? [linked] : []), ...(rows ?? []).filter((r) => r.id !== linked?.id)];
  return (
    <div className="grid max-w-2xl gap-8 text-sm">
      {week && <section className="grid gap-3">
        <h2 className="font-display text-xl">{a("This week")}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label={a("Bookings")} value={String(week.this.n)} />
          <Tile label={a("Booking value")} value={eur(week.this.value)} />
          <Tile label={a("Next week")} value={String(week.next.n)} />
          <Tile label={a("Value next week")} value={eur(week.next.value)} />
        </div>
        {week.this.unmarked > 0 && <p className="text-muted">{a("{0} past bookings are not marked as done or no-show.", week.this.unmarked)}</p>}
      </section>}
      <section className="grid gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label={a("Which reports")}>
          {KINDS.map(([k, l]) => <button key={l} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setLinked(null); }} className={`min-h-11 rounded-full border px-4 ${kind === k ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{a(l)}</button>)}
        </div>
        {!rows && !err && <LoadingRows label={a("Loading…")} />}
        {rows && list.length === 0 && <p className="text-muted">{a("No reports yet. The first one is written at 8:15 on the next open day.")}</p>}
        <ul className="grid gap-2">{list.map((r) => <Brief key={r.id} r={r} open={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)} jump={r.id === linked?.id} />)}</ul>
        {err && <div><p role="alert" className="text-red-600">{a("Couldn't load. Check the internet and try again.")}</p><button type="button" className="btn-ghost mt-2 min-h-11" onClick={() => load(kind, rows?.at(-1)?.updated_at ?? null)}>{a("Try again")}</button></div>}
        {rows && !end && !err && <button type="button" disabled={busy} onClick={() => load(kind, rows.at(-1)!.updated_at)} className="btn-ghost min-h-11 w-fit">{a("Older reports")}</button>}
      </section>
      <ReportPhones />
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="card p-4"><div className="text-xs text-muted">{label}</div><div className="mt-1 font-display text-2xl tabular-nums">{value}</div></div>;
}

function Brief({ r, open, onOpen, jump }: { r: Row; open: boolean; onOpen: () => void; jump: boolean }) {
  const a = useA(); const loc = locale(useLang());
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (jump) ref.current?.scrollIntoView({ block: "center" }); }, [jump]);
  const lines = reportLines(r), lead = lines.find((l) => l.t === "text")?.s;
  const at = new Date(r.updated_at);
  return (
    <li ref={ref} className={`card overflow-hidden ${open ? "border-accent" : ""}`}>
      <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left">
        <span className="min-w-0"><span className="block text-base font-medium">{title(r)}</span>{!open && <span className="mt-0.5 block truncate text-muted">{lead}</span>}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`}><path d="m2 4.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
      {open && <div className="grid gap-1.5 border-t border-line px-4 pb-4 pt-3 text-[15px] leading-relaxed">
        <BriefBody r={r} />
        <p className="mt-2 text-xs text-muted">{a("Written {0}, {1}", fmtDate(at, { day: "numeric", month: "short" }, loc), fmtTime(at))}</p>
      </div>}
    </li>
  );
}

export function BriefBody({ r, hide }: { r: Report; hide?: string[] }) {
  return <>{reportLines(r, hide).map((l, i) => l.t === "head" ? <h3 key={i} className="mt-3 font-medium">{l.s}</h3>
    : <p key={i} className={l.t === "item" ? "relative pl-4 before:absolute before:left-0 before:content-['•']" : ""}>{l.s}</p>)}</>;
}
