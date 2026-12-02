"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createBooking, getBusy } from "@/lib/data";
import { canDo, fmtDate, fmtDay, fmtTime, icsFor, salonDays, slotsForDay, tzParts, type Slot } from "@/lib/slots";
import type { BookingResult, Busy, SalonSettings, Service, Staff } from "@/lib/types";
import { Avatar } from "./Avatar";
import { ArrowLeftIcon, CheckIcon } from "./Icons";

type Step = 0 | 1 | 2 | 3;
const STEPS = ["Services", "Professional", "Date & time", "Your details"];

export function BookingFlow({ settings, services, staff }: { settings: SalonSettings; services: Service[]; staff: Staff[] }) {
  const params = useSearchParams();
  const router = useRouter();

  const [picked, setPicked] = useState<string[]>(() => {
    const s = params.get("service");
    return s && services.some((x) => x.id === s) ? [s] : [];
  });
  const [staffId, setStaffId] = useState<string>(() => {
    const p = params.get("staff");
    return p && staff.some((x) => x.id === p) ? p : "any";
  });
  const [step, setStep] = useState<Step>(() => (params.get("service") ? (params.get("staff") ? 2 : 1) : 0));
  const [day, setDay] = useState<Date | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [busy, setBusy] = useState<Busy[] | null>(null);
  const [busyErr, setBusyErr] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", notes: "" });
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<BookingResult | null>(null);
  const [cat, setCat] = useState<string>("All");

  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem("emily-details") || "null"); if (saved) setForm((f) => ({ ...f, ...saved, notes: "" })); } catch {}
  }, []);

  const chosen = services.filter((s) => picked.includes(s.id));
  const duration = chosen.reduce((a, s) => a + s.duration, 0);
  const price = chosen.reduce((a, s) => a + s.price, 0);
  const eligible = useMemo(() => staff.filter((s) => canDo(s, picked)), [staff, picked]);
  const team = staffId === "any" ? eligible : eligible.filter((s) => s.id === staffId);
  const person = staff.find((s) => s.id === staffId);

  // Reset staff if the chosen person can't do the new selection.
  // Each step starts at the top on phones, so the new choices are in view.
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);
  useEffect(() => { if (staffId !== "any" && !eligible.some((s) => s.id === staffId)) setStaffId("any"); }, [eligible, staffId]);

  const days = useMemo(() => salonDays(settings.booking_window_days), [settings.booking_window_days]);

  // Load busy times for the whole booking window once we reach the time step.
  useEffect(() => {
    if (step !== 2 || busy) return;
    const from = new Date(days[0].getTime() - 86400000); const to = new Date(days[days.length - 1].getTime() + 86400000);
    setBusyErr(false);
    getBusy(from.toISOString(), to.toISOString()).then((b) => (b ? setBusy(b) : setBusyErr(true)));
  }, [step, busy, days, busyErr]);

  const slotsByDay = useMemo(() => {
    if (!busy || !duration) return new Map<number, Slot[]>();
    const m = new Map<number, Slot[]>();
    for (const d of days) m.set(d.getTime(), slotsForDay({ day: d, duration, step: settings.slot_step_minutes, salonHours: settings.hours, staff: team, busy }));
    return m;
  }, [busy, days, duration, team, settings]);

  useEffect(() => {
    if (step !== 2 || !busy) return;
    if (!day || !(slotsByDay.get(day.getTime())?.length)) {
      const first = days.find((d) => slotsByDay.get(d.getTime())?.length);
      setDay(first ?? days[0]);
    }
  }, [step, busy, slotsByDay, day, days]);

  const daySlots = day ? slotsByDay.get(day.getTime()) ?? [] : [];
  const groups = [
    { label: "Morning", list: daySlots.filter((s) => tzParts(s.start).h < 12) },
    { label: "Afternoon", list: daySlots.filter((s) => tzParts(s.start).h >= 12 && tzParts(s.start).h < 17) },
    { label: "Evening", list: daySlots.filter((s) => tzParts(s.start).h >= 17) },
  ].filter((g) => g.list.length);

  const toggle = (id: string) => { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); setSlot(null); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    setSending(true);
    try { localStorage.setItem("emily-details", JSON.stringify({ name: form.name, phone: form.phone, email: form.email })); } catch {}
    const r = await createBooking({
      service_ids: picked,
      staff_id: staffId === "any" ? (slot.staffIds.length === 1 ? slot.staffIds[0] : "any") : staffId,
      starts_at: slot.start.toISOString(), ...form,
    });
    setSending(false);
    if (!r.ok) { setBusy(null); setSlot(null); setStep(2); }
    setResult(r);
  }

  if (result?.ok) return <Confirmed r={result} services={chosen} settings={settings} />;

  const canNext = [picked.length > 0, true, !!slot, false][step];

  return (
    <div className="container-x grid gap-8 pb-40 pt-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-16">
      <div className="min-w-0">
        {/* Stepper */}
        <ol className="mb-8 flex gap-2 overflow-x-auto text-sm">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button
                disabled={i > step}
                onClick={() => setStep(i as Step)}
                className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 transition ${i === step ? "bg-accent text-accent-ink" : i < step ? "bg-soft text-ink" : "text-muted"}`}
              >
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i === step ? "bg-accent-ink/20" : "border border-current"}`}>{i < step ? <CheckIcon size={12} /> : i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>

        {result && !result.ok && <div className="mb-6 rounded-xl border border-accent/40 bg-soft p-4 text-sm">{result.error}</div>}

        {step === 0 && (
          <section>
            <h1 className="font-display text-4xl">What would you like?</h1>
            <p className="mt-2 text-muted">Pick one or more. You can combine services in a single visit.</p>
            <div className="mt-6 flex gap-2 overflow-x-auto pb-1">
              {["All", ...Array.from(new Set(services.map((s) => s.category)))].map((c) => (
                <button key={c} onClick={() => setCat(c)} className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm ${cat === c ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{c}</button>
              ))}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {services.filter((s) => cat === "All" || s.category === cat).map((s) => {
                const on = picked.includes(s.id);
                return (
                  <button key={s.id} onClick={() => toggle(s.id)} aria-pressed={on}
                    className={`card flex items-start gap-4 p-5 text-left transition ${on ? "!border-accent ring-2 ring-accent/30" : "hover:border-accent/50"}`}>
                    <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs ${on ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>{on ? <CheckIcon size={14} /> : null}</span>
                    <span className="flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{s.name}</span>
                        <span className="font-display text-lg">€{s.price}</span>
                      </span>
                      <span className="mt-1 block text-sm text-muted">{s.description}</span>
                      <span className="mt-2 block text-xs text-muted">{s.duration} min</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="font-display text-4xl">Who would you like?</h1>
            <p className="mt-2 text-muted">Choose a favourite, or get the earliest time with anyone on the team.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <StaffChoice active={staffId === "any"} onClick={() => { setStaffId("any"); setSlot(null); setStep(2); }}
                title="Anyone available" sub="Most choice of times" icon={<div className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-soft to-accent/30 font-script text-3xl text-accent">E</div>} />
              {eligible.map((p) => (
                <StaffChoice key={p.id} active={staffId === p.id} onClick={() => { setStaffId(p.id); setSlot(null); setStep(2); }}
                  title={p.name} sub={p.title} icon={<Avatar name={p.name} src={p.photo_url} size={56} />} />
              ))}
            </div>
            {eligible.length < staff.length && <p className="mt-4 text-xs text-muted">Only showing people who do every service you picked.</p>}
          </section>
        )}

        {step === 2 && (
          <section>
            <h1 className="font-display text-4xl">Pick a time</h1>
            <p className="mt-2 text-muted">{duration} min with {person ? person.name : "anyone available"}. Times are Athens time.</p>
            {busyErr ? (
              <div className="mt-8"><p className="text-muted">We couldn't load free times right now.</p><button onClick={() => setBusyErr(false)} className="btn-ghost mt-3">Try again</button></div>
            ) : !busy ? (
              <div className="mt-8 grid grid-cols-4 gap-2 sm:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-soft" />)}</div>
            ) : (
              <>
                <div className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                  {days.map((d) => {
                    const n = slotsByDay.get(d.getTime())?.length ?? 0;
                    const on = day?.getTime() === d.getTime();
                    return (
                      <button key={d.getTime()} disabled={!n} onClick={() => { setDay(d); setSlot(null); }}
                        className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border py-3 transition ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"} disabled:opacity-35`}>
                        <span className="text-[11px] uppercase tracking-wider opacity-80">{fmtDate(d, { weekday: "short" })}</span>
                        <span className="font-display text-xl">{tzParts(d).d}</span>
                        <span className="text-[10px] opacity-80">{fmtDate(d, { month: "short" })}</span>
                        <span className={`mt-1 h-1.5 w-1.5 rounded-full ${n ? (on ? "bg-accent-ink" : "bg-accent") : "bg-transparent"}`} />
                      </button>
                    );
                  })}
                </div>
                {day && <div className="mt-6 text-sm font-medium">{fmtDay(day)}</div>}
                {groups.length ? groups.map((g) => (
                  <div key={g.label} className="mt-4">
                    <div className="mb-2 text-xs uppercase tracking-wider text-muted">{g.label}</div>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {g.list.map((s) => {
                        const on = slot?.start.getTime() === s.start.getTime();
                        return (
                          <button key={s.start.getTime()} onClick={() => setSlot(s)}
                            className={`rounded-xl border py-2.5 text-sm tabular-nums transition ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface hover:border-accent"}`}>
                            {fmtTime(s.start)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )) : <p className="mt-6 text-muted">No free times on this day. Try another date{staffId !== "any" ? " or choose “Anyone available”" : ""}.</p>}
              </>
            )}
          </section>
        )}

        {step === 3 && slot && (
          <section>
            <h1 className="font-display text-4xl">Almost done</h1>
            <p className="mt-2 text-muted">We'll only use these to confirm and remind you about your visit.</p>
            <form id="details" onSubmit={submit} className="mt-6 grid max-w-lg gap-4">
              <Field label="Full name"><input required autoComplete="name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Mobile"><input required type="tel" autoComplete="tel" inputMode="tel" placeholder="+30 69…" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Email (optional)"><input type="email" autoComplete="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Anything we should know? (optional)"><textarea rows={3} placeholder="Colour ideas, allergies, nail length…" className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
              <button disabled={sending} className="btn-primary mt-2 hidden !py-4 lg:inline-flex">{sending ? "Booking…" : "Confirm booking"}</button>
              <p className="text-xs text-muted">Free cancellation up to 24 hours before. By booking you agree to our salon policy.</p>
            </form>
          </section>
        )}
      </div>

      {/* Summary: sidebar on desktop, sticky bar on mobile */}
      <aside className="hidden lg:block">
        <div className="card sticky top-24 p-6">
          <Summary chosen={chosen} duration={duration} price={price} person={person} slot={slot} />
          <NextButton step={step} canNext={canNext} sending={sending} onNext={() => setStep((step + 1) as Step)} />
        </div>
      </aside>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 p-4 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-4">
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-medium">{chosen.length ? chosen.map((c) => c.name).join(" + ") : "Choose a service"}</div>
            <div className="text-muted">{duration ? <><span className="font-medium text-ink">€{price}</span>, {duration} min</> : " "}</div>
            {slot && <div className="truncate text-muted">{fmtDate(slot.start, { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(slot.start)}</div>}
          </div>
          <div className="w-40"><NextButton step={step} canNext={canNext} sending={sending} onNext={() => setStep((step + 1) as Step)} /></div>
        </div>
      </div>
      <button onClick={() => (step > 0 ? setStep((step - 1) as Step) : router.push("/"))} className="text-sm text-muted hover:text-ink lg:col-span-2 lg:justify-self-start inline-flex items-center gap-1.5"><ArrowLeftIcon size={15} />Back</button>
    </div>
  );
}

function NextButton({ step, canNext, sending, onNext }: { step: Step; canNext: boolean; sending: boolean; onNext: () => void }) {
  if (step === 3) return <button form="details" disabled={sending} className="btn-primary mt-0 w-full lg:mt-6">{sending ? "Booking…" : "Confirm"}</button>;
  if (step === 1) return <button onClick={onNext} className="btn-ghost w-full lg:mt-6">Skip</button>;
  return <button onClick={onNext} disabled={!canNext} className="btn-primary w-full lg:mt-6">Continue</button>;
}

function Summary({ chosen, duration, price, person, slot }: { chosen: Service[]; duration: number; price: number; person?: Staff; slot: Slot | null }) {
  return (
    <div>
      <div className="eyebrow">Your visit</div>
      {chosen.length ? (
        <ul className="mt-4 space-y-2 text-sm">
          {chosen.map((s) => <li key={s.id} className="flex justify-between gap-3"><span>{s.name}</span><span className="text-muted">€{s.price}</span></li>)}
        </ul>
      ) : <p className="mt-4 text-sm text-muted">Nothing selected yet.</p>}
      <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
        <Row k="With" v={person ? person.name : "Anyone available"} />
        <Row k="When" v={slot ? `${fmtDate(slot.start, { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(slot.start)}` : "—"} />
        <Row k="Duration" v={duration ? `${duration} min` : "—"} />
      </div>
      <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
        <span className="text-sm text-muted">Total (pay in salon)</span><span className="font-display text-2xl">€{price}</span>
      </div>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>;
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;

function StaffChoice({ active, onClick, title, sub, icon }: { active: boolean; onClick: () => void; title: string; sub: string; icon: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`card flex items-center gap-4 p-4 text-left transition ${active ? "!border-accent ring-2 ring-accent/30" : "hover:border-accent/50"}`}>
      {icon}
      <span><span className="block font-medium">{title}</span><span className="block text-sm text-muted">{sub}</span></span>
    </button>
  );
}

function Confirmed({ r, services, settings }: { r: Extract<BookingResult, { ok: true }>; services: Service[]; settings: SalonSettings }) {
  const start = new Date(r.starts_at); const end = new Date(r.ends_at);
  const title = `${services.map((s) => s.name).join(" + ")} at ${settings.name}`;
  const desc = `With ${r.staff_name}. ${settings.phone ? "Call " + settings.phone + " to change." : ""}`;
  const ics = icsFor({ title, start, end, location: settings.address, description: desc });
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${[start, end].map((d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")).join("/")}&location=${encodeURIComponent(settings.address)}&details=${encodeURIComponent(desc)}`;
  const manage = r.token ? `/book/manage?id=${r.id}&token=${r.token}` : null;
  return (
    <div className="container-x max-w-2xl py-16 text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent text-accent-ink"><CheckIcon size={34} /></div>
      <h1 className="mt-6 font-display text-5xl">You're booked!</h1>
      <p className="mt-3 text-lg text-muted">{fmtDay(start)} at {fmtTime(start)} with {r.staff_name}</p>
      {r.demo && <p className="mx-auto mt-4 max-w-md rounded-xl bg-soft p-3 text-sm">Preview mode: this booking wasn't saved. Online booking goes live once the salon database is switched on.</p>}
      <div className="card mx-auto mt-8 max-w-md p-6 text-left text-sm">
        {services.map((s) => <div key={s.id} className="flex justify-between py-1"><span>{s.name}</span><span className="text-muted">€{s.price}</span></div>)}
        <div className="mt-2 border-t border-line pt-3 text-muted">{settings.address}</div>
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <a className="btn-primary" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`} download="emily-nail-bar.ics">Add to Apple / Outlook</a>
        <a className="btn-ghost" href={gcal} target="_blank" rel="noreferrer">Add to Google Calendar</a>
      </div>
      {manage && <p className="mt-8 text-sm text-muted">Need to cancel? <Link className="text-accent underline" href={manage}>Manage your booking</Link> (save this link).</p>}
      <Link href="/" className="mt-10 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeftIcon size={15} />Back to home</Link>
    </div>
  );
}
