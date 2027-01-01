"use client";
// The front-desk tablet: today's appointment book, one column per person working.
// Opens at /staff/today (or /desk). Reads and writes the same bookings as Admin > bookings.
import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { markTeamDevice } from "@/lib/track";
import { hasBackend, sb } from "@/lib/supabase";
import { athens, canDo, fmtDate, fmtDay, fmtTime, intersect, slotsForDay, tzParts } from "@/lib/slots";
import type { Busy, DayHours, SalonSettings, Service, Staff } from "@/lib/types";
import { eur } from "@/lib/money";
import { BOOKING_COLUMNS, withPrices } from "@/lib/bookings";
import { Avatar } from "./Avatar";
import { BookingNoteIcon } from "./BookingNote";
import { BookingFollowupDetail } from "./BookingFollowups";
import { useLang } from "./Lang";
import EditBooking from "./EditBooking";
import ClientLookup, {type SelectedClient} from "./ClientLookup";
import {AdminWaitlist,type WaitlistDraft} from "./AdminWaitlist";
import { useA } from "@/lib/i18n-admin";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, CloseIcon, PhoneIcon, PlusIcon } from "./Icons";
import { useClosedDayBookings } from "./ClosedDayAlert";
import { useWaWaiting } from "./WhatsAppChats";
import { CLOSED_OK, checkFlags } from "@/lib/closedDays";
import { isClosedDay } from "@/lib/bookingWindow";
import { readPerson, savePerson } from "@/lib/deskPerson";

type Row = {
  id: string; staff_id: string; starts_at: string; ends_at: string; customer_name: string; customer_phone: string;
  notes: string | null; status: string; service_names: string; price?: number | null; discount?: number | null;
  member_id?: string | null; flags?: string[];
  kind?: string; // "block" = time a team member is not available (no client)
};
type Ymd = { y: number; m: number; d: number };
type Draft = { staffId?: string; min?: number; client?: SelectedClient };

// Same wording as Admin > bookings.
const FLAG: Record<string, string> = { two_mani: "two manicures", two_pedi: "two pedicures", two_same: "two similar services", extra_no_colour: "French or nail art without polish", two_removals: "two removals", remove_and_fill: "removal and refill together", same_day: "second booking that day", new_client: "First booking from this number: call once to check it's real" };
const REFRESH_MS = 30000;
// Dates read in Greek when the site is in Greek.
const useLoc = () => (useLang() === "el" ? "el-GR" : "en-GB");
// Phones get one person's column at a time and a compact header; tablets and up see everyone side by side.
function useNarrow(max = 767) {
  const [n, setN] = useState(false);
  useEffect(() => { const q = window.matchMedia(`(max-width: ${max}px)`); const f = () => setN(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  return n;
}

const ymd = (date: Date): Ymd => { const p = tzParts(date); return { y: p.y, m: p.m, d: p.d }; };
const noon = (k: Ymd, add = 0) => athens(k.y, k.m, k.d + add, 12);
const keyOf = (k: Ymd) => `${k.y}-${k.m}-${k.d}`;
const minOf = (date: Date) => { const p = tzParts(date); return p.h * 60 + p.min; };
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const hasPhone = (p: string) => p.replace(/\D/g, "").length >= 6;
const isBlock = (r: Row) => r.kind === "block";
const pays = (r: Row) => Number(r.price ?? 0) - Number(r.discount ?? 0);

export function Desk({ services, staff, settings }: { services: Service[]; staff: Staff[]; settings: SalonSettings }) {
  const a = useA();
  const [session, setSession] = useState<Session | null>(null);
  // Nothing is drawn on the server: the clock and "now" line must come from the tablet itself.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const c = sb(); if (!c) { setReady(true); return; }
    c.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = c.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  // The desk covers the whole screen, so the page behind it must not scroll.
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-bg text-ink">
      {!ready ? <LoadingRows label={a("Loading…")} rows={5} className="mx-auto max-w-3xl p-6" />
        : hasBackend && !session ? (
          <Notice title={a("Sign in to open the desk")} text={a("This screen is for the salon team. Sign in once on this tablet and it stays signed in.")}>
            <a href="/admin" className="btn-primary !px-8 !py-4 !text-base">{a("Sign in")}</a>
          </Notice>
        ) : <Board services={services} staff={staff} settings={settings} email={session?.user.email ?? null} />}
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="m-auto max-w-lg p-8 text-center">
      <h1 className="font-display text-4xl">{title}</h1>
      {text && <p className="mt-4 text-lg text-muted">{text}</p>}
      {children && <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

// ---------- Sample day, used only when the site runs without a database ----------
const DEMO_NAMES = ["Κατερίνα Π.", "Δήμητρα Α.", "Sofia M.", "Ελένη Κ.", "Ιωάννα Τ.", "Anna R.", "Μαρία Λ.", "Χριστίνα Β.", "Νίκη Σ.", "Βάσω Γ.", "Olga D.", "Γεωργία Μ."];
function demoDay(k: Ymd, staff: Staff[], services: Service[], hours: DayHours[]): Row[] {
  const dow = tzParts(noon(k)).dow, out: Row[] = [], now = Date.now();
  staff.forEach((s, i) => {
    const h = intersect(hours[dow], s.hours?.[dow] ?? null); if (!h) return;
    let t = toMin(h.open) + [0, 30, 60][i % 3];
    for (let j = 0; j < 6; j++) {
      const sv = services[(i * 5 + j * 2 + k.d) % services.length];
      const dur = Math.max(30, sv.duration);
      if (t + dur > toMin(h.close)) break;
      const st = athens(k.y, k.m, k.d, Math.floor(t / 60), t % 60), en = new Date(st.getTime() + dur * 60000);
      const n = i * 4 + j;
      out.push({
        id: `demo-${keyOf(k)}-${i}-${j}`, staff_id: s.id, starts_at: st.toISOString(), ends_at: en.toISOString(),
        customer_name: DEMO_NAMES[n % DEMO_NAMES.length], customer_phone: `69${String(40000000 + n * 1234567).slice(0, 8)}`,
        notes: n % 5 === 1 ? "Θέλει κόκκινο, όπως την τελευταία φορά" : null, service_names: sv.name, price: sv.price,
        status: en.getTime() < now - 20 * 60000 ? (n % 7 === 3 ? "no_show" : "done") : "confirmed",
        member_id: n % 3 === 0 ? "demo-member" : null, discount: n % 6 === 2 ? 5 : null, flags: n % 6 === 4 ? ["same_day"] : [],
      });
      t += dur + [15, 0, 45, 30][(i + j) % 4];
    }
  });
  return out;
}

// ---------- The board ----------
function Board({ services, staff, settings, email }: { services: Service[]; staff: Staff[]; settings: SalonSettings; email: string | null }) {
  const a = useA();
  const loc = useLoc();
  const lang = useLang();
  const demo = !hasBackend;
  const [now, setNow] = useState(() => new Date());
  const [picked, setPicked] = useState<Ymd | null>(null); // null = today, and it follows the calendar overnight
  const today = ymd(now);
  const day = picked ?? today;
  const isToday = keyOf(day) === keyOf(today);
  const dayId = keyOf(day);

  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<Busy[]>([]);
  const [weeklyTeam, setTeam] = useState<Staff[]>(staff);
  const [me, setMe] = useState<Staff | null | undefined>(demo ? null : undefined); const [teamErr, setTeamErr] = useState(false); const [teamTry, setTeamTry] = useState(0);
  const [offline, setOffline] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [lookup,setLookup]=useState(false);
  const [waitlist,setWaitlist]=useState<{draft?:WaitlistDraft}|null>(null);
  const [editing,setEditing]=useState<string|null>(null);
  // The salon's shared login (desk) works with every booking, like an admin, but has no other screens.
  const front = Boolean(me?.is_admin || me?.desk);
  useEffect(()=>{if(front && location.hash==="#client-search"){setLookup(true); history.replaceState(null,"",location.pathname+location.search);}},[front]);
  const [blocking, setBlocking] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [toast, setToast] = useState("");
  const demoStore = useRef(new Map<string, Row[]>());
  const refresh = useRef<{ dayId: string; version: number; pending: boolean; lastStarted: number; controller?: AbortController } | null>(null);
  // A mutation may resolve after the operator has moved to another day.
  useLayoutEffect(() => {
    refresh.current = { dayId, version: 0, pending: false, lastStarted: -Infinity };
    return () => { refresh.current?.controller?.abort(); refresh.current = null; };
  }, [dayId]);

  const say = useCallback((t: string) => { setToast(t); window.setTimeout(() => setToast((x) => (x === t ? "" : x)), 5000); }, []);

  // Private selected-day overlay. Never write these dates back into weekly hours.
  const isoRosterDate = `${day.y}-${String(day.m).padStart(2,"0")}-${String(day.d).padStart(2,"0")}`;
  const [roster,setRoster]=useState<{day:string;rows:Record<string,DayHours>|null}|null>(null);
  const [rosterTry,setRosterTry]=useState(0);
  useEffect(()=>{
    if(demo || !me)return;
    const c=sb();if(!c)return;
    let active=true,revision=0;
    async function read(){
      const version=++revision;
      const {data,error}=await c!.rpc("site_desk_date_hours",{p_day:isoRosterDate});
      if(!active||version!==revision)return;
      if(error){setRoster({day:isoRosterDate,rows:null});return}
      const rows:Record<string,DayHours>=Object.create(null);
      if(!Array.isArray(data)){setRoster({day:isoRosterDate,rows:null});return}
      for(const row of data){
        if(!row||typeof row.staff_id!=="string"||(row.hours!==null&&(!row.hours||typeof row.hours.open!=="string"||typeof row.hours.close!=="string"))){setRoster({day:isoRosterDate,rows:null});return}
        rows[row.staff_id]=row.hours;
      }
      setRoster({day:isoRosterDate,rows});
    }
    void read().catch(()=>{if(active)setRoster({day:isoRosterDate,rows:null})});
    const focus=()=>{void read().catch(()=>{if(active)setRoster({day:isoRosterDate,rows:null})})};
    window.addEventListener("focus",focus);
    return ()=>{active=false;window.removeEventListener("focus",focus)};
  },[demo,me,isoRosterDate,rosterTry]);
  const team=useMemo(()=>{
    const rows=roster?.day===isoRosterDate?roster.rows:null;
    if(!rows)return weeklyTeam;
    const dow=tzParts(noon(day)).dow;
    return weeklyTeam.map(person=>{
      if(!Object.prototype.hasOwnProperty.call(rows,person.id))return person;
      const hours=Array.from({length:7},(_,i)=>person.hours?.[i]??null);
      hours[dow]=rows[person.id];return {...person,hours};
    })
  },[weeklyTeam,roster,isoRosterDate,day]);

  // Who is signed in, and any team member who is not on the public team list.
  useEffect(() => {
    const c = sb(); if (!c) return;
    let active = true;
    let version = 0;
    const refreshTeam = () => {
      const mine = ++version;
      c.from("site_staff").select("*").order("sort").then(({ data, error }) => {
        if (!active || mine !== version) return;
        if (error) { setTeamErr(true); return; } // a bad connection is not "you are not on the team"
        setTeamErr(false);
        const all = (data as Staff[]) ?? [];
        const self = email ? all.find(s=>s.active !== false && s.email?.toLowerCase()===email.toLowerCase()) ?? null : null;
        if (self) markTeamDevice();
        setMe(self);
        // Public page props may predate a shift/skill edit. Authenticated rows are the fresher
        // source for existing people too, not just for newly added team members.
        setTeam(t => {
          if (self?.is_admin) return all; // administrator can read the entire current team
          const byId = new Map(all.map(s=>[s.id,s]));
          return [...t.map(s=>byId.get(s.id)??s), ...all.filter(s=>!t.some(x=>x.id===s.id))];
        });
      });
    };
    refreshTeam();
    window.addEventListener("focus", refreshTeam);
    return () => { active = false; window.removeEventListener("focus", refreshTeam); };
  }, [email, teamTry]);
  useEffect(() => {
    if (!teamErr) return;
    const id = setTimeout(() => setTeamTry((n) => n + 1), 5000);
    return () => clearTimeout(id);
  }, [teamErr, teamTry]);

  const load = useCallback(async (background = false) => {
    const active = refresh.current;
    if (!active || active.dayId !== dayId ||
        (background && (active.pending || performance.now() - active.lastStarted < 1000))) return;
    const [y, m, d] = dayId.split("-").map(Number);
    const c = sb();
    if (!c) {
      if (!demoStore.current.has(dayId)) demoStore.current.set(dayId, demoDay({ y, m, d }, staff, services, settings.hours));
      const list = [...demoStore.current.get(dayId)!].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      setRows(list); setBusy(list.filter((r) => r.status === "confirmed"));
      return;
    }
    const mine = ++active.version;
    active.controller?.abort();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    active.controller = controller;
    active.pending = true;
    active.lastStarted = performance.now();
    const isCurrent = () => active === refresh.current && mine === active.version;
    try {
      const from = athens(y, m, d).toISOString(), to = athens(y, m, d + 1).toISOString();
      const [b, z] = await Promise.all([
        c.from("site_bookings").select(BOOKING_COLUMNS).gte("starts_at", from).lt("starts_at", to).order("starts_at").abortSignal(controller.signal),
        c.rpc("site_busy", { range_start: from, range_end: to }).abortSignal(controller.signal),
      ]);
      if (!isCurrent()) return;
      if (b.error || z.error) { setOffline(true); return; }
      const list = await withPrices(c, (b.data as unknown as Row[]) ?? []);
      if (!isCurrent()) return;
      setOffline(false); setRows(list); setBusy((z.data as Busy[]) ?? []);
    } catch {
      if (isCurrent()) setOffline(true);
    } finally {
      window.clearTimeout(timeout);
      if (isCurrent()) { active.controller = undefined; active.pending = false; }
    }
  }, [dayId, staff, services, settings.hours]);

  useEffect(() => { setRows(null); setBusy([]); setOpenId(null); setShowCancelled(false); load(); }, [load]);
  // Poll while the tablet is showing the board; refresh immediately on return.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const current = new Date();
      setNow(current);
      // The next day gets its own request from the load effect, not yesterday's.
      if (picked || keyOf(ymd(current)) === dayId) void load(true);
    };
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    window.addEventListener("online", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener("online", tick);
    };
  }, [dayId, load, picked]);
  // Ask the tablet not to dim or lock while the desk is open (where the browser supports it).
  useEffect(() => {
    type Lock = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } };
    let lock: Lock | null = null, gone = false;
    const ask = () => { if (document.visibilityState === "visible") nav.wakeLock?.request("screen").then((l) => { if (gone) l.release(); else lock = l; }).catch(() => {}); };
    ask(); document.addEventListener("visibilitychange", ask);
    return () => { gone = true; document.removeEventListener("visibilitychange", ask); lock?.release().catch(() => {}); };
  }, []);

  const waiting = useWaWaiting(Boolean(me?.is_admin));
  const { list: closedList } = useClosedDayBookings(front, `${dayId} ${rows?.map((r) => `${r.id}${r.status}${r.starts_at}`).join()}`);

  async function setStatus(r: Row, status: string) {
    const c = sb();
    if (!c) { const list = demoStore.current.get(dayId) ?? []; demoStore.current.set(dayId, list.map((x) => (x.id === r.id ? { ...x, status } : x))); }
    else {
      // If the booking changed meanwhile (the client cancelled it), leave it as it is and show the fresh one.
      const { data, error } = await c.from("site_bookings").update({ status }).eq("id", r.id).eq("status", r.status).select("id");
      if (error) { say(status === "confirmed" && error.message.includes("site_no_overlap") ? a("Can't undo: that time now has another booking.") : a("That didn't save. Check the internet and try again.")); return; }
      if (!data?.length) { setOpenId(null); say(a("This booking changed meanwhile. The list is now up to date.")); load(); return; }
    }
    setOpenId(null);
    if (isBlock(r)) { say(a("Block removed. That time is free again.")); load(); return; }
    say({ done: a("{0}: done", r.customer_name), no_show: a("{0}: no-show", r.customer_name), cancelled: a("{0}: cancelled", r.customer_name), confirmed: a("{0}: back on the schedule", r.customer_name) }[status] ?? a("Saved"));
    load();
  }

  // New client from the website: after one call, the mark comes off.
  async function calledOk(r: Row) {
    const flags = (r.flags ?? []).filter((f) => f !== "new_client");
    const c = sb();
    if (!c) { const list = demoStore.current.get(dayId) ?? []; demoStore.current.set(dayId, list.map((x) => (x.id === r.id ? { ...x, flags } : x))); }
    else {
      const { error } = await c.from("site_bookings").update({ flags }).eq("id", r.id);
      if (error) { say(a("That didn't save. Check the internet and try again.")); return; }
    }
    say(a("{0}: checked", r.customer_name)); load();
  }

  async function book(b: { serviceIds: string[]; staffId: string | null; start: Date; outside?: boolean; name: string; phone: string; notes: string }): Promise<string | undefined> {
    const chosen = services.filter((s) => b.serviceIds.includes(s.id));
    const dur = chosen.reduce((a, s) => a + s.duration, 0);
    const c = sb();
    let who = b.staffId;
    if (!c) {
      const list = demoStore.current.get(dayId) ?? [];
      const st = b.start.getTime(), en = st + dur * 60000;
      const free = (id: string) => !list.some((r) => r.staff_id === id && r.status === "confirmed" && new Date(r.starts_at).getTime() < en && new Date(r.ends_at).getTime() > st);
      who = who ?? staff.find((s) => free(s.id))?.id ?? null;
      if (!who || !free(who)) return a("That time was just taken. Pick another time.");
      demoStore.current.set(dayId, [...list, { id: `demo-new-${st}-${who}`, staff_id: who, starts_at: b.start.toISOString(), ends_at: new Date(en).toISOString(), customer_name: b.name, customer_phone: b.phone || "-", notes: b.notes || null, status: "confirmed", service_names: chosen.map((s) => s.name).join(" + "), price: chosen.reduce((a, s) => a + s.price, 0), flags: [] }]);
    } else {
      // The same booking function the website uses, so the double-booking and opening-hours rules are the same.
      const { data, error } = await c.rpc(b.outside ? "site_admin_book" : "site_book", { p_service_ids: b.serviceIds, p_staff_id: b.staffId, p_starts_at: b.start.toISOString(), p_name: b.name, p_phone: b.phone || "-", p_email: "", p_notes: b.notes });
      if (error) {
        const m = error.message;
        return m.includes("slot_taken") ? a("That time was just taken. Pick another time.") : m.includes("outside_hours") ? a("That is outside working hours. Pick another time.") : m.includes("past") ? a("That time has already passed. Pick a later time.") : a("The booking didn't save. Check the internet and try again.");
      }
      const row = Array.isArray(data) ? data[0] : data;
      who = row?.staff_id ?? who;
      // Booked here on purpose on a day that is closed online: nothing for anyone to sort out later.
      if (row?.id && front && isClosedDay(settings, b.start)) {
        const { data: made } = await c.from("site_bookings").select("flags").eq("id", row.id).single();
        if (made) await c.from("site_bookings").update({ flags: [...((made.flags as string[] | null) ?? []), CLOSED_OK] }).eq("id", row.id);
      }
    }
    setDraft(null);
    say(a("Booked: {0}, {1} with {2}", b.name, fmtTime(b.start), team.find((s) => s.id === who)?.name ?? a("the team")));
    load();
    return undefined;
  }

  // One-off time off (a free afternoon, a doctor's visit). Saved as a booking row marked "block", so the website sees it as busy.
  async function block(b: { staffId: string; from: Date; to: Date; reason: string }): Promise<string | undefined> {
    const taken = a("A client is already booked in that time. Move or cancel that booking first, or pick other hours.");
    const c = sb();
    if (!c) {
      const list = demoStore.current.get(dayId) ?? [];
      if (list.some((r) => r.staff_id === b.staffId && r.status === "confirmed" && new Date(r.starts_at) < b.to && new Date(r.ends_at) > b.from)) return taken;
      demoStore.current.set(dayId, [...list, { id: `demo-block-${b.from.getTime()}-${b.staffId}`, kind: "block", staff_id: b.staffId, starts_at: b.from.toISOString(), ends_at: b.to.toISOString(), customer_name: "Not available", customer_phone: "-", notes: b.reason || null, status: "confirmed", service_names: "", flags: [] }]);
    } else {
      const { error } = await c.rpc("site_block_time", { p_staff_id: b.staffId, p_from: b.from.toISOString(), p_to: b.to.toISOString(), p_reason: b.reason });
      if (error) {
        const m = error.message;
        if (error.code === "PGRST202" || m.includes("site_block_time")) return a("Blocking time isn't switched on yet: the database needs one update. Ask whoever looks after the website.");
        return m.includes("slot_taken") ? taken : m.includes("forbidden") ? a("You can only block your own time. Emily can block anyone's.") : a("That didn't save. Check the internet and try again.");
      }
    }
    setBlocking(false);
    say(a("Blocked: {0}, {1} to {2}", nameOf(b.staffId), fmtTime(b.from), fmtTime(b.to)));
    load();
    return undefined;
  }

  const dow = tzParts(noon(day)).dow;
  const shown = useMemo(() => (rows ?? []).filter((r) => r.status !== "cancelled"), [rows]);
  const cancelled = useMemo(() => (rows ?? []).filter((r) => r.status === "cancelled" && !isBlock(r)), [rows]);
  // Booked times we may not read in full (another person's client, for someone who is not an admin).
  const hidden = useMemo(() => busy.filter((b) => !(rows ?? []).some((r) => r.staff_id === b.staff_id && r.starts_at === b.starts_at)), [busy, rows]);

  // The public roster is active AND listed in the database, independent of sign-in/admin rights.
  // Keep old real appointments accessible, but do not grant new schedule hours to a hidden admin.
  const listed = useMemo(() => team.filter(s => s.active !== false && s.listed !== false && (s.listed === true || staff.some(x=>x.id===s.id))), [team, staff]);
  const bookableIds = useMemo(() => new Set(listed.map((s) => s.id)), [listed]);
  const blockable = front || demo ? listed : listed.filter((s) => s.id === me?.id);
  const cols = useMemo(() => {
    const ids = new Set([
      ...shown.filter((r) => !isBlock(r) || bookableIds.has(r.staff_id)).map((r) => r.staff_id),
      ...hidden.filter((b) => bookableIds.has(b.staff_id)).map((b) => b.staff_id),
    ]);
    const known = team.map((s) => ({ s, hours: bookableIds.has(s.id) ? intersect(settings.hours[dow], s.hours?.[dow] ?? null) : null })).filter((c) => c.hours || ids.has(c.s.id));
    const unknown = [...ids].filter((id) => !team.some((s) => s.id === id)).map((id) => ({ s: { id, name: a("Team member"), photo_url: null } as Staff, hours: null as DayHours }));
    return [...known, ...unknown];
  }, [team, settings.hours, dow, shown, hidden, bookableIds, a]);

  const [lo, hi] = useMemo(() => {
    const starts = [...cols.filter((c) => c.hours).map((c) => toMin(c.hours!.open)), ...shown.map((r) => minOf(new Date(r.starts_at)))];
    const ends = [...cols.filter((c) => c.hours).map((c) => toMin(c.hours!.close)), ...shown.map((r) => minOf(new Date(r.starts_at)) + (new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000)];
    if (!starts.length) return [600, 1200];
    return [Math.floor(Math.min(...starts) / 60) * 60, Math.min(1440, Math.ceil(Math.max(...ends) / 60) * 60)];
  }, [cols, shown]);

  const narrow = useNarrow();
  const midWidth = useNarrow(1179); // iPad portrait: one-line header with the compact date
  const [focus, setPersonState] = useState<string | null>(readPerson);
  const setFocus = (id: string | null) => { setPersonState(id); if (me?.desk) savePerson(id); };
  // The salon's login is shared: anyone on the team can be picked, also on a day they don't work.
  const people = useMemo(() => (me?.desk ? [...listed.map((s) => ({ s, hours: null as DayHours })).filter((p) => !cols.some((c) => c.s.id === p.s.id)), ...cols].sort((x, y) => team.findIndex((s) => s.id === x.s.id) - team.findIndex((s) => s.id === y.s.id)) : cols), [me?.desk, listed, cols, team]);
  const pickedCol = me?.desk && focus ? people.find((p) => p.s.id === focus) : undefined;
  // On a phone: the picked person, else yourself, else whoever has someone in the chair or next.
  const focusId = pickedCol ? pickedCol.s.id : cols.some((c) => c.s.id === focus) ? focus! : cols.find((c) => c.s.id === me?.id)?.s.id
    ?? cols.find((c) => shown.some((r) => r.staff_id === c.s.id && r.status === "confirmed" && !isBlock(r) && new Date(r.starts_at) <= now && new Date(r.ends_at) > now))?.s.id
    ?? cols.find((c) => shown.some((r) => r.staff_id === c.s.id && r.status === "confirmed" && !isBlock(r) && new Date(r.ends_at) > now))?.s.id ?? cols[0]?.s.id;
  const open = openId ? (rows ?? []).find((r) => r.id === openId) ?? null : null;
  const nameOf = (id: string) => team.find((s) => s.id === id)?.name ?? a("the team");

  if (me === undefined) return teamErr ? <Notice title={a("Couldn't load. Check the internet and try again.")} /> : <LoadingRows label={a("Loading…")} rows={5} className="mx-auto max-w-3xl p-6" />;
  if (!demo && me === null) return (
    <Notice title={a("Almost there")} text={a("{0} isn't on the team list yet. Ask Emily to add this email under Team, then sign in again.", email ?? "")}>
      <a href="/admin" className="btn-ghost !px-8 !py-4 !text-base">{a("Back to admin")}</a>
    </Notice>
  );

  const rosterUnavailable=!demo&&me&&(roster?.day!==isoRosterDate||roster.rows===null);
  return (
    <>
      {rosterUnavailable?<Notice title={roster?.day===isoRosterDate?a("Could not load working hours"):a("Loading working hours…")}>
        <button className="btn-ghost mt-3" onClick={()=>setRosterTry(n=>n+1)}>{a("Try again")}</button>
      </Notice>:<>
      {narrow ? (
        <header className="grid gap-1 border-b border-line bg-surface px-2 pb-1 pt-[max(env(safe-area-inset-top),8px)]">
          <div className="flex items-center gap-2">
            <DayNav compact day={day} isToday={isToday} today={today} onPick={(k) => setPicked(keyOf(k) === keyOf(today) ? null : k)} />
            <a href={me?.desk ? "/admin#home" : "/admin"} aria-label={me?.desk ? a("Start") : a("Close the desk and go to admin")} className="btn-ghost h-11 w-11 shrink-0 !p-0"><CloseIcon size={20} /></a>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setBlocking(true)} disabled={!blockable.length} className="btn-ghost h-11 flex-1 justify-center !px-2 !text-sm">{a("Block time")}</button>
            <button onClick={() => setDraft({})} className="btn-primary h-11 flex-[1.3] justify-center !px-2 !text-sm"><PlusIcon size={17} /> {a("New booking")}</button>
          </div>
          {cancelled.length > 0 && <button onClick={() => setShowCancelled(true)} className="justify-self-start text-sm text-muted underline underline-offset-4">{a("{0} cancelled", cancelled.length)}</button>}
        </header>
      ) : midWidth ? (
        <header className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2">
          <DayNav compact day={day} isToday={isToday} today={today} onPick={(k) => setPicked(keyOf(k) === keyOf(today) ? null : k)} />
          {cancelled.length > 0 && <button onClick={() => setShowCancelled(true)} className="h-12 shrink-0 px-2 text-sm text-muted underline underline-offset-4">{a("{0} cancelled", cancelled.length)}</button>}
          <button onClick={() => setBlocking(true)} disabled={!blockable.length} className="btn-ghost h-12 shrink-0 !px-4 !text-base">{a("Block time")}</button>
          <button onClick={() => setDraft({})} className="btn-primary h-12 shrink-0 !px-5 !text-base"><PlusIcon size={20} /> {a("New booking")}</button>
          <a href={me?.desk ? "/admin#home" : "/admin"} aria-label={me?.desk ? a("Start") : a("Close the desk and go to admin")} className="btn-ghost h-12 w-12 shrink-0 !p-0"><CloseIcon size={20} /></a>
        </header>
      ) : (
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <DayNav day={day} isToday={isToday} today={today} onPick={(k) => setPicked(keyOf(k) === keyOf(today) ? null : k)} />
        <span className="flex-1" />
        {cancelled.length > 0 && <button onClick={() => setShowCancelled(true)} className="h-14 rounded-full px-4 text-base text-muted underline underline-offset-4">{a("{0} cancelled", cancelled.length)}</button>}
        <div className="hidden px-2 text-3xl font-light tabular-nums lg:block" aria-label={a("Time now")}>{fmtTime(now)}</div>
        <button onClick={() => setBlocking(true)} disabled={!blockable.length} className="btn-ghost h-14 !px-6 !text-lg">{a("Block time")}</button>
        <button onClick={() => setDraft({})} className="btn-primary h-14 !px-7 !text-lg"><PlusIcon size={22} /> {a("New booking")}</button>
        <a href={me?.desk ? "/admin#home" : "/admin"} aria-label={me?.desk ? a("Start") : a("Close the desk and go to admin")} className="btn-ghost h-14 w-14 !p-0"><CloseIcon size={22} /></a>
      </header>
      )}

      {front && <div className="shrink-0 border-b border-line bg-surface px-2 py-1 flex flex-wrap gap-1"><button className="btn-ghost min-h-11 flex-1 !px-2 !py-1 !text-sm leading-tight md:flex-none md:!px-5" onClick={()=>setLookup(true)}>{lang==="el"?"Αναζήτηση πελάτη":"Find client"}</button><button className="btn-ghost min-h-11 flex-1 !px-2 !py-1 !text-sm leading-tight md:flex-none md:!px-5" onClick={()=>setWaitlist({})}>{lang==="el"?"Αιτήματα σε αναμονή":"Pending requests"}</button>{me?.desk&&<a className="btn-ghost min-h-11 flex-1 !px-2 !py-1 !text-sm leading-tight md:flex-none md:!px-5" href="/admin#all">{a("All bookings")}</a>}</div>}
      {demo && <Bar>{a("Demo: these are sample bookings. Nothing you tap here is saved.")}</Bar>}
      {waiting > 0 && <Bar strong><a href="/admin#whatsapp" className="underline underline-offset-4">{waiting === 1 ? a("1 client is waiting for an answer on WhatsApp. Tap to see it.") : a("{0} clients are waiting for an answer on WhatsApp. Tap to see them.", waiting)}</a></Bar>}
      {closedList.length > 0 && <Bar strong><a href="/admin#all" className="underline underline-offset-4">{closedList.length === 1 ? a("1 booking on a closed day needs attention. Tap to see it.") : a("{0} bookings on closed days need attention. Tap to see them.", closedList.length)}</a></Bar>}
      {offline && <Bar strong>{a("No connection. Showing what was loaded last; it updates by itself when the internet is back.")}</Bar>}
      {!demo && me && !front && <Bar>{a("Signed in as {0}: you see your own clients. Other people's times show as “Booked”. Sign in as an admin on this tablet to see everyone.", me.name)}</Bar>}

      {rows === null ? <LoadingRows label={a("Loading…")} rows={5} className="mx-auto max-w-3xl p-6" />
        : cols.length === 0 ? (
          <Notice title={a("Closed")} text={a("Nobody is working on {0} and there are no bookings.", fmtDay(noon(day), loc))}>
            {!isToday && <button onClick={() => setPicked(null)} className="btn-primary !px-8 !py-4 !text-base">{a("Back to today")}</button>}
          </Notice>
        ) : (
          <>
          {(narrow || me?.desk) && people.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto border-b border-line bg-bg px-2 py-0.5 [scrollbar-width:none]" role="group" aria-label={a("Team")}>
              {!narrow && <button aria-pressed={!pickedCol} onClick={() => setFocus(null)} className={`h-11 shrink-0 rounded-full border px-4 text-sm ${!pickedCol ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{a("Everyone")}</button>}
              {people.map(({ s }) => {
                const n = shown.filter((r) => r.staff_id === s.id && !isBlock(r)).length + hidden.filter((b) => b.staff_id === s.id).length;
                const on = narrow ? s.id === focusId : s.id === pickedCol?.s.id;
                return (
                  <button key={s.id} aria-pressed={on} onClick={() => setFocus(s.id)}
                    className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>
                    {s.name}<span className={`rounded-full px-1.5 text-xs tabular-nums ${on ? "bg-accent-ink/20" : "bg-soft text-muted"}`}>{n}</span>
                  </button>
                );
              })}
            </div>
          )}
          <Grid narrow={narrow} cols={pickedCol ? [pickedCol] : narrow ? cols.filter((c) => c.s.id === focusId) : cols} rows={shown} hidden={hidden} lo={lo} hi={hi} now={now} isToday={isToday} dayId={dayId} step={settings.slot_step_minutes}
            onOpen={(r) => setOpenId(r.id)} onEmpty={(staffId, min) => setDraft({ staffId: listed.some((s) => s.id === staffId) ? staffId : undefined, min })} />
          </>
        )}

      {open && isBlock(open) && <BlockDetails r={open} staffName={nameOf(open.staff_id)} onClose={() => setOpenId(null)} onRemove={() => setStatus(open, "cancelled")} />}
      {blocking && <BlockTime day={day} today={today} isToday={isToday} staff={blockable} hours={settings.hours} step={settings.slot_step_minutes}
        onPickDay={(k) => setPicked(keyOf(k) === keyOf(today) ? null : k)} onClose={() => setBlocking(false)} onBlock={block} />}
      {open && !isBlock(open) && <Details r={open} staffName={nameOf(open.staff_id)} now={now} onClose={() => setOpenId(null)} onStatus={(s) => setStatus(open, s)} onCalled={() => calledOk(open)} onEdit={front&&open.status==="confirmed"&&Date.parse(open.starts_at)>now.getTime()?()=>{setOpenId(null);setEditing(open.id);}:undefined} />}
      {showCancelled && (
        <Drawer title={a("Cancelled bookings")} onClose={() => setShowCancelled(false)}>
          <div className="grid gap-3">
            {cancelled.map((r) => (
              <div key={r.id} className="rounded-2xl border border-line p-4">
                <div className="text-lg font-medium">{fmtTime(new Date(r.starts_at))} · {r.customer_name}</div>
                <div className="text-muted">{a("{0}, with {1}", r.service_names, nameOf(r.staff_id))}</div>
                {hasPhone(r.customer_phone) && <a href={`tel:${r.customer_phone}`} className="mt-1 inline-block text-accent underline underline-offset-4">{r.customer_phone}</a>}
              </div>
            ))}
          </div>
        </Drawer>
      )}
      {front && lookup && <ClientLookup onClose={()=>setLookup(false)} onCancel={()=>load()} onJump={when=>{setLookup(false); const k=ymd(new Date(when)); setPicked(keyOf(k)===keyOf(today)?null:k);}} onSelect={client=>{setLookup(false);setPicked(null);setDraft({client});}} onEdit={id=>{setLookup(false);setEditing(id);}}/>}
      {front&&editing&&<EditBooking id={editing} onClose={()=>setEditing(null)} onSaved={date=>{setEditing(null);const [y,m,d]=date.split("-").map(Number);setPicked(keyOf({y,m,d})===keyOf(today)?null:{y,m,d});void load();say(lang==="el"?"Το ραντεβού ενημερώθηκε.":"Appointment updated.");}}/>}
      {draft && <NewBooking draft={draft} day={day} today={today} isToday={isToday} now={now} services={services} staff={listed} settings={settings} busy={busy}
        onPickDay={(k) => setPicked(keyOf(k) === keyOf(today) ? null : k)} onClose={() => setDraft(null)} onBook={book} anyHours={front} onWait={front?w=>{setDraft(null);setWaitlist({draft:w});}:undefined} /> }
      </>}
      {front&&waitlist&&<AdminWaitlist initial={waitlist.draft} day={isoRosterDate} services={services} staff={listed} onClose={()=>setWaitlist(null)} onBooked={date=>{setWaitlist(null);const [y,m,d]=date.split("-").map(Number);setPicked(keyOf({y,m,d})===keyOf(today)?null:{y,m,d});void load();say(lang==="el"?"Το ραντεβού οριστικοποιήθηκε.":"Appointment confirmed.");}}/>}
      {toast && <div role="status" className="pointer-events-none fixed inset-x-0 top-24 z-[95] flex justify-center px-4"><div className="rounded-full bg-ink px-6 py-4 text-lg text-bg shadow-xl">{toast}</div></div>}
    </>
  );
}

function Bar({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return <div className={`border-b border-line px-2 py-1 text-xs leading-snug md:px-5 md:py-2 md:text-base md:leading-normal ${strong ? "bg-accent text-accent-ink" : "bg-soft text-ink"}`}>{children}</div>;
}

// Day switcher: back, the date (tap for a calendar), forward, and a way home to today.
function DayNav({ day, today, isToday, onPick, compact }: { day: Ymd; today: Ymd; isToday: boolean; onPick: (k: Ymd) => void; compact?: boolean }) {
  const a = useA();
  const loc = useLoc();
  const input = useRef<HTMLInputElement>(null);
  const diff = Math.round((noon(day).getTime() - noon(today).getTime()) / 86400000);
  const label = diff === 0 ? a("Today") : diff === 1 ? a("Tomorrow") : diff === -1 ? a("Yesterday") : fmtDate(noon(day), { weekday: "long" }, loc);
  const iso = `${day.y}-${String(day.m).padStart(2, "0")}-${String(day.d).padStart(2, "0")}`;
  const arrow = `grid ${compact ? "h-11 w-11" : "h-14 w-14"} shrink-0 place-items-center rounded-full border border-line bg-surface active:bg-soft`;
  if (compact) return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <button className={arrow} aria-label={a("Previous day")} onClick={() => onPick(ymd(noon(day, -1)))}><ArrowLeftIcon size={20} /></button>
      <button className="relative h-11 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3 text-center active:bg-soft" aria-label={a("Pick a date")}
        onClick={() => { if (!isToday) return onPick(today); const el = input.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); } }}>
        <span className="block truncate text-base font-medium leading-tight">{label}</span>
        <span className="block truncate text-xs leading-tight text-muted">{fmtDate(noon(day), { day: "numeric", month: "long" }, loc)}{isToday ? "" : ` · ${a("Back to today")}`}</span>
        <input ref={input} type="date" tabIndex={-1} aria-hidden value={iso} className="pointer-events-none absolute bottom-0 left-4 h-0 w-0 opacity-0"
          onChange={(e) => { const [y, m, d] = e.target.value.split("-").map(Number); if (y && m && d) onPick({ y, m, d }); }} />
      </button>
      <button className={arrow} aria-label={a("Next day")} onClick={() => onPick(ymd(noon(day, 1)))}><ArrowRightIcon size={20} /></button>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={arrow} aria-label={a("Previous day")} onClick={() => onPick(ymd(noon(day, -1)))}><ArrowLeftIcon size={24} /></button>
      <button className="relative h-14 min-w-[15rem] rounded-2xl border border-line bg-surface px-5 text-left active:bg-soft" aria-label={a("Pick a date")}
        onClick={() => { const el = input.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); } }}>
        <span className="block text-xl font-medium leading-tight">{label}</span>
        <span className="block text-sm leading-tight text-muted">{a("{0} · tap for calendar", fmtDate(noon(day), { weekday: diff >= -1 && diff <= 1 ? "long" : undefined, day: "numeric", month: "long" }, loc))}</span>
        <input ref={input} type="date" tabIndex={-1} aria-hidden value={iso} className="pointer-events-none absolute bottom-0 left-4 h-0 w-0 opacity-0"
          onChange={(e) => { const [y, m, d] = e.target.value.split("-").map(Number); if (y && m && d) onPick({ y, m, d }); }} />
      </button>
      <button className={arrow} aria-label={a("Next day")} onClick={() => onPick(ymd(noon(day, 1)))}><ArrowRightIcon size={24} /></button>
      {!isToday && <button className="btn-primary h-14 !px-6 !text-lg" onClick={() => onPick(today)}>{a("Back to today")}</button>}
    </div>
  );
}

// ---------- The time grid ----------
type Block = { key: string; start: number; end: number; row?: Row; lane: number; of: number };
function layout(items: Omit<Block, "lane" | "of">[]): Block[] {
  const ends: number[] = [];
  const out = [...items].sort((a, b) => a.start - b.start || a.end - b.end).map((it) => {
    let lane = ends.findIndex((e) => e <= it.start);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = it.end;
    return { ...it, lane, of: 1 };
  });
  for (const a of out) a.of = 1 + Math.max(...out.filter((b) => b.start < a.end && b.end > a.start).map((b) => b.lane));
  return out;
}

function Grid({ cols, rows, hidden, lo, hi, now, isToday, dayId, step, onOpen, onEmpty, narrow }: {
  narrow?: boolean; cols: { s: Staff; hours: DayHours }[]; rows: Row[]; hidden: Busy[]; lo: number; hi: number; now: Date; isToday: boolean; dayId: string; step: number;
  onOpen: (r: Row) => void; onEmpty: (staffId: string, min: number) => void;
}) {
  const a = useA();
  const scroller = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const measure = () => setRoom(el.clientHeight);
    measure(); const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const HEAD = narrow ? 52 : 84, PAD = narrow ? 10 : 14, TIME = narrow ? 49 : 66, COL = narrow ? 0 : 150;
  // Fit the day where possible. A phone shows more hours without changing browser zoom.
  const scale = Math.max(narrow ? 1.4 : 1.8, room ? (room - HEAD - PAD * 2) / (hi - lo) : 0);
  const summary = narrow ? "text-xs" : "text-base";
  const nowMin = minOf(now);
  const nowIn = isToday && nowMin >= lo && nowMin <= hi;
  // Open on the current time: once per day shown, after the size is known.
  const placed = useRef("");
  useEffect(() => {
    const el = scroller.current; if (!el || !room || placed.current === dayId) return;
    placed.current = dayId;
    el.scrollTop = isToday ? Math.max(0, (nowMin - lo) * scale - room / 3) : 0;
  }, [room, dayId, isToday, nowMin, lo, scale]);

  const y = (m: number) => PAD + (m - lo) * scale;
  const hours: number[] = []; for (let m = lo; m <= hi; m += 60) hours.push(m);
  const span = (r: { starts_at: string; ends_at: string }) => { const start = minOf(new Date(r.starts_at)); return { start, end: start + (new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000 }; };

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto overscroll-contain">
      <div style={{ minWidth: TIME + cols.length * COL }}>
        {/* Who is working, and who they have now and next */}
        <div className="sticky top-0 z-30 flex border-b border-line bg-bg" style={{ height: HEAD }}>
          <div className="sticky left-0 z-10 shrink-0 bg-bg" style={{ width: TIME }} />
          {cols.map(({ s }) => {
            const mine = rows.filter((r) => r.staff_id === s.id && r.status === "confirmed" && !isBlock(r));
            const cur = isToday ? mine.find((r) => new Date(r.starts_at) <= now && new Date(r.ends_at) > now) : undefined;
            const next = isToday ? mine.find((r) => new Date(r.starts_at) > now) : undefined;
            const count = rows.filter((r) => r.staff_id === s.id && !isBlock(r)).length + hidden.filter((b) => b.staff_id === s.id).length;
            return (
              <div key={s.id} className={`flex min-w-0 flex-1 basis-0 items-center gap-3 border-l border-line ${narrow ? "px-2" : "px-3 lg:px-4"}`} style={{ minWidth: COL }}>
                {!narrow && <Avatar name={s.name} src={s.photo_url} size={44} className="shrink-0" />}
                <div className="min-w-0">
                  <div className={`truncate font-medium leading-tight ${narrow ? "text-base" : "text-xl"}`}>{s.name}</div>
                  {!isToday ? <div className={`truncate text-muted ${summary}`}>{count === 0 ? a("No clients") : a(count > 1 ? "{0} clients" : "{0} client", count)}</div>
                    : <>
                      {cur && <div className={`truncate leading-snug ${summary}`}>{a("Now:")} <b className="font-semibold">{cur.customer_name}</b> <span className="text-muted">{a("until {0}", fmtTime(new Date(cur.ends_at)))}</span></div>}
                      {next ? <div className={`truncate leading-snug ${summary}`}>{a("Next:")} <b className="font-semibold text-accent">{fmtTime(new Date(next.starts_at))}</b> {next.customer_name}</div>
                        : <div className={`truncate leading-snug text-muted ${summary}`}>{cur ? a("Nobody after that") : a("No more clients today")}</div>}
                    </>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative flex" style={{ height: (hi - lo) * scale + PAD * 2 }}>
          {/* Hour lines run under every column */}
          {hours.map((m) => <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: y(m) }} />)}
          {hours.slice(0, -1).map((m) => <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line/60" style={{ top: y(m + 30) }} />)}

          <div className="sticky left-0 z-20 shrink-0 bg-bg" style={{ width: TIME }}>
            {hours.map((m) => <div key={m} className={`absolute -translate-y-1/2 tabular-nums text-muted ${narrow ? "right-1.5 text-[13px]" : "right-2 text-lg"}`} style={{ top: y(m) }}>{clock(m)}</div>)}
          </div>

          {cols.map(({ s, hours: h }) => {
            const open = h ? [toMin(h.open), toMin(h.close)] : [lo, lo];
            const blocks = layout([
              ...rows.filter((r) => r.staff_id === s.id).map((r) => ({ key: r.id, row: r, ...span(r) })),
              ...hidden.filter((b) => b.staff_id === s.id).map((b) => ({ key: `busy-${b.starts_at}`, ...span(b) })),
            ]);
            return (
              <div key={s.id} className="relative flex-1 basis-0 border-l border-line" style={{ minWidth: COL }}>
                {/* Outside this person's hours */}
                {open[0] > lo && <div className="desk-off absolute inset-x-0" style={{ top: 0, height: y(open[0]) }} />}
                {open[1] < hi && <div className="desk-off absolute inset-x-0 bottom-0" style={{ top: y(Math.max(open[1], lo)) }} />}
                {/* Tap a free spot to book it */}
                <button aria-label={a("New booking with {0}", s.name)} className="absolute inset-0 block w-full cursor-pointer active:bg-accent/5"
                  onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); const m = lo + (e.clientY - box.top - PAD) / scale; onEmpty(s.id, Math.max(lo, Math.floor(m / step) * step)); }} />
                {blocks.map((b) => {
                  const top = y(b.start), height = Math.max(narrow ? 24 : 28, (b.end - b.start) * scale - (narrow ? 2 : 3));
                  const gutter = narrow ? 3 : 4;
                  const style = { top, height, left: `calc(${(b.lane / b.of) * 100}% + ${gutter}px)`, width: `calc(${100 / b.of}% - ${gutter * 2}px)` };
                  if (!b.row) return <div key={b.key} style={style} className={`absolute overflow-hidden rounded-xl border border-line bg-surface text-muted ${narrow ? "px-2 py-0.5 text-sm" : "px-3 py-1 text-base"}`}><span className="tabular-nums">{clock(b.start)}</span> {a("Booked")}</div>;
                  const r = b.row, st = r.status;
                  if (isBlock(r)) return (
                    <button key={b.key} style={style} onClick={() => onOpen(r)} className={`desk-off absolute overflow-hidden rounded-xl border-2 border-line text-left leading-tight text-ink active:scale-[.99] ${narrow ? "px-2 py-0.5 text-sm" : "px-3 py-1 text-[17px]"}`}>
                      <span className="font-semibold tabular-nums">{clock(b.start)}</span> {a("Not available")}{r.notes ? <span className="text-muted"> · {r.notes}</span> : null}
                    </button>
                  );
                  const live = st === "confirmed" && isToday && b.start <= nowMin && b.end > nowMin;
                  const late = st === "confirmed" && new Date(r.ends_at) < now; // finished but nobody marked it
                  const two = height >= (narrow ? 38 : 50);
                  return (
                    <button key={b.key} style={style} onClick={() => onOpen(r)}
                      className={`absolute overflow-hidden rounded-xl text-left transition active:scale-[.99] ${narrow ? "px-2 py-0.5" : two ? "px-3 py-1.5" : "px-3 py-0.5"} ${st === "confirmed" ? `${narrow ? "border-l-4" : "border-l-[6px]"} border-accent bg-soft text-ink shadow-sm ${live ? "ring-2 ring-accent" : ""}` : st === "no_show" ? "border-2 border-dashed border-line bg-bg text-muted" : "border border-line bg-surface text-muted"}`}>
                      <div className={`flex items-center leading-tight ${narrow ? "gap-1.5 text-sm" : "gap-2 text-[17px]"}`}>
                        <span className="font-semibold tabular-nums">{clock(b.start)}</span>
                        <span className={`min-w-0 flex-1 truncate font-medium ${st === "no_show" ? "line-through" : ""}`}>{r.customer_name}</span>
                        {!!r.notes?.trim() && <span className="inline-flex shrink-0 text-muted" role="img" aria-label={a("Note from the client")} title={a("Note from the client")}><BookingNoteIcon /></span>}
                        {st === "done" && <CheckIcon size={narrow ? 15 : 18} className="shrink-0" />}
                        {st === "no_show" && <span className={`shrink-0 ${narrow ? "text-xs" : "text-sm"}`}>{a("No-show")}</span>}
                        {late && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">{a("Done?")}</span>}
                        {st === "confirmed" && !!checkFlags(r.flags).length && <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-accent text-xs font-bold text-accent" aria-label={a("Needs a check")}>!</span>}
                      </div>
                      {two && <div className={`mt-0.5 truncate leading-tight opacity-80 ${narrow ? "text-xs" : "text-[15px]"}`}>{r.service_names}{r.member_id ? " · Club" : ""}</div>}
                      {height >= (narrow ? 53 : 64) && !!r.notes?.trim() && <div className="truncate text-xs leading-tight text-muted">{r.notes}</div>}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {nowIn && (
            <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: y(nowMin), transform: "translateY(-50%)" }}>
              <span className="sticky left-0 shrink-0 text-right" style={{ width: TIME }}><span className={`mr-1 rounded-full bg-accent font-semibold tabular-nums text-accent-ink ${narrow ? "px-1.5 py-0.5 text-xs" : "px-2 py-1 text-base"}`}>{clock(nowMin)}</span></span>
              <span className="h-[3px] flex-1 bg-accent" />
            </div>
          )}
        </div>
      </div>
      <style>{`.desk-off{background-image:repeating-linear-gradient(135deg,rgb(var(--line)/.55) 0 2px,transparent 2px 10px);background-color:rgb(var(--soft)/.35)}`}</style>
    </div>
  );
}

// ---------- Side panel ----------
function Drawer({ title, onClose, children, footer }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const a = useA();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal>
      <button aria-label={a("Close")} className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-[480px] flex-col border-l border-line bg-surface shadow-2xl">
        <div className="flex items-start gap-3 border-b border-line p-3 md:p-5">
          <div className="min-w-0 flex-1 text-xl font-medium leading-tight md:text-2xl">{title}</div>
          <button onClick={onClose} aria-label={a("Close")} className="btn-ghost h-11 w-11 shrink-0 !p-0 md:h-14 md:w-14"><CloseIcon size={22} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-5">{children}</div>
        {footer && <div className="grid gap-2 border-t border-line p-3 pb-[max(env(safe-area-inset-bottom),12px)] md:gap-3 md:p-5">{footer}</div>}
      </div>
    </div>
  );
}

function Details({ r, staffName, now, onClose, onStatus, onCalled, onEdit }: { r: Row; staffName: string; now: Date; onClose: () => void; onStatus: (s: string) => Promise<void>; onCalled: () => Promise<void>; onEdit?:()=>void }) {
  const a = useA();const editLang=useLang();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async (s: string) => { setBusy(true); await onStatus(s); setBusy(false); };
  const started = new Date(r.starts_at) <= now;
  const big = "h-12 w-full rounded-2xl px-2 text-base font-medium transition active:scale-[.99] disabled:opacity-40 md:h-16 md:px-0 md:text-xl";
  const label: Record<string, string> = { done: a("Finished"), no_show: a("No-show"), cancelled: a("Cancelled") };
  return (
    <Drawer onClose={onClose}
      title={<>{r.customer_name}<div className="mt-1 text-lg font-normal text-muted">{a("{0} to {1}, with {2}", fmtTime(new Date(r.starts_at)), fmtTime(new Date(r.ends_at)), staffName)}</div></>}
      footer={r.status === "confirmed" ? (
        confirm ? <>
          <p className="text-lg">{a("Cancel this booking? The time becomes free again, and the client gets an email if they left one.")}</p>
          <button disabled={busy} onClick={() => go("cancelled")} className={`${big} bg-accent text-accent-ink`}>{a("Yes, cancel it")}</button>
          <button disabled={busy} onClick={() => setConfirm(false)} className={`${big} border border-line`}>{a("No, keep it")}</button>
        </> : <>
          {started ? <>
            <button disabled={busy} onClick={() => go("done")} className={`${big} flex items-center justify-center gap-2 bg-accent text-accent-ink`}><CheckIcon size={24} /> {a("Finished")}{r.member_id ? ` ${a("(adds a Club stamp)")}` : ""}</button>
            <button disabled={busy} onClick={() => go("no_show")} className={`${big} border border-line`}>{a("Didn't come (no-show)")}</button>
          </> : <p className="text-base text-muted">{a("Done and No-show appear here once the appointment has started.")}</p>}
          {onEdit&&<button disabled={busy} onClick={onEdit} className={`${big} border border-line`}>{editLang==="el"?"Επεξεργασία ραντεβού":"Edit appointment"}</button>}
          <button disabled={busy} onClick={() => setConfirm(true)} className={`${big} border border-line text-muted`}>{a("Cancel booking")}</button>
        </>
      ) : r.status !== "cancelled" ? (
        <>
          <p className="text-lg">{a("Marked as")} <b>{label[r.status] ?? r.status}</b>.</p>
          <button disabled={busy} onClick={() => go("confirmed")} className={`${big} border border-line`}>{a("Undo, it was a mistake")}</button>
        </>
      ) : <p className="text-lg">{a("This booking was cancelled.")}</p>}>
      <div className="grid gap-5 text-lg">
        {hasPhone(r.customer_phone)
          ? <a href={`tel:${r.customer_phone}`} className="flex h-12 items-center justify-center gap-3 rounded-2xl border border-line text-base font-medium active:bg-soft md:h-16 md:text-xl"><PhoneIcon size={22} /> {a("Call {0}", r.customer_phone)}</a>
          : <div className="text-muted">{a("No phone number")}</div>}
        <Field label={a("Services")}>{r.service_names}</Field>
        {r.price != null && <Field label={a("Price")}>{Number(r.discount) ? <>{eur(pays(r))} <span className="text-muted">{a("(deal: {0} off {1})", eur(Number(r.discount)), eur(Number(r.price)))}</span></> : <>{a("from {0}", eur(Number(r.price)))}</>}</Field>}
        {!!r.notes?.trim() && <Field label={a("Note from the client")}><p className="rounded-lg border border-line bg-soft/55 p-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{r.notes}</p></Field>}
        {r.status==="confirmed"&&<BookingFollowupDetail key={r.id} id={r.id} clientNote={r.notes}/>}
        {r.member_id && <Field label={a("Club")}><span className="chip !px-4 !py-1.5 !text-base !text-ink">{a("Club member")}</span></Field>}
        {!!checkFlags(r.flags).length && r.status === "confirmed" && (
          <div className="rounded-2xl border-2 border-accent p-4">
            <div className="font-semibold text-accent">{a("Please check with the client")}</div>
            <ul className="mt-1 list-disc pl-5">{checkFlags(r.flags).map((f) => <li key={f}>{FLAG[f] ? a(FLAG[f]) : f}</li>)}</ul>
            {r.flags?.includes("new_client") && <button onClick={onCalled} className="mt-3 h-14 w-full rounded-2xl border border-accent text-lg font-medium text-accent active:scale-[.99]">{a("Called, it's OK")}</button>}
          </div>
        )}
      </div>
    </Drawer>
  );
}

function BlockDetails({ r, staffName, onClose, onRemove }: { r: Row; staffName: string; onClose: () => void; onRemove: () => Promise<void> }) {
  const a = useA();
  const [busy, setBusy] = useState(false);
  return (
    <Drawer onClose={onClose}
      title={<>{a("Not available")}<div className="mt-1 text-lg font-normal text-muted">{a("{0}, {1} to {2}", staffName, fmtTime(new Date(r.starts_at)), fmtTime(new Date(r.ends_at)))}</div></>}
      footer={<button disabled={busy} onClick={async () => { setBusy(true); await onRemove(); setBusy(false); }} className="h-16 w-full rounded-2xl border border-line text-xl font-medium active:scale-[.99] disabled:opacity-40">{a("Remove this block")}</button>}>
      <div className="grid gap-5 text-lg">
        {r.notes && <Field label={a("Reason")}>{r.notes}</Field>}
        <p className="text-muted">{a("Clients can't book this time online. Remove the block to open it again.")}</p>
      </div>
    </Drawer>
  );
}

// One-off time off, on top of the weekly hours each person sets in their profile.
function BlockTime({ day, today, isToday, staff, hours, step, onPickDay, onClose, onBlock }: {
  day: Ymd; today: Ymd; isToday: boolean; staff: Staff[]; hours: DayHours[]; step: number;
  onPickDay: (k: Ymd) => void; onClose: () => void; onBlock: (b: { staffId: string; from: Date; to: Date; reason: string }) => Promise<string | undefined>;
}) {
  const tr = useA();
  const dow = tzParts(noon(day)).dow;
  const [staffId, setStaffId] = useState(staff.length === 1 ? staff[0].id : "");
  const person = staff.find((s) => s.id === staffId);
  const work = (person && intersect(hours[dow], person.hours?.[dow] ?? null)) || hours[dow] || { open: "09:00", close: "21:00" };
  const first = toMin(work.open), last = toMin(work.close), gap = Math.max(15, step || 30);
  const times: number[] = []; for (let m = first; m <= last; m += gap) times.push(m);
  if (times[times.length - 1] !== last) times.push(last);
  const [from, setFrom] = useState<number | null>(null); const [to, setTo] = useState<number | null>(null);
  const [reason, setReason] = useState(""); const [sending, setSending] = useState(false); const [err, setErr] = useState("");
  const a = from != null && times.includes(from) ? from : null, b = to != null && a != null && to > a && times.includes(to) ? to : null;
  const whole = a === first && b === last;
  const pill = (on: boolean) => `min-h-[56px] rounded-2xl border px-5 text-lg transition active:scale-[.99] ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`;
  const h2 = "mb-3 mt-6 text-sm font-semibold uppercase tracking-wider text-muted";
  const sel = "input !py-4 !text-xl tabular-nums";
  async function submit() {
    if (!person || a == null || b == null) return;
    setSending(true); setErr("");
    const at = (m: number) => athens(day.y, day.m, day.d, Math.floor(m / 60), m % 60);
    const e = await onBlock({ staffId: person.id, from: at(a), to: at(b), reason: reason.trim() });
    setSending(false); if (e) setErr(e);
  }
  return (
    <Drawer title={<>{tr("Block time")}<div className="mt-1 text-lg font-normal text-muted">{tr("For time off. Clients can't book it online.")}</div></>} onClose={onClose}
      footer={<>
        {err && <p className="text-lg font-medium text-accent">{err}</p>}
        <button disabled={!person || a == null || b == null || sending} onClick={submit} className="btn-primary h-16 w-full !text-xl">{sending ? tr("Saving…") : person && a != null && b != null ? tr("Block {0} to {1} for {2}", clock(a), clock(b), person.name) : tr("Block this time")}</button>
      </>}>
      <div className={`${h2} !mt-0`}>{tr("Who?")}</div>
      <div className="flex flex-wrap gap-2">{staff.map((s) => <button key={s.id} aria-pressed={staffId === s.id} onClick={() => setStaffId(s.id)} className={pill(staffId === s.id)}>{s.name}</button>)}</div>
      <div className={h2}>{tr("Which day?")}</div>
      <div className="flex"><DayNav compact day={day} today={today} isToday={isToday} onPick={onPickDay} /></div>
      <div className={h2}>{tr("From when to when?")}</div>
      <button aria-pressed={whole} onClick={() => { setFrom(first); setTo(last); }} className={`${pill(whole)} mb-3 w-full`}>{tr("The whole day ({0} to {1})", clock(first), clock(last))}</button>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-base text-muted">{tr("From")}
          <select className={sel} value={a ?? ""} onChange={(e) => setFrom(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{tr("Pick")}</option>{times.slice(0, -1).map((m) => <option key={m} value={m}>{clock(m)}</option>)}
          </select>
        </label>
        <label className="text-base text-muted">{tr("To")}
          <select className={sel} value={b ?? ""} disabled={a == null} onChange={(e) => setTo(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{tr("Pick")}</option>{times.filter((m) => a != null && m > a).map((m) => <option key={m} value={m}>{clock(m)}</option>)}
          </select>
        </label>
      </div>
      <div className={h2}>{tr("Reason (optional)")}</div>
      <input className="input !py-4 !text-lg" placeholder={tr("For example: doctor")} autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} />
    </Drawer>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><div className="text-sm font-semibold uppercase tracking-wider text-muted">{label}</div><div className="mt-1">{children}</div></div>;
}

// ---------- New booking: everything on one screen, top to bottom ----------
function NewBooking({ draft, day, today, isToday, now, services, staff, settings, busy, onPickDay, onClose, onBook, onWait, anyHours }: {
  draft: Draft; day: Ymd; today: Ymd; isToday: boolean; now: Date; services: Service[]; staff: Staff[]; settings: SalonSettings; busy: Busy[];
  onPickDay: (k: Ymd) => void; onClose: () => void;
  onBook: (b: { serviceIds: string[]; staffId: string | null; start: Date; outside?: boolean; name: string; phone: string; notes: string }) => Promise<string | undefined>;
  onWait?: (draft:WaitlistDraft)=>void;
  /** Admins may book a chosen technician outside that person's own hours, within the salon's. */
  anyHours?: boolean;
}) {
  const a = useA();
  const wide = !useNarrow(1023);
  const loc = useLoc();
  const [picked, setPicked] = useState<string[]>([]);
  const [staffId, setStaffId] = useState<string>(draft.staffId ?? "any");
  const [min, setMin] = useState<number | null>(draft.min ?? null);
  const [name, setName] = useState(draft.client?.name ?? ""); const [phone, setPhone] = useState(draft.client?.phone ?? ""); const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const chosen = services.filter((s) => picked.includes(s.id));
  const duration = chosen.reduce((a, s) => a + s.duration, 0);
  const able = staff.filter((s) => canDo(s, picked));
  const who = staffId !== "any" && able.some((s) => s.id === staffId) ? staffId : "any";
  // The website asks for 30 minutes' notice; at the desk a client can sit down straight away.
  const slots = useMemo(() => slotsForDay({ day: noon(day), duration, step: settings.slot_step_minutes, salonHours: settings.hours, staff: who === "any" ? able : able.filter((s) => s.id === who), busy, now: new Date(now.getTime() - 30 * 60000) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyOf(day), duration, who, picked.join(), busy, settings, staff, Math.floor(now.getTime() / 60000)]);
  const extra = useMemo(() => {
    if (!anyHours || who === "any") return [];
    const usual = new Set(slots.map((s) => minOf(s.start)));
    return slotsForDay({ day: noon(day), duration, step: settings.slot_step_minutes, salonHours: settings.hours, staff: able.filter((s) => s.id === who).map((s) => ({ ...s, hours: settings.hours })), busy, now: new Date(now.getTime() - 30 * 60000) })
      .filter((s) => !usual.has(minOf(s.start)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, anyHours]);
  const slot = [...slots, ...extra].find((s) => minOf(s.start) === min) ?? null;
  const outside = !!slot && extra.includes(slot);
  const whoName = able.find((s) => s.id === who)?.name ?? "";
  const cats = Array.from(new Set(services.map((s) => s.category)));
  const past = noon(day).getTime() < noon(today).getTime();

  const timeGrid = (list: typeof slots) => (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
      {list.map((s) => { const m = minOf(s.start), on = m === min; return <button key={m} aria-pressed={on} onClick={() => setMin(m)} className={`h-14 rounded-2xl border text-lg tabular-nums transition active:scale-[.98] ${on ? "border-accent bg-accent font-semibold text-accent-ink" : "border-line bg-surface"}`}>{clock(m)}</button>; })}
    </div>
  );
  async function submit() {
    if (!slot || !name.trim()) return;
    setSending(true); setErr("");
    const e = await onBook({ serviceIds: picked, staffId: who === "any" ? null : who, start: slot.start, outside, name: name.trim(), phone: phone.trim(), notes: notes.trim() });
    setSending(false); if (e) setErr(e);
  }
  const waitLang=useLang();
  const missing = !picked.length ? a("Pick a service") : !slot ? a("Pick a time") : !name.trim() ? a("Type the client's name") : "";
  const pill = (on: boolean) => `min-h-[56px] rounded-2xl border px-4 text-left text-lg transition active:scale-[.99] ${on ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`;
  const h2 = "mb-3 flex items-baseline gap-3 text-sm font-semibold uppercase tracking-wider text-muted";
  const num = "grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm text-accent-ink";

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-bg" role="dialog" aria-modal aria-label={a("New booking")}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <h2 className="min-w-0 flex-1 pr-2 text-2xl font-medium lg:flex-none">{a("New booking")}</h2>
        <div className="order-last flex w-full lg:order-none lg:w-auto">{wide ? <DayNav day={day} today={today} isToday={isToday} onPick={onPickDay} /> : <DayNav compact day={day} today={today} isToday={isToday} onPick={onPickDay} />}</div>
        <span className="hidden flex-1 lg:block" />
        <button onClick={onClose} className="btn-ghost h-12 !px-4 !text-lg sm:h-14 sm:!px-6"><CloseIcon size={20} /> {a("Close")}</button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
        <div className="border-line p-4 sm:p-5 md:min-h-0 md:overflow-y-auto md:border-r">
          <div className={h2}><span className={num}>1</span> {a("What would they like?")}</div>
          {cats.map((cat) => (
            <div key={cat} className="mb-4">
              <div className="mb-2 text-base text-muted">{cat}</div>
              <div className="grid grid-cols-2 gap-2">
                {services.filter((s) => s.category === cat).map((s) => {
                  const on = picked.includes(s.id);
                  return (
                    <button key={s.id} aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className={`${pill(on)} py-2`}>
                      <span className="block text-[17px] font-medium leading-snug">{s.name}</span>
                      <span className={`block text-sm ${on ? "opacity-80" : "text-muted"}`}>{s.duration > 0 ? `${a("{0} min", s.duration)} · ` : ""}{eur(s.price)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-line p-4 sm:p-5 md:min-h-0 md:overflow-y-auto md:border-t-0">
          <div className={h2}><span className={num}>2</span> {a("With whom?")}</div>
          <div className="mb-6 flex flex-wrap gap-2">
            <button aria-pressed={who === "any"} onClick={() => setStaffId("any")} className={pill(who === "any")}>{a("Anyone free")}</button>
            {able.map((s) => <button key={s.id} aria-pressed={who === s.id} onClick={() => setStaffId(s.id)} className={pill(who === s.id)}>{s.name}</button>)}
          </div>

          <div className={h2}><span className={num}>3</span> {a("What time?")} <span className="normal-case tracking-normal">{fmtDay(noon(day), loc)}{duration ? a(", takes {0} min", duration) : ""}</span></div>
          <div className="mb-6">
            {!picked.length ? <p className="text-lg text-muted">{min != null ? a("Pick a service first, then {0} is chosen for you if it fits.", clock(min)) : a("Pick a service first.")}</p>
              : !duration ? <p className="text-lg text-muted">{a("Add a manicure or pedicure too.")}</p>
              : past ? <p className="text-lg text-muted">{a("This day has passed. Pick today or a later day at the top.")}</p>
              : !slots.length && !extra.length ? <p className="text-lg text-muted">{who !== "any" ? a("No free time left on this day with this person. Try “Anyone free” or another day.") : a("No free time left on this day. Try another day.")}</p>
              : <>
                {min != null && !slot && <p className="mb-2 text-base text-accent">{a("{0} isn't free for this. Pick one of these:", clock(min))}</p>}
                {slots.length > 0 && timeGrid(slots)}
                {extra.length > 0 && <>
                  <p className={`mb-2 text-base text-muted ${slots.length ? "mt-4" : ""}`}>{a("Outside {0}'s hours. Only you can book these, clients don't see them online.", whoName)}</p>
                  {timeGrid(extra)}
                </>}
              </>}
          </div>

          <div className={h2}><span className={num}>4</span> {a("Who is it for?")}</div>
          <div className="grid gap-3">
            <input aria-label={a("Client's name")} className="input !py-4 !text-xl" placeholder={a("Client's name")} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            <input aria-label={a("Phone (if you have it)")} className="input !py-4 !text-xl" placeholder={a("Phone (if you have it)")} type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <input aria-label={a("Note (optional)")} className="input !py-4 !text-lg" placeholder={a("Note (optional)")} autoComplete="off" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-5 sm:py-4">
        <div className="min-w-0 flex-1 basis-full text-base sm:basis-0 sm:text-lg">
          {err ? <span className="font-medium text-accent">{err}</span>
            : missing ? <span className="text-muted">{a("{0} to finish.", missing)}</span>
            : <span><b className="font-semibold">{name.trim()}</b>{a(", {0} to {1}", clock(min!), clock(min! + duration))}{who !== "any" ? a(" with {0}", able.find((s) => s.id === who)?.name ?? "") : ""}{a(", from {0}", eur(chosen.reduce((t, s) => t + s.price, 0)))}</span>}
        </div>
        <>{onWait&&<button disabled={sending||past} className="btn-ghost min-h-14 w-full sm:w-auto" onClick={()=>onWait({day:`${day.y}-${String(day.m).padStart(2,"0")}-${String(day.d).padStart(2,"0")}`,time:min==null?"":clock(min),serviceIds:picked,staffId:who==="any"?null:who,name,phone,notes})}>{waitLang==="el"?"Αποθήκευση ως εκκρεμότητα":"Save as pending"}</button>}</>
        <button disabled={!!missing || sending} onClick={submit} className="btn-primary h-14 w-full !px-12 !text-xl sm:h-16 sm:w-auto">{sending ? a("Saving…") : a("Book it")}</button>
      </div>
    </div>
  );
}
