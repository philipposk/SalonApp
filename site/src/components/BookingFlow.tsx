"use client";
import { pageComing } from "./Skeleton";
import { waHref, waLabel } from "@/lib/waLink";
import { BOOKING_DETAILS_KEY, forgetBookingDetails, isTeamDevice, track } from "@/lib/track";
import { deviceAction, deviceBookingsEnabled, myLabel, visitsChanged } from "@/lib/deviceBookings";
import { VisitCalendar } from "./VisitCalendar";
import { AppReminders } from "./AppReminders";
import { buzzDone, inApp } from "@/lib/app";
import { LegalNote } from "./LegalNote";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { lookupBooking, rescheduleBooking, type BookingInfo } from "@/lib/data";
import { canDo, fmtDate, fmtDay, fmtTime, salonDays, tzParts, type Slot } from "@/lib/slots";
import type { BookingResult, SalonSettings, Service, Staff } from "@/lib/types";
import { isSimple } from "@/lib/types";
import { Avatar } from "./Avatar";
import { StaffProfilePreview } from "./StaffProfilePreview";
import { staffTitle } from "@/lib/staff-title";
import { ArrowLeftIcon, WhatsAppIcon, CheckIcon } from "./Icons";
import { useLang, useT } from "./Lang";
import { locale, pick } from "@/lib/i18n";
import { clubCfg, dealFor, getDeals, type Deal } from "@/lib/club";
import { eur } from "@/lib/money";
import { useClubT, useMember } from "./Club";
import { sb } from "@/lib/supabase";
import { emailFix, fullNameOk, phoneOk, onlyAddOns, pickFlags } from "@/lib/checks";
import { hairBookingNote, nailBookingNote } from "@/lib/tryOnBooking";
import { fromIsoDay, isoDay, windowDays } from "@/lib/bookingWindow";
import { detailsFromHash, validDay } from "@/lib/availability";

import { bookSafely } from "@/lib/bookSafely";
import { deviceDateStarts as getDateStarts } from "@/lib/deviceDateStarts";
import type { AvailDay } from "@/lib/availability";

type Step = 0 | 1 | 2 | 3;

export function BookingFlow({ settings, services, staff }: { settings: SalonSettings; services: Service[]; staff: Staff[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const lang = useLang(); const t = useT(); const b = t.book; const loc = locale(lang);
  const nm = (s: Service) => pick(lang, s.name, s.name_en);

  const [picked, setPicked] = useState<string[]>(() => {
    // One service, or several separated by commas.
    const ids = (params.get("service") ?? "").split(",");
    return services.filter((x) => ids.includes(x.id)).map((x) => x.id);
  });
  const [staffId, setStaffId] = useState<string>(() => {
    const p = params.get("staff");
    return p && staff.some((x) => x.id === p) ? p : "any";
  });
  const rid = params.get("reschedule"); const rtoken = params.get("token") ?? "";
  const [moving, setMoving] = useState<BookingInfo | null>(null);
  const [moveLost, setMoveLost] = useState(false); const [moveTry, setMoveTry] = useState(0);
  const [step, setStep] = useState<Step>(() => (rid ? 2 : picked.length && !onlyAddOns(services.filter((s) => picked.includes(s.id))) ? (params.get("staff") || params.get("date") ? 2 : 1) : 0));
  const dayRef = useRef<HTMLButtonElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const dateHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusDate = useRef(false);
  useEffect(() => {
    if (step === 2 && focusDate.current) {
      focusDate.current = false;
      dateHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [step]);
  const [day, setDay] = useState<Date | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  // A link from /availability (or an AI assistant) names the day and time. Used once, when free times load.
  const wanted = useRef(!rid && picked.length && validDay(params.get("date") ?? "") ? { date: params.get("date")!, time: params.get("time") ?? "" } : null);
  const [gone, setGone] = useState("");
  const [calendar,setCalendar] = useState<{key:string;rows:AvailDay[]|null}|null>(null);
  const [busyRetry, setBusyRetry] = useState(0);
  const hairLook = hairBookingNote(params.get("hairLook"), services.find(({ id }) => id === params.get("service"))?.id ?? null, lang);
  const nailLook = nailBookingNote(params.get("nailLook"), lang);
  const [form, setForm] = useState(() => ({ name: "", phone: "", email: "", notes: rid ? "" : hairLook || nailLook }));
  const [teamDevice, setTeamDevice] = useState(false);
  const entryId = useId();
  const fieldName = (visitor: string, index: number) => teamDevice ? `manual-${entryId}-${index}` : visitor;
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<BookingResult | null>(null);
  // Emily Club: optional. A signed-in member gets details filled in, a stamp and any deal that fits.
  const club = clubCfg(settings).enabled && !isSimple(settings); const ct = useClubT(); const { me } = useMember();
  const [deals, setDeals] = useState<Deal[]>([]);
  useEffect(() => { if (club) getDeals().then(setDeals); }, [club]);
  useEffect(() => { if (me && !isTeamDevice()) setForm((f) => ({ ...f, name: f.name || me.name, phone: f.phone || me.phone, email: f.email || me.email })); }, [me]);
  const [cat, setCat] = useState<string>("*");

  // Changing the time of an existing booking: same services and person, straight to the times.
  useEffect(() => {
    if (!rid) return;
    let current=true; setMoveLost(false);
    (deviceBookingsEnabled && !rtoken ? (isTeamDevice() ? Promise.resolve(null) : deviceAction("detail",{id:rid}).then(r=>r.booking || (r.error==="unavailable"?"offline" as const:null))) : lookupBooking(rid, rtoken)).then((bk) => {
      if(!current)return;
      if (bk === "offline") { setMoveLost(true); return; }
      if (!bk || bk.status !== "confirmed" || (!rtoken && isTeamDevice())) { router.replace(rtoken ? `/book/manage?id=${rid}&token=${encodeURIComponent(rtoken)}` : "/book/manage"); return; }
      setMoving(bk); setPicked(bk.service_ids); setStaffId(bk.staff_id); setStep(2);
    });
    return()=>{current=false;};
  }, [rid, rtoken, router, moveTry]);

  // An assistant can pass the client's details after the # of the link. That part never reaches a
  // server; it is read once and removed from the address. The client still checks and confirms.
  const [fromLink, setFromLink] = useState(false);
  useEffect(() => {
    const manual = isTeamDevice();
    setTeamDevice(manual);
    if (manual) {
      // A shared salon device must never reuse another client's or the member account's information.
      forgetBookingDetails();
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      if (["name", "phone", "email", "notes"].some(key => fragment.has(key))) {
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
      setForm({ name: "", phone: "", email: "", notes: "" });
      setFromLink(false);
      return;
    }
    const given = rid ? null : detailsFromHash(window.location.hash);
    if (given) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setForm((f) => ({ name: given.name || f.name, phone: given.phone || f.phone, email: given.email || f.email, notes: given.notes || f.notes }));
      setFromLink(true);
      return; // never mix in details saved on this device: they may be someone else's
    }
    try { const saved = JSON.parse(localStorage.getItem(BOOKING_DETAILS_KEY) || "null"); if (saved) setForm((f) => ({
      ...f,
      name: f.name || (typeof saved.name === "string" ? saved.name : ""),
      phone: f.phone || (typeof saved.phone === "string" ? saved.phone : ""),
      email: f.email || (typeof saved.email === "string" ? saved.email : ""),
    })); } catch {}
  }, [rid]);

  // A staff login may occur in another tab while a customer's form or receipt is visible.
  // Clear a pre-existing personal draft exactly once on becoming a shared device; never erase
  // the new details staff manually entered on ordinary focus/visibility changes afterwards.
  useEffect(() => {
    let wasTeam = isTeamDevice();
    const enteredTeam = () => {
      if (wasTeam || !isTeamDevice()) return;
      wasTeam = true; setTeamDevice(true); forgetBookingDetails();
      setForm({name:"",phone:"",email:"",notes:""}); setFromLink(false); setResult(null);
      setCodeFor("");setCode("");setCodeErr("");setAskCode(false);
      const fragment=new URLSearchParams(window.location.hash.slice(1));
      if (["name","phone","email","notes"].some(k=>fragment.has(k))) window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
      if(rid){setMoving(null);setSlot(null);router.replace("/book");}
    };
    window.addEventListener("storage",enteredTeam);window.addEventListener("pageshow",enteredTeam);
    document.addEventListener("visibilitychange",enteredTeam);window.addEventListener("focus",enteredTeam);
    return()=>{window.removeEventListener("storage",enteredTeam);window.removeEventListener("pageshow",enteredTeam);document.removeEventListener("visibilitychange",enteredTeam);window.removeEventListener("focus",enteredTeam);};
  },[rid,router]);

  const chosen = useMemo(() => services.filter((s) => picked.includes(s.id)), [services, picked]);
  const price = chosen.reduce((a, s) => a + s.price, 0);
  const eligible = useMemo(() => staff.filter((s) => canDo(s, picked)), [staff, picked]);
  const person = staff.find((s) => s.id === staffId);
  const deal = club && slot && !moving ? dealFor(deals, !!me, slot.start, chosen) : null;
  // Short hints for picks that are usually a mistake. They never block; the salon sees the same flags on the booking.
  const addOnsOnly = onlyAddOns(chosen);
  const hints = addOnsOnly ? [b.needsMain] : pickFlags(chosen).map((f) => b.flags[f]).filter(Boolean);
  // Deal times (marked by the salon) get a small tag on the time button. Non-members see what they would save.
  const slotDeal = (s: Slot) => (club && !moving ? dealFor(deals, true, s.start, chosen) : null);
  const fixEmail = emailFix(form.email);

  // Reset staff if the chosen person can't do the new selection.
  // Each step starts at the top on phones, so the new choices are in view.
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [step]);
  useEffect(() => { if (staffId !== "any" && !eligible.some((s) => s.id === staffId)) setStaffId("any"); }, [eligible, staffId]);

  const days = useMemo(() => salonDays(windowDays(settings)), [settings]);

  const serviceKey=JSON.stringify(picked);
  const key=JSON.stringify([serviceKey,staffId,rid,rtoken,busyRetry,days.length,days[0]?.getTime()]);
  const rows=calendar?.key===key?calendar.rows:undefined;
  const busy=rows!==undefined && rows!==null;
  const busyErr=rows===null;
  useEffect(()=>{
    if(step!==2 || (rid&&!moving))return;
    let active=true;
    getDateStarts({settings,services,staff,ids:JSON.parse(serviceKey),artist:staffId==="any"?null:staffId,days,move:rid?{id:rid,token:rtoken}:undefined})
      .then(rows=>{if(active)setCalendar({key,rows})}).catch(()=>{if(active)setCalendar({key,rows:null})});
    return ()=>{active=false};
  },[step,rid,rtoken,moving,days,serviceKey,staffId,key,settings,services,staff]);
  const slotsByDay=useMemo(()=>{
    const byDate=new Map((rows??[]).map(d=>[d.date,d.slots]));
    return new Map(days.map(d=>[d.getTime(),byDate.get(isoDay(d))??[]]));
  },[rows,days]);
  const allFull=busy && days.every(d=>!slotsByDay.get(d.getTime())?.length);
  useEffect(() => {
    if (step !== 2 || !busy) return;
    const w = wanted.current;
    if (w) {
      wanted.current = null;
      const d = days.find((x) => isoDay(x) === w.date);
      const free = (d && slotsByDay.get(d.getTime())) || [];
      const s = w.time ? free.find((x) => fmtTime(x.start) === w.time) : undefined;
      if (s) { setDay(d!); setSlot(s); setStep(3); return; }
      if (w.time || !free.length) setGone(`${fmtDay(fromIsoDay(w.date), loc)}${/^\d{2}:\d{2}$/.test(w.time) ? `, ${w.time}` : ""}`);
      if (d && free.length) { setDay(d); return; }
    }
    if (!day || !(slotsByDay.get(day.getTime())?.length)) {
      const first = days.find((d) => slotsByDay.get(d.getTime())?.length);
      if (first) setDay(first);
      else setDay(days[0]);
    }
  }, [step, busy, slotsByDay, day, days, loc]);

  // Opened days can sit weeks along the strip: bring the picked one into view.
  useEffect(() => {
    const el = dayRef.current, strip = el?.parentElement;
    if (el && strip) strip.scrollLeft = el.offsetLeft - strip.offsetLeft - (strip.clientWidth - el.clientWidth) / 2;
  }, [day, step, busy]);
  useEffect(() => { if (result && !result.ok) errRef.current?.scrollIntoView({ block: "center" }); }, [result]);

  const daySlots = day ? slotsByDay.get(day.getTime()) ?? [] : [];
  const shown = daySlots;
  const groups = [
    { label: b.morning, list: shown.filter((s) => tzParts(s.start).h < 12) },
    { label: b.afternoon, list: shown.filter((s) => tzParts(s.start).h >= 12 && tzParts(s.start).h < 17) },
    { label: b.evening, list: shown.filter((s) => tzParts(s.start).h >= 17) },
  ].filter((g) => g.list.length);
  const phone = settings.phone?.trim();
  const wa = waHref(settings, lang);

  const toggle = (id: string) => { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); setSlot(null); };

  async function move() {
    if (!slot || !rid) return;
    setSending(true);
    const artist=staffId === "any" ? (slot.staffIds.length === 1 ? slot.staffIds[0] : null) : staffId;
    let r: BookingResult;
    if (deviceBookingsEnabled && !rtoken) {
      const out=isTeamDevice()?{ok:false,error:"notFound",replacement:undefined}:await deviceAction("move",{id:rid,artist,start:slot.start.toISOString()});
      r=out.ok && out.replacement?{ok:true,...out.replacement}:{ok:false,error:out.error||"generic"};
    } else r=await rescheduleBooking(rid, rtoken, artist,slot.start.toISOString());
    if (r.ok && rtoken) visitsChanged();
    setSending(false);
    if (!r.ok) { setCalendar(null); setBusyRetry(n=>n+1); setSlot(null); router.refresh(); }
    setResult(r);
  }

  // Optional email code (admin switch). Returns true once the visitor is signed in with the booking email.
  const [codeFor, setCodeFor] = useState(""); const [code, setCode] = useState(""); const [codeErr, setCodeErr] = useState("");
  // Also asked for when the salon's database finds the booking unusual (many from one phone or connection).
  const [askCode, setAskCode] = useState(false); const needCode = !!settings.verify_email || askCode;
  async function sendCode(email: string) {
    const c = sb(); if (!c) return;
    setSending(true); setCodeErr("");
    const { error } = await c.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    setSending(false);
    if (error) setCodeErr(t.errors.send_fail); else { setCodeFor(email); setCode(""); }
  }
  async function verified() {
    const c = sb(); if (!c) return true;
    const email = form.email.trim().toLowerCase();
    const { data } = await c.auth.getSession();
    if (data.session?.user.email?.toLowerCase() === email) return true;
    if (codeFor === email && code.trim()) {
      setSending(true); setCodeErr("");
      const { error } = await c.auth.verifyOtp({ email, token: code.replace(/\s/g, ""), type: "email" });
      setSending(false);
      if (error) { setCodeErr(t.errors.bad_code); return false; }
      return true;
    }
    if (codeFor !== email) await sendCode(email);
    return false;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    if (isTeamDevice() && !teamDevice) { forgetBookingDetails();setTeamDevice(true);setForm({name:"",phone:"",email:"",notes:""});setFromLink(false);return; }
    setResult(null);
    // Clients give first name and surname. The salon's own devices may enter what they have.
    if (!isTeamDevice() && !fullNameOk(form.name)) { setResult({ ok: false, error: "need_surname" }); return; }
    if (!phoneOk(form.phone)) { setResult({ ok: false, error: "bad_phone" }); return; }
    if (needCode && !(await verified())) return;
    setSending(true);
    if (isTeamDevice()) forgetBookingDetails();
    else {
      try { localStorage.setItem(BOOKING_DETAILS_KEY, JSON.stringify({ name: form.name, phone: form.phone, email: form.email })); } catch {}
    }
    const r = await bookSafely({
      service_ids: picked,
      staff_id: staffId === "any" ? (slot.staffIds.length === 1 ? slot.staffIds[0] : "any") : staffId,
      starts_at: slot.start.toISOString(), ...form,
    });
    setSending(false);
    if (!r.ok && r.error === "need_code" && !needCode) {
      setAskCode(true);
      const email = form.email.trim().toLowerCase();
      if (email) await sendCode(email); else setResult({ ok: false, error: "code_email" });
      return;
    }
    if (!r.ok) {
      // Only a problem with the time sends the client back to pick another. Opening rules may have changed meanwhile.
      if (["slot", "hours", "past", "full", "far"].includes(r.error)) { setCalendar(null); setBusyRetry(n=>n+1); setSlot(null); setStep(2); router.refresh(); }
    }
    else if (!moving) {
      if (isTeamDevice()) setForm({ name: "", phone: "", email: "", notes: "" });
      track("book", chosen.map((s) => s.name).join(", "));
    }
    setResult(r);
  }

  if (result?.ok) return <Confirmed r={result} services={chosen} settings={settings} moved={!!moving} joinHint={club && !me ? ct.bookedJoin : ""} />;
  if (rid && !moving && moveLost) return <div role="alert" className="container-x py-16 text-muted"><p>{t.errors.offline}</p><button type="button" onClick={() => setMoveTry((n) => n + 1)} className="btn-ghost mt-4">{b.tryAgain}</button></div>;
  if (rid && !moving) return <div className="container-x py-16 text-muted">{t.manage.loading}</div>;
  const errText = result && !result.ok ? (t.errors as Record<string, string>)[result.error] ?? t.errors.generic : "";

  const canNext = [picked.length > 0 && !addOnsOnly, true, !!slot, false][step];

  return (
    <div className="salon-book-marble container-x grid gap-4 pt-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8 lg:pb-16">
      <div className="min-w-0">
        {/* Booking progress: only the current label is visible. */}
        <ol className={`mb-6 flex items-center gap-1.5 overflow-x-auto text-sm sm:gap-2 ${moving ? "hidden" : ""}`}>
          {b.steps.map((label, i) => {
            const active = i === step;
            return (
              <li key={label} className="shrink-0">
                <button type="button" disabled={i > step} aria-label={`${i + 1}. ${label}`} aria-current={active ? "step" : undefined}
                  onClick={() => setStep(i as Step)}
                  className={`flex h-11 items-center gap-2 whitespace-nowrap rounded-full transition ${active
                    ? "bg-accent px-2.5 text-accent-ink sm:px-3"
                    : `w-11 justify-center border border-line ${i < step ? "bg-soft text-ink hover:border-accent" : "text-muted"}`}`}>
                  <span aria-hidden="true" className={active ? "grid h-5 w-5 place-items-center rounded-full bg-accent-ink/20 text-xs" : "text-xs"}>{i + 1}</span>
                  {active && <span>{label}</span>}
                </button>
              </li>
            );
          })}
        </ol>

        {errText && <div ref={errRef} role="alert" className="mb-6 rounded-xl border border-accent/40 bg-soft p-4 text-sm">{errText}</div>}

        {step === 0 && (
          <section aria-labelledby="book-services-title">
            <h1 id="book-services-title" className="sr-only">{b.whatTitle}</h1>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {["*", ...Array.from(new Set(services.map((s) => s.category)))].map((c) => (
                <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className={`salon-control min-h-11 whitespace-nowrap rounded-full border px-4 py-2 text-sm ${cat === c ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{c === "*" ? b.all : t.cat[c] ?? c}</button>
              ))}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {services.filter((s) => cat === "*" || s.category === cat).map((s) => {
                const on = picked.includes(s.id);
                return (
                  <button key={s.id} onClick={() => toggle(s.id)} aria-pressed={on}
                    className={`salon-control card flex items-start gap-4 p-5 text-left ${on ? "!border-accent ring-2 ring-accent/30" : "hover:border-accent/50"}`}>
                    <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs ${on ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>{on ? <CheckIcon size={14} /> : null}</span>
                    <span className="flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{nm(s)}</span>
                        <span className="font-semibold tabular-nums text-accent">€{s.price}</span>
                      </span>
                      <span className="mt-1 block text-sm text-muted">{pick(lang, s.description, s.description_en)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="title text-2xl sm:text-3xl">{b.whoTitle}</h1>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <StaffChoice active={staffId === "any"} onClick={() => { setStaffId("any"); setSlot(null); setStep(2); }}
                title={b.anyone} sub={b.anyoneSub} icon={<div className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-soft to-accent/30 font-script text-3xl text-accent">E</div>} />
              {eligible.map((p) => {
                const choose = () => { focusDate.current = true; setStaffId(p.id); setSlot(null); setStep(2); };
                const { name, title, slug, photo_url, bio, specialties, gallery } = p;
                return (
                  <div key={p.id} className={`card flex items-center justify-between gap-2 p-2.5 ${staffId === p.id ? "!border-accent ring-2 ring-accent/30" : ""}`}>
                    <button type="button" onClick={choose} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                      <Avatar name={name} src={photo_url} size={44} className="shrink-0" illustrated seed={slug} decorative />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{name}</span>
                        <span className="block text-xs text-muted">{staffTitle(title, lang)}</span>
                      </span>
                    </button>
                    <StaffProfilePreview person={{ name, title, slug, photo_url, bio, specialties, gallery }} onChoose={choose}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line px-2.5 text-xs font-medium text-ink hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                      {lang === "el" ? "Προφίλ" : "Profile"}
                    </StaffProfilePreview>
                  </div>
                );
              })}
            </div>
            {eligible.length < staff.length && <p className="mt-4 text-xs text-muted">{b.onlyEligible}</p>}
          </section>
        )}

        {step === 2 && (
          <section>
            <h1 ref={dateHeadingRef} tabIndex={-1} className="title text-2xl sm:text-3xl focus:outline-none">{moving ? b.moving : b.timeTitle}</h1>
            <p className="mt-2 text-muted">{moving ? b.movingSub(`${chosen.map(nm).join(" + ")}, ${fmtDay(new Date(moving.starts_at), loc)} ${fmtTime(new Date(moving.starts_at))}`) : b.timeSub(person ? person.name : b.anyoneLower)}</p>
            {busyErr ? (
              <div className="mt-8"><p className="text-muted">{b.loadErr}</p><button type="button" onClick={() => setBusyRetry((n) => n + 1)} className="btn-ghost mt-3">{b.tryAgain}</button></div>
            ) : !busy ? (
              <div className="mt-8"><p role="status" className="mb-3 text-sm text-muted">{b.loadingTimes}</p><div aria-hidden="true" className="grid grid-cols-4 gap-2 sm:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-soft" />)}</div></div>
            ) : (
              <>
                {gone && !allFull && <p role="status" className="mt-6 rounded-2xl border border-line bg-soft/60 p-4 text-sm">{b.wantedGone(gone)}</p>}
                {allFull && (
                  <div role="status" className="mt-6 rounded-2xl border border-line bg-soft/60 p-4 text-sm">
                    <p className="font-medium">{b.allFull}</p>
                    <p className="mt-1 text-muted">{b.allFullSub}</p>
                    {phone && <a href={`tel:${phone.replace(/[^+0-9]/g, "")}`} className="btn-ghost mt-3 inline-flex min-h-11 items-center">{b.callN(phone)}</a>}
                  </div>
                )}
                <div className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                  {days.map((d) => {
                    const n = slotsByDay.get(d.getTime())?.length ?? 0;
                    const full = !n;
                    const status=rows?.find(x=>x.date===isoDay(d))?.status??"unavailable";
                    const label=status==="closed"?(lang==="el"?"Κλειστά":"Closed"):status==="full"?(lang==="el"?"Πλήρες":"Fully booked"):(lang==="el"?"Χωρίς ώρες":"No times");
                    const on = day?.getTime() === d.getTime();
                    return (
                      <button key={d.getTime()} ref={on ? dayRef : undefined} disabled={!n} aria-pressed={on} onClick={() => { setDay(d); setSlot(null); }}
                        aria-label={full ? `${fmtDay(d, loc)}, ${label}` : undefined}
                        className={`salon-control flex w-16 shrink-0 flex-col items-center rounded-2xl border py-3 ${on ? (full ? "border-ink/40 bg-soft text-ink" : "border-accent bg-accent text-accent-ink") : full ? "border-line bg-surface text-muted" : "border-line bg-surface"} disabled:opacity-35`}>
                        <span className="text-[11px] uppercase tracking-wider opacity-80">{fmtDate(d, { weekday: "short" }, loc)}</span>
                        <span className={`text-xl font-light ${full ? "line-through decoration-1" : ""}`}>{tzParts(d).d}</span>
                        <span className="text-[10px] opacity-80">{fmtDate(d, { month: "short" }, loc)}</span>
                        {full ? <span className="mt-0.5 text-[9px] font-medium uppercase leading-[10px] tracking-wide">{label}</span>
                          : <span className={`mt-1 h-1.5 w-1.5 rounded-full ${n ? (on ? "bg-accent-ink" : "bg-accent") : "bg-transparent"}`} />}
                      </button>
                    );
                  })}
                </div>
                {day && <div className="mt-6 text-sm font-medium">{fmtDay(day, loc)}</div>}
                {(() => { const p = daySlots.map(slotDeal).find(Boolean)?.deal.percent; return p && !me ? <p className="mt-1 text-sm text-accent">{b.memberOff(p)}. <Link href="/account" className="underline">{ct.signIn}</Link></p> : null; })()}
                {groups.length ? groups.map((g) => (
                  <div key={g.label} className="mt-4">
                    <div className="mb-2 text-xs uppercase tracking-wider text-muted">{g.label}</div>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {g.list.map((s) => {
                        const on = slot?.start.getTime() === s.start.getTime();
                        const sd = slotDeal(s);
                        return (
                          <button key={s.start.getTime()} onClick={() => { setSlot(s); setResult(null); }} aria-pressed={on}
                            className={`salon-control relative min-h-11 rounded-xl border py-2.5 text-sm tabular-nums ${on ? "border-accent bg-accent text-accent-ink" : sd ? "border-accent/60 bg-surface hover:border-accent" : "border-line bg-surface hover:border-accent"}`}>
                            {fmtTime(s.start)}
                            {sd && <span className={`absolute -top-2 right-1 rounded-full px-1.5 text-[10px] leading-4 ${on ? "bg-accent-ink text-accent" : "bg-accent text-accent-ink"}`}>-{sd.deal.percent}%</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )) : <p className="mt-6 text-muted">{b.noTimes}{staffId !== "any" ? b.noTimesAny : ""}.</p>}
              </>
            )}
          </section>
        )}

        {step === 3 && slot && (
          <section>
            <p className="text-muted">{b.detailsSub}</p>
            {fromLink && <p role="status" className="mt-3 rounded-2xl border border-line bg-soft/60 p-4 text-sm">{b.checkDetails}</p>}
            {club && !teamDevice && (me ? <p className="mt-3 text-sm text-accent">{ct.bookAs(me.name.split(" ")[0])}</p>
              : <p className="mt-3 text-sm text-muted">{ct.bookHint} <Link href="/account" className="text-accent underline">{ct.signIn}</Link></p>)}
            <form id="details" autoComplete={teamDevice ? "off" : undefined} onSubmit={submit} className="mt-6 grid max-w-lg gap-4">
              <Field label={b.name}><input required name={fieldName("name",1)} autoComplete={teamDevice ? "off" : "name"} placeholder={b.name} className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label={b.mobile}><input required name={fieldName("phone",2)} type="tel" autoComplete={teamDevice ? "off" : "tel"} inputMode="tel" placeholder={b.mobile} pattern="[+0-9 \(\)\-]{10,20}" title={t.errors.bad_phone} className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label={b.email}><input name={fieldName("email",3)} type="email" required={needCode} autoComplete={teamDevice ? "off" : "email"} placeholder={needCode ? b.email.replace(/ \(.*\)$/, "") : b.email} className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              {settings.whatsapp?.bookings === true && settings.mail?.client !== false && !teamDevice && !needCode && <p className="-mt-2 text-sm text-muted">{lang === "el" ? "Επιβεβαίωση και υπενθύμιση έρχονται με email ή, χωρίς email, στο WhatsApp στο κινητό σου." : "Your confirmation and reminder come by email or, without one, by WhatsApp to your mobile."}</p>}
              {fixEmail && <button type="button" onClick={() => setForm({ ...form, email: fixEmail })} className="-mt-2 justify-self-start text-sm text-accent underline underline-offset-4">{b.didYouMean(fixEmail)}</button>}
              {needCode && codeFor && codeFor === form.email.trim().toLowerCase() && (
                <div className="grid gap-3 rounded-2xl bg-soft p-4">
                  <p className="text-sm">{b.codeSent(codeFor)}</p>
                  <Field label={b.codePh}><input required autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder={b.codePh} className="input tracking-[.3em]" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
                  <div className="flex gap-4 text-sm">
                    <button type="button" disabled={sending} onClick={() => sendCode(codeFor)} className="text-accent underline underline-offset-4">{b.codeResend}</button>
                  </div>
                </div>
              )}
              {codeErr && <p role="alert" className="text-sm text-accent">{codeErr}</p>}
              <div className="grid gap-2">
                <Field label={b.notes}><textarea name={fieldName("notes",4)} autoComplete={teamDevice ? "off" : undefined} rows={3} placeholder={b.notesPh} className="input" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></Field>
                {form.notes && (hairLook || nailLook) && <button type="button" className="justify-self-start text-sm text-muted underline underline-offset-4 hover:text-ink" onClick={() => setForm((f) => ({ ...f, notes: "" }))}>{lang === "el" ? "Αφαίρεση σημείωσης" : "Remove note"}</button>}
              </div>
              <button disabled={sending} className="btn-primary mt-2 hidden !py-4 lg:inline-flex">{sending ? b.booking : codeFor && codeFor === form.email.trim().toLowerCase() ? b.codeConfirm : b.confirmBooking}</button>
              <LegalNote kind="book" />
            </form>
          </section>
        )}
      </div>

      {/* Summary: sidebar on desktop, sticky bar on mobile */}
      <aside className="hidden lg:block">
        <div className="card sticky top-24 p-6">
          <Summary chosen={chosen} price={price} person={person} slot={slot} deal={deal} />
          {hints.map((h) => <p key={h} className="mt-3 text-sm text-accent">{h}</p>)}
          <NextButton step={step} canNext={canNext} sending={sending} onNext={() => setStep((step + 1) as Step)} onMove={moving ? move : undefined} />
        </div>
      </aside>
      <button onClick={() => (moving ? router.back() : step > 0 ? setStep((step - 1) as Step) : (pageComing("/"), router.push("/")))} className="justify-self-start text-sm text-muted hover:text-ink lg:col-span-2 lg:justify-self-start inline-flex items-center gap-1.5"><ArrowLeftIcon size={15} />{b.back}</button>
      {wa && !moving && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 justify-self-start text-sm text-accent underline-offset-4 hover:underline lg:col-span-2"><WhatsAppIcon size={18} />{waLabel(lang)}</a>}
      <div className="app-above-tabs sticky bottom-0 z-30 -mx-4 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-4">
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-medium">{chosen.length ? chosen.map(nm).join(" + ") : b.choose}</div>
            <div className="text-muted">{chosen.length > 0 && <span className="font-medium text-ink">{eur(price - (deal?.discount ?? 0))}</span>}</div>
            {slot && <div className="truncate text-muted">{fmtDate(slot.start, { weekday: "short", day: "numeric", month: "short" }, loc)}, {fmtTime(slot.start)}</div>}
            {hints.map((h) => <div key={h} className="truncate text-accent">{h}</div>)}
          </div>
          <div className="w-40 max-w-[49%] shrink-0"><NextButton step={step} canNext={canNext} sending={sending} onNext={() => setStep((step + 1) as Step)} onMove={moving ? move : undefined} /></div>
        </div>
      </div>
    </div>
  );
}

function NextButton({ step, canNext, sending, onNext, onMove }: { step: Step; canNext: boolean; sending: boolean; onNext: () => void; onMove?: () => void }) {
  const b = useT().book;
  if (onMove) return <button key="move" type="button" onClick={onMove} disabled={!canNext || sending} className="btn-primary w-full lg:mt-6">{sending ? b.booking : b.confirmMove}</button>;
  if (step === 3) return <button key="submit" type="submit" form="details" disabled={sending} className="btn-primary mt-0 w-full lg:mt-6">{sending ? b.booking : b.confirm}</button>;
  if (step === 1) return <button key="advance" type="button" onClick={(event) => { event.preventDefault(); onNext(); }} className="btn-ghost w-full lg:mt-6">{b.skip}</button>;
  return <button key="advance" type="button" onClick={(event) => { event.preventDefault(); onNext(); }} disabled={!canNext} className="btn-primary w-full lg:mt-6">{b.next}</button>;
}

function Summary({ chosen, price, person, slot, deal }: { chosen: Service[]; price: number; person?: Staff; slot: Slot | null; deal?: { deal: Deal; discount: number } | null }) {
  const lang = useLang(); const t = useT(); const b = t.book; const ct = useClubT();
  return (
    <div>
      <div className="eyebrow">{b.visit}</div>
      {chosen.length ? (
        <ul className="mt-4 space-y-2 text-sm">
          {chosen.map((s) => <li key={s.id} className="flex justify-between gap-3"><span>{pick(lang, s.name, s.name_en)}</span><span className="text-muted">€{s.price}</span></li>)}
        </ul>
      ) : <p className="mt-4 text-sm text-muted">{b.nothing}</p>}
      <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
        <Row k={b.with} v={person ? person.name : b.anyone} />
        <Row k={b.when} v={slot ? `${fmtDate(slot.start, { weekday: "short", day: "numeric", month: "short" }, locale(lang))}, ${fmtTime(slot.start)}` : "—"} />
      </div>
      {deal && <div className="mt-4 flex justify-between gap-3 border-t border-line pt-4 text-sm text-accent"><span>{ct.deal}: {pick(lang, deal.deal.title, deal.deal.title_en)}</span><span>-{eur(deal.discount)}</span></div>}
      <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
        <span className="text-sm text-muted">{b.total}</span><span className="text-2xl font-light">{eur(price - (deal?.discount ?? 0))}</span>
      </div>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>;
// Placeholder-style fields: the label is read by screen readers only.
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="grid"><span className="sr-only">{label}</span>{children}</label>;

function StaffChoice({ active, onClick, title, sub, icon }: { active: boolean; onClick: () => void; title: string; sub: string; icon: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active} className={`salon-control card flex items-center gap-4 p-4 text-left ${active ? "!border-accent ring-2 ring-accent/30" : "hover:border-accent/50"}`}>
      {icon}
      <span><span className="block font-medium">{title}</span><span className="block text-sm text-muted">{sub}</span></span>
    </button>
  );
}

function Confirmed({ r, services, settings, moved, joinHint }: { r: Extract<BookingResult, { ok: true }>; services: Service[]; settings: SalonSettings; moved?: boolean; joinHint?: string }) {
  const lang = useLang(); const t = useT(); const b = t.book; const loc = locale(lang);
  const start = new Date(r.starts_at); const end = new Date(r.ends_at);
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
   let active=true;
   if(deviceBookingsEnabled && !r.demo && !isTeamDevice()){
    void (async()=>{const put=r.token?await deviceAction("remember",{id:r.id,token:r.token}):{ok:true};
     if(!put.ok)return;
     // A readback also catches blocked cookies. Never recast persistence failure as a failed booking.
     const check=await deviceAction("detail",{id:r.id});if(active && !isTeamDevice())setSaved(!!check.booking);
    })();
   }
   return()=>{active=false;};
  },[r.id,r.token,r.demo]);
  useEffect(buzzDone, []);
  const title = b.calTitle(services.map((s) => pick(lang, s.name, s.name_en)).join(" + "), settings.name);
  const manage = r.token ? `/book/manage?id=${r.id}&token=${r.token}` : null;

  const desc = b.calDesc(r.staff_name, settings.phone);
  const ics = `/api/ics?${new URLSearchParams({ title, start: start.toISOString(), end: end.toISOString(), loc: settings.address, desc })}`;
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${[start, end].map((d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")).join("/")}&location=${encodeURIComponent(settings.address)}&details=${encodeURIComponent(desc)}`;
  return (
    <div className="container-x max-w-2xl py-16 text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent text-accent-ink"><CheckIcon size={34} /></div>
      <h1 className="title mt-6 text-3xl">{moved ? b.moved : b.booked}</h1>
      <p className="mt-3 text-lg text-muted">{b.bookedSub(fmtDay(start, loc), fmtTime(start), r.staff_name)}</p>
      {r.demo && <p className="mx-auto mt-4 max-w-md rounded-xl bg-soft p-3 text-sm">{b.demo}</p>}
      <div className="card mx-auto mt-8 max-w-md p-6 text-left text-sm">
        {services.map((s) => <div key={s.id} className="flex justify-between py-1"><span>{pick(lang, s.name, s.name_en)}</span><span className="text-muted">€{s.price}</span></div>)}
        <div className="mt-2 border-t border-line pt-3 text-muted">{settings.address}</div>
      </div>
      {deviceBookingsEnabled ? <VisitCalendar id={r.id} title={title} starts={r.starts_at} ends={r.ends_at} address={settings.address}/> : <div className="mt-8 flex flex-wrap justify-center gap-3">
        <a className="btn-primary" href={ics}>{b.addApple}</a>
        <a className="btn-ghost" href={gcal} target="_blank" rel="noreferrer">{b.addGoogle}</a>
      </div>}
      {deviceBookingsEnabled && saved && <AppReminders />}
      {joinHint && !moved && <p className="mt-8 text-sm"><Link className="text-accent underline" href="/account">{joinHint}</Link></p>}
      {deviceBookingsEnabled ?
       !r.demo && !isTeamDevice() && <div className="mt-6"><Link className="text-accent underline" href={saved?"/book/manage":manage||"/book/manage"}>{saved?myLabel(lang):b.manage}</Link>
        {saved && <p className="mt-2 text-sm text-muted">{lang==="el"?`Το ραντεβού σας αποθηκεύτηκε ${inApp()?"στην εφαρμογή":"σε αυτόν τον browser"}.`:`Your appointment is saved in this ${inApp()?"app":"browser"}.`}</p>}</div>
       : manage && <p className="mt-8 text-sm text-muted">{b.needCancel} <Link className="text-accent underline" href={manage}>{b.manage}</Link> {b.saveLink}</p>}
      <Link href="/" className="mt-10 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeftIcon size={15} />{b.home}</Link>
    </div>
  );
}
