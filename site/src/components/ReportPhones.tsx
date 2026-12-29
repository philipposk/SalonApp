"use client";

import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { PARTS } from "@/lib/wa/report";

// Admin > Reports: who gets the briefs on WhatsApp. One card per linked phone; every change saves by itself.
type Pref = {
  phone: string; name: string; active: boolean; pause_from: string | null; pause_to: string | null;
  morning: boolean; morning_at: string; evening: boolean; evening_at: string | null; weekly: boolean; weekly_day: 0 | 1 | null; weekly_at: string | null; hide: string[];
  last?: { at: string; kind: string; status: string; error: string | null } | null;
};
const PART_NAMES: Record<string, string> = { money: "Money", checks: "Things to check", team: "Team", gaps: "Free time", new: "New bookings", next: "Next day", compare: "Compared with last week", days: "Coming week per day" };

export function ReportPhones() {
  const c = sb()!; const a = useA();
  const [rows, setRows] = useState<Pref[] | null>(null); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await c.rpc("site_report_phones");
    if (error) setErr(a("Couldn't load. Check the internet and try again.")); else { setErr(""); setRows((data ?? []) as Pref[]); }
  }, [c, a]);
  useEffect(() => { void load(); }, [load]);
  const save = async (phone: string, patch: Partial<Pref>): Promise<boolean> => {
    setErr("");
    const { data, error } = await c.rpc("site_report_phone_set", { p_phone: phone, p_set: patch });
    if (error) {
      setErr(error.message.includes("bad_time") ? a("That time doesn't fit. Morning: 5:00 to 14:00, evening: 14:00 to 23:00, weekly: 6:00 to 23:00.") : error.message.includes("bad_date") ? a("The last day must be after the first.") : a("Couldn't save. Please try again."));
      return false;
    }
    setRows((r) => r?.map((x) => (x.phone === phone ? { ...x, ...(data as Pref) } : x)) ?? r);
    return true;
  };
  return (
    <section className="grid gap-3">
      <h2 className="font-display text-xl">{a("Who gets them on WhatsApp")}</h2>
      <p className="text-muted">{a("Morning, evening and weekly, for each linked phone. Nothing is sent on days the salon is closed.")}</p>
      {err && <p role="alert" className="text-red-600">{err}</p>}
      {rows?.length === 0 && <p className="text-muted">{a("No phone is linked yet. Link one under WhatsApp.")}</p>}
      {rows?.map((p) => <Phone key={p.phone} p={p} save={(x) => save(p.phone, x)} />)}
    </section>
  );
}

function Phone({ p, save }: { p: Pref; save: (x: Partial<Pref>) => Promise<boolean> }) {
  const c = sb()!; const a = useA();
  const [open, setOpen] = useState(false); const [name, setName] = useState(p.name); const [note, setNote] = useState("");
  const [from, setFrom] = useState(p.pause_from ?? ""); const [to, setTo] = useState(p.pause_to ?? "");
  const id = `r${p.phone}`;
  const part = (k: string) => {
    const on = !p.hide.includes(k);
    return <button key={k} type="button" aria-pressed={on} onClick={() => save({ hide: on ? [...p.hide, k] : p.hide.filter((x) => x !== k) })}
      className={`min-h-11 rounded-full border px-3.5 ${on ? "border-accent bg-soft text-accent" : "border-line text-muted line-through"}`}>{a(PART_NAMES[k])}</button>;
  };
  const sendNow = async (kind: string) => {
    setNote("");
    const { error } = await c.rpc("site_report_send_now", { p_phone: p.phone, p_kind: kind });
    setNote(error ? a("Couldn't send it. Please try again.") : a("On its way to WhatsApp."));
  };
  const setPause = async (f: string, t: string) => { setFrom(f); setTo(t); if (f && t && t >= f) await save({ pause_from: f, pause_to: t }); };
  const paused = p.pause_to && p.pause_to >= new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
  const times = [p.morning && p.morning_at, p.evening && (p.evening_at ?? a("after closing")), p.weekly && a("weekly")].filter(Boolean).join(" · ");
  const problem = p.last?.status === "failed" ? (/^131042/.test(p.last.error ?? "") ? a("The last one didn't arrive: the WhatsApp account has no payment card yet.") : /^1320/.test(p.last.error ?? "") ? a("The last one didn't arrive: Meta hasn't approved the message text yet.") : a("The last one didn't arrive.")) : "";
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-3">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="min-h-12 min-w-0 flex-1 text-left">
          <span className="block text-base font-medium">{p.name || `+${p.phone}`}</span>
          <span className="block text-muted">{p.name && `+${p.phone} · `}{!p.active ? a("Off") : paused ? a("Paused") : times || a("Off")}</span>
          <span className="block text-accent underline underline-offset-4">{open ? a("Close") : a("Times and content")}</span>
        </button>
        <Toggle on={p.active} label={a("Briefs for {0}", p.name || `+${p.phone}`)} onClick={() => save({ active: !p.active })} />
      </div>
      {problem && <p className="mt-2 text-red-600">{problem}</p>}
      {open && <div id={id} className="mt-4 grid gap-5 border-t border-line pt-4">
        <label className="grid gap-1.5 font-medium">{a("Name")}
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() !== p.name) void save({ name }); }} />
        </label>
        <Slot title={a("Morning")} on={p.morning} flip={() => save({ morning: !p.morning })} parts={PARTS.morning.map(part)}>
          <Time label={a("Time")} value={p.morning_at} save={(v) => save({ morning_at: v })} />
        </Slot>
        <Slot title={a("Evening")} on={p.evening} flip={() => save({ evening: !p.evening })} parts={PARTS.evening.map(part)}>
          <Auto auto={p.evening_at === null} label={a("15 minutes after closing")} onAuto={() => save({ evening_at: null })} onOwn={() => save({ evening_at: "21:15" })} />
          {p.evening_at !== null && <Time label={a("Time")} value={p.evening_at} save={(v) => save({ evening_at: v })} />}
        </Slot>
        <Slot title={a("Weekly")} on={p.weekly} flip={() => save({ weekly: !p.weekly })} parts={PARTS.weekly.map(part)}>
          <select className="input" aria-label={a("Weekly: day")} value={p.weekly_day ?? ""} onChange={(e) => save({ weekly_day: e.target.value === "" ? null : (Number(e.target.value) as 0 | 1), weekly_at: null })}>
            <option value="">{a("The week's last open day, after closing")}</option><option value="0">{a("Sunday")}</option><option value="1">{a("Monday")}</option>
          </select>
          {p.weekly_day === null
            ? <Auto auto={p.weekly_at === null} label={a("30 minutes after closing")} onAuto={() => save({ weekly_at: null })} onOwn={() => save({ weekly_at: "17:30" })} />
            : null}
          {(p.weekly_at !== null || p.weekly_day !== null) && <Time label={a("Time")} value={p.weekly_at ?? "12:00"} save={(v) => save({ weekly_at: v })} />}
        </Slot>
        <div className="grid gap-2"><span className="font-medium">{a("In all of them")}</span><div className="flex flex-wrap gap-2">{PARTS.all.map(part)}</div></div>
        <div className="grid gap-2"><span className="font-medium">{a("Pause, for example for a holiday")}</span>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-muted">{a("From")}<input type="date" className="input text-ink" value={from} onChange={(e) => setPause(e.target.value, to)} /></label>
            <label className="grid gap-1 text-muted">{a("Until")}<input type="date" className="input text-ink" value={to} min={from || undefined} onChange={(e) => setPause(from, e.target.value)} /></label>
          </div>
          {(p.pause_from || from || to) && <button type="button" className="btn-ghost min-h-11 w-fit" onClick={() => { setFrom(""); setTo(""); if (p.pause_from) void save({ pause_from: null, pause_to: null }); }}>{a("Remove the pause")}</button>}
        </div>
        <div className="grid gap-2"><span className="font-medium">{a("Send one now")}</span>
          <div className="flex flex-wrap gap-2">{([["morning", "Morning"], ["evening", "Evening"], ["weekly", "Weekly"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => sendNow(k)} className="btn-ghost min-h-11">{a(l)}</button>)}</div>
          {note && <p role="status" className="text-muted">{note}</p>}
        </div>
      </div>}
    </div>
  );
}

function Slot({ title, on, flip, parts, children }: { title: string; on: boolean; flip: () => void; parts: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <div className="flex min-h-11 items-center justify-between gap-3"><span className="text-base font-medium">{title}</span><Toggle on={on} label={title} onClick={flip} /></div>
      {on && <>{children}<div className="flex flex-wrap gap-2">{parts}</div></>}
    </div>
  );
}

function Auto({ auto, label, onAuto, onOwn }: { auto: boolean; label: string; onAuto: () => void; onOwn: () => void }) {
  const a = useA();
  const cls = (on: boolean) => `min-h-11 rounded-xl border px-3 py-2 ${on ? "border-accent bg-soft text-accent" : "border-line text-muted"}`;
  return <div className="grid grid-cols-2 gap-2"><button type="button" aria-pressed={auto} onClick={() => !auto && onAuto()} className={cls(auto)}>{label}</button><button type="button" aria-pressed={!auto} onClick={() => auto && onOwn()} className={cls(!auto)}>{a("Set time")}</button></div>;
}

// Saved when the person leaves the field: a time picker changes several times on the way.
function Time({ label, value, save }: { label: string; value: string; save: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input type="time" step={300} aria-label={label} className="input" value={v} onChange={(e) => setV(e.target.value)} onBlur={async () => { if (v !== value && !(v && await save(v))) setV(value); }} />;
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className="grid h-12 w-14 shrink-0 place-items-center">
      <span aria-hidden="true" className={`relative h-7 w-12 rounded-full transition ${on ? "bg-accent" : "bg-line"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}
