"use client";
import { LoadingRows } from "./Skeleton";
import { AdminDateHours } from "./AdminDateHours";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import { useA } from "@/lib/i18n-admin";
import { useLang } from "./Lang";
import { locale } from "@/lib/i18n";
import { fmtDate, fmtDay, fmtTime, salonDays, tzParts } from "@/lib/slots";
import { bookingsByDay, closedDaysWithBookings, type DayBooking } from "@/lib/closedDays";
import { WINDOW_CHOICES, cleanOpenDays, isoDay, windowDays } from "@/lib/bookingWindow";
import type { WeekHours } from "@/lib/types";

type Cfg = { booking_window_days: number; fully_booked: boolean; open_days: string[] };
type Change = (now: Cfg) => Partial<Cfg>;
const readCfg = (d: Record<string, unknown>): Cfg => ({ booking_window_days: windowDays(d), fully_booked: d.fully_booked === true, open_days: cleanOpenDays(d.open_days) });
const CHOICE_LABEL: Record<number, string> = { 14: "2 weeks", 30: "1 month", 60: "2 months", 90: "3 months", 180: "6 months", 365: "1 year" };

// Admin > Online booking. Phone first: big tap targets, every change saves by itself.
export function BookingAdmin({ onOpenBookings }: { onOpenBookings: () => void }) {
  const a = useA();
  const lang = useLang(); const loc = locale(lang);
  const c = sb()!;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [hours, setHours] = useState<WeekHours | null>(null);
  const [bookings, setBookings] = useState<DayBooking[] | null>(null); // null: not known, so never shown as "none"
  const [team, setTeam] = useState<Record<string, string>>({});
  const [loadErr, setLoadErr] = useState(false);
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  // Each tap is kept as a change ("open 24 Dec"), not as a copy of the whole tab, and applied to the
  // latest saved settings. A tablet with an old page can't undo days opened on a phone.
  const pending = useRef<Change[]>([]);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(() => {
    setLoadErr(false);
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data, error }) => {
      if (error || !data?.data) { setLoadErr(true); return; }
      const d = data.data as Record<string, unknown>;
      setHours((d.hours as WeekHours) ?? null);
      setCfg(readCfg(d));
    });
    c.from("site_bookings").select("id,starts_at,customer_name,customer_phone,service_names,staff_id,flags").eq("status", "confirmed").eq("kind", "booking")
      .gte("starts_at", new Date().toISOString()).order("starts_at").limit(1000).then(({ data, error }) => setBookings(error || !data ? null : data as DayBooking[]));
    c.from("site_staff_public").select("id,name").then(({ data }) => setTeam(Object.fromEntries((data ?? []).map((s) => [s.id as string, s.name as string]))));
  }, [c]);
  useEffect(() => { load(); }, [load]);

  const flush = useCallback(async () => {
    if (running.current || !pending.current.length) return; // one save at a time, in the order of the taps
    running.current = true; setState("saving");
    try {
      while (pending.current.length) {
        const batch = pending.current;
        pending.current = [];
        try {
          const saved = await updateSiteSettings(c, (latest) => batch.reduce((d, change) => ({ ...d, ...change(readCfg(d)) }), latest));
          if (!pending.current.length) setCfg(readCfg(saved));
        } catch (e) { pending.current = [...batch, ...pending.current]; throw e; }
      }
      setState("saved");
    } catch { setState("error"); } finally { running.current = false; }
  }, [c]);
  // Save on the way out too, so a quick tap then leaving the tab isn't lost.
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); void flush(); }, [flush]);
  useEffect(() => { if (state !== "saved") return; const id = setTimeout(() => setState(""), 4000); return () => clearTimeout(id); }, [state]);
  // Coming back to a page left open: show what was saved elsewhere meanwhile.
  useEffect(() => {
    const wake = () => { if (document.visibilityState === "visible" && !running.current && !pending.current.length) load(); };
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, [load]);

  const change = (apply: Change) => {
    if (!cfg) return;
    setCfg({ ...cfg, ...apply(cfg) });
    pending.current.push(apply); setState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };

  const days = useMemo(() => cfg ? salonDays(cfg.booking_window_days) : [], [cfg]);
  const months = useMemo(() => {
    const out: { key: string; label: string; cells: (Date | null)[] }[] = [];
    for (const d of days) {
      const p = tzParts(d); const key = `${p.y}-${p.m}`;
      let m = out[out.length - 1];
      if (!m || m.key !== key) {
        m = { key, label: fmtDate(d, { month: "long", year: "numeric" }, loc), cells: [] };
        // Weeks start on Monday; blanks before the first day shown.
        for (let i = 0; i < (p.dow + 6) % 7; i++) m.cells.push(null);
        out.push(m);
      }
      m.cells.push(d);
    }
    return out;
  }, [days, loc]);

  if (loadErr) return <div><p className="text-muted">{a("Couldn't load the booking settings.")}</p><button onClick={load} className="btn-ghost mt-3 min-h-11">{a("Try again")}</button></div>;
  if (!cfg) return <LoadingRows label={a("Loading…")} />;

  const salonOpen = (d: Date) => !hours || !!hours[tzParts(d).dow];
  const workDays = days.filter(salonOpen);
  const openCount = workDays.filter((d) => cfg.open_days.includes(isoDay(d))).length;
  const weekdays = Array.from({ length: 7 }, (_, i) => fmtDate(new Date(Date.UTC(2024, 0, 1 + i, 12)), { weekday: "narrow" }, loc));
  const byDay = bookingsByDay(bookings ?? []);
  const closed = closedDaysWithBookings(bookings ?? [], cfg, hours);
  const kept = (n: number) => n === 1 ? a("1 booking is already made and stays as it is. Clients just can't book more online.") : a("{0} bookings are already made and stay as they are. Clients just can't book more online.", n);
  const setAll = (open: boolean) => {
    const affected = open ? 0 : workDays.reduce((n, d) => n + (cfg.open_days.includes(isoDay(d)) ? byDay.get(isoDay(d))?.length ?? 0 : 0), 0);
    if (!window.confirm(open ? a("Open all {0} days for online booking?", workDays.length) : [a("Close all {0} open days?", openCount), affected ? kept(affected) : ""].filter(Boolean).join("\n\n"))) return;
    change((now) => ({ open_days: open ? cleanOpenDays([...now.open_days, ...workDays.map(isoDay)]) : [] }));
  };
  const setDay = (key: string, open: boolean) => {
    const n = open ? 0 : byDay.get(key)?.length ?? 0;
    if (n && !window.confirm(`${a("Close this day for online booking?")}\n\n${kept(n)}`)) return;
    change((now) => ({ open_days: cleanOpenDays(open ? [...now.open_days, key] : now.open_days.filter((d) => d !== key)) }));
  };

  return (
    <div className="grid max-w-xl gap-6">
      <AdminDateHours weekHours={hours} fullyBooked={cfg.fully_booked} openDays={cfg.open_days} bookingWindowDays={cfg.booking_window_days} />
      {/* Fixed at the bottom of the screen: at the top the site header would cover it on a phone. */}
      <div role="status" aria-live="polite" className={state ? `fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-center gap-3 rounded-2xl px-4 py-3 text-center text-sm shadow-lg ${state === "error" ? "bg-accent text-accent-ink" : "border border-line bg-surface text-ink"}` : "sr-only"}>
        {state === "saving" ? a("Saving…") : state === "saved" ? a("Saved. The booking page updates within a minute.") : state === "error" ? a("Not saved yet. Check the internet.") : ""}
        {state === "error" && <button type="button" onClick={() => void flush()} className="min-h-11 shrink-0 rounded-full border border-current px-4">{a("Try again")}</button>}
      </div>

      {closed.length > 0 && <section className="grid gap-3 rounded-2xl border border-accent/50 bg-soft/50 p-4">
        <h2 className="font-medium">{a("Closed days that have bookings")}</h2>
        <p className="text-sm text-muted">{a("These bookings are still valid. If the salon will not work that day, call the clients to move or cancel them.")}</p>
        {closed.map(([day, list]) => <div key={day}>
          <h3 className="text-sm font-medium">{fmtDay(new Date(list[0].starts_at), loc)}</h3>
          <ul className="mt-1 grid gap-1 text-sm">
            {list.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-x-3">
              <span className="tabular-nums">{fmtTime(new Date(b.starts_at))}</span><span>{b.customer_name}{team[b.staff_id] ? `, ${a("with")} ${team[b.staff_id]}` : ""}</span>
              {/\d/.test(b.customer_phone) && <a href={`tel:${b.customer_phone}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">{b.customer_phone}</a>}
            </li>)}
          </ul>
        </div>)}
        <button type="button" onClick={onOpenBookings} className="btn-ghost min-h-11 justify-self-start">{a("Open all bookings")}</button>
      </section>}

      <section className="grid gap-3">
        <h2 className="font-medium">{a("How far ahead clients can book")}</h2>
        <div className="grid grid-cols-3 gap-2">
          {WINDOW_CHOICES.map((n) => (
            <button key={n} type="button" aria-pressed={cfg.booking_window_days === n} onClick={() => change(() => ({ booking_window_days: n }))}
              className={`min-h-12 rounded-xl border px-2 text-sm ${cfg.booking_window_days === n ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{a(CHOICE_LABEL[n])}</button>
          ))}
        </div>
        {!(WINDOW_CHOICES as readonly number[]).includes(cfg.booking_window_days) && <p className="text-sm text-muted">{a("Now: {0} days", cfg.booking_window_days)}</p>}
        <p className="text-sm text-muted">{a("Most salons open 1 to 3 months. Clients see today plus this many days.")}</p>
      </section>

      <section className={`grid gap-4 rounded-2xl border p-4 ${cfg.fully_booked ? "border-accent/50 bg-soft/50" : "border-line"}`}>
        <button type="button" role="switch" aria-checked={cfg.fully_booked} onClick={() => { const on = !cfg.fully_booked; if (on || window.confirm(a("Let clients book any free time on every day?"))) change(() => ({ fully_booked: on })); }}
          className="flex min-h-12 items-center justify-between gap-4 text-left">
          <span>
            <span className="block font-medium">{a("Clients book only on the days you open")}</span>
            <span className="mt-1 block text-sm text-muted">{cfg.fully_booked
              ? a("On: only the days marked open in the calendar can be booked online. The rest show as full.")
              : a("Off: clients can book any free time your team works.")}</span>
          </span>
          <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition ${cfg.fully_booked ? "bg-accent" : "bg-line"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${cfg.fully_booked ? "left-[22px]" : "left-0.5"}`} />
          </span>
        </button>

        {cfg.fully_booked && <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{openCount ? a("{0} days open", openCount) : a("All days show as fully booked")}</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => setAll(true)} className="btn-ghost min-h-11 px-3 text-sm">{a("Open all")}</button>
              <button type="button" disabled={!openCount} onClick={() => setAll(false)} className="btn-ghost min-h-11 px-3 text-sm disabled:opacity-40">{a("Close all")}</button>
            </span>
          </div>
          <p className="text-sm text-muted">{a("Tap a day to open or close it for online booking. The small number is how many bookings it has. Closing a day never deletes them.")}</p>
          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-accent" />{a("Open for booking")}</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-line bg-surface" />{a("Fully booked")}</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-line/40" />{a("Salon closed")}</span>
          </div>
          {months.map((m) => (
            <div key={m.key}>
              <h3 className="mb-2 text-sm font-medium capitalize">{m.label}</h3>
              <div className="grid grid-cols-7 gap-1 text-center">
                {weekdays.map((w, i) => <div key={i} aria-hidden="true" className="pb-1 text-[11px] uppercase text-muted">{w}</div>)}
                {m.cells.map((d, i) => {
                  if (!d) return <div key={`b${i}`} />;
                  const key = isoDay(d); const n = tzParts(d).d;
                  if (!salonOpen(d)) return <div key={key} aria-label={`${fmtDate(d, { weekday: "long", day: "numeric", month: "long" }, loc)}: ${a("Salon closed")}`} className="grid aspect-square place-items-center rounded-lg bg-line/30 text-sm text-muted/60">{n}</div>;
                  const open = cfg.open_days.includes(key);
                  const booked = byDay.get(key)?.length ?? 0;
                  return (
                    <button key={key} type="button" aria-pressed={open} onClick={() => setDay(key, !open)}
                      aria-label={`${fmtDate(d, { weekday: "long", day: "numeric", month: "long" }, loc)}: ${open ? a("Open for booking") : a("Fully booked")}${booked ? `, ${a("{0} bookings", booked)}` : ""}`}
                      className={`relative grid aspect-square min-h-11 place-items-center rounded-lg border text-sm tabular-nums transition ${open ? "border-accent bg-accent font-medium text-accent-ink" : "border-line bg-surface text-ink"}`}>
                      {n}{booked > 0 && <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[10px] leading-none opacity-80">{booked}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </>}
      </section>
      <p className="text-sm text-muted">{a("You can still add bookings yourselves on any day, open or closed, from Today's schedule, within the technician's hours. This only changes what clients see online.")}</p>
    </div>
  );
}
