"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { locale } from "@/lib/i18n";
import { cleanOpenDays } from "@/lib/bookingWindow";
import { CLOSED_OK, closedDaysWithBookings, type DayBooking } from "@/lib/closedDays";
import { fmtDay, fmtTime } from "@/lib/slots";
import type { WeekHours } from "@/lib/types";
import { useLang } from "./Lang";

/** Upcoming bookings on days that are closed online and that nobody has settled yet. `version` reloads them. */
export function useClosedDayBookings(enabled: boolean, version: unknown) {
  const [list, setList] = useState<DayBooking[]>([]);
  const load = useCallback(async () => {
    const c = sb(); if (!c || !enabled) return;
    const [s, b] = await Promise.all([
      c.from("site_settings").select("data").eq("id", 1).single(),
      c.from("site_bookings").select("id,starts_at,customer_name,customer_phone,service_names,staff_id,flags").eq("status", "confirmed").eq("kind", "booking")
        .gte("starts_at", new Date().toISOString()).order("starts_at").limit(1000),
    ]);
    if (s.error || b.error || !s.data?.data) return; // keep what was shown: a bad connection doesn't settle anything
    const d = s.data.data as Record<string, unknown>;
    const cfg = { fully_booked: d.fully_booked === true, open_days: cleanOpenDays(d.open_days) };
    setList(closedDaysWithBookings((b.data ?? []) as DayBooking[], cfg, (d.hours as WeekHours) ?? null).flatMap(([, rows]) => rows));
  }, [enabled]);
  useEffect(() => { void load(); }, [load, version]);
  return { list, reload: load };
}

// All bookings, right under the search (the list can be long): stays until the booking is moved or cancelled, the day is opened, or someone says it stands.
export function ClosedDayAlert({ staff, version, onEdit }: { staff: Record<string, string>; version: unknown; onEdit: (id: string) => void }) {
  const a = useA();
  const loc = locale(useLang());
  const { list, reload } = useClosedDayBookings(true, version);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function stands(b: DayBooking) {
    const c = sb(); if (!c || busy) return;
    setBusy(true);
    const { error } = await c.from("site_bookings").update({ flags: [...(b.flags ?? []), CLOSED_OK] }).eq("id", b.id);
    setFailed(!!error); await reload(); setBusy(false);
  }
  if (!list.length) return null;
  return (
    <section className="grid gap-3 rounded-2xl border-2 border-accent bg-surface p-4" aria-label={a("Needs attention: bookings on a closed day")}>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-accent">
        <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-base text-accent-ink">!</span>
        {a("Needs attention: bookings on a closed day")}
      </h2>
      <p className="text-sm text-muted">{a("The day is closed in the calendar but the booking still stands. Call the client to move or cancel it. If it will go ahead, tap “It stands”.")}</p>
      {list.map((b) => {
        const at = new Date(b.starts_at);
        return (
          <div key={b.id} className="grid gap-2 border-t border-line pt-3">
            <div className="font-medium">{fmtDay(at, loc)}, {fmtTime(at)}</div>
            <div className="text-sm">{b.customer_name}{staff[b.staff_id] ? `, ${a("with")} ${staff[b.staff_id]}` : ""}<span className="block text-muted">{b.service_names}</span></div>
            <div className="flex flex-wrap items-center gap-2">
              {/\d/.test(b.customer_phone) && <a href={`tel:${b.customer_phone}`} className="btn-primary min-h-11 !px-4 text-sm">{a("Call {0}", b.customer_phone)}</a>}
              <button type="button" onClick={() => onEdit(b.id)} className="btn-ghost min-h-11 !px-4 text-sm">{a("Change booking")}</button>
              <button type="button" disabled={busy} onClick={() => void stands(b)} className="btn-ghost min-h-11 !px-4 text-sm">{a("It stands")}</button>
            </div>
          </div>
        );
      })}
      {failed && <p role="alert" className="text-sm text-accent">{a("Couldn't save. Please try again.")}</p>}
    </section>
  );
}
