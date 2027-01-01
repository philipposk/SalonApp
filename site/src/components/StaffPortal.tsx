"use client";
/* eslint-disable @next/next/no-img-element */
import { LoadingRows } from "./Skeleton";
import EditBooking from "./EditBooking";
import { TrafficAdmin } from "./TrafficAdmin";
import { ReportsAdmin } from "./ReportsAdmin";
import { markTeamDevice } from "@/lib/track";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { hasBackend, sb } from "@/lib/supabase";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import { dayKey, fmtDate, fmtDay, fmtTime, validHours } from "@/lib/slots";
import dynamic from "next/dynamic";
import { nailArts, nailCharms, nailLengths, nailShapes } from "@/lib/tryon";
import { isSimple, tryOnCfg, type Product, type SalonSettings, type Service, type Staff, type TryOnCfg, type WeekHours } from "@/lib/types";
import { eur } from "@/lib/money";
import { dicts, legacyGreekAbout, locale } from "@/lib/i18n";
import { nameOf, tryonDicts } from "@/lib/tryonText";
import { useA } from "@/lib/i18n-admin";
import { useLang } from "./Lang";
import { ProductImage } from "./ProductImage";
import { Avatar } from "./Avatar";
import { BookingNote } from "./BookingNote";
import { BookingFollowup, FollowupFilters, FollowupLoad, useBookingFollowups } from "./BookingFollowups";
import { matchesFollowup, type FollowupFilter } from "@/lib/bookingFollowups";
import { BookingSearchForm } from "./BookingSearchForm";
import { BOOKING_COLUMNS, withPrices } from "@/lib/bookings";
import { searchBookings, type BookingSearch } from "@/lib/bookingSearch";
import { StaffGalleryFields, StaffPortraitFields, useStaffMedia } from "./StaffMediaEditor";
import { StaffSocialFields, useStaffSocialEditor } from "./StaffSocialEditor";
import { HairCatalogAdmin } from "./HairCatalogAdmin";
import { HairGridAdmin } from "./HairGridAdmin";
import { GalleryLayoutAdmin } from "./GalleryLayoutAdmin";
import { HomeGalleryAdmin, type HomeGalleryBases } from "./HomeGalleryAdmin";
import { GalleryMediaAdmin } from "./GalleryMediaAdmin";
import type { GalleryLayout } from "@/lib/types";
import { ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, CalendarIcon, CloseIcon, PeopleIcon } from "./Icons";
import { AccessAdmin } from "./AccessAdmin";
import { AdminTabs, NEEDS_MONEY, tabFromHash, useNewOrders } from "./AdminTabs";
import { ClubSettingsAdmin, DealsAdmin, MembersAdmin } from "./ClubAdmin";
import { WhatsAppAdmin } from "./WhatsAppAdmin";
import { useWaWaiting } from "./WhatsAppChats";
import { PushSettings } from "./PushSettings";
import { WidgetSettings } from "./WidgetSettings";
import { BookingAdmin } from "./BookingAdmin";
import { ClosedDayAlert } from "./ClosedDayAlert";
import { checkFlags } from "@/lib/closedDays";
import { readPerson, savePerson } from "@/lib/deskPerson";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const Loading = () => { const a = useA(); return <LoadingRows label={a("Loading…")} />; };
const ORDER = [1, 2, 3, 4, 5, 6, 0];

type BookingRow = { flags?: string[]; member_id?: string | null; discount?: number | null; price?: number | null; id: string; starts_at: string; ends_at: string; customer_name: string; customer_phone: string; notes: string | null; status: string; service_names: string; staff_id: string };

// The theme editor is only fetched when an admin opens its tab.
const ThemesAdmin = dynamic(() => import("./ThemeStudio").then((m) => m.ThemesAdmin), { ssr: false, loading: () => <Loading /> });

type GalleryProps = { homeGalleries: HomeGalleryBases; legacyNailLayout?: GalleryLayout };
export function StaffPortal({ services, demoStaff, homeGalleries, legacyNailLayout }: { services: Service[]; demoStaff: Staff[] } & GalleryProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!hasBackend);

  useEffect(() => {
    const c = sb(); if (!c) return;
    c.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = c.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <Shell><Loading /></Shell>;
  if (!hasBackend) return <DemoPortal services={services} staff={demoStaff} />;
  if (!session) return <SignIn />;
  return <Portal session={session} services={services} homeGalleries={homeGalleries} legacyNailLayout={legacyNailLayout} />;
}

function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`container-x py-10 ${wide ? "" : "max-w-xl"}`}>{children}</div>;
}

async function sendCode(email: string): Promise<boolean> {
  // Only people on the team list get an email. Everyone sees the same reply, so the form doesn't reveal who's on it.
  const c = sb()!;
  const own = await c.functions.invoke("salon-admin-code", { body: { email: email.trim() } });
  if (!own.error) return true;
  // The salon's own email didn't work: use the general login email.
  const { data: ok, error } = await c.rpc("site_can_sign_in", { p_email: email.trim() });
  if (error) return false;
  return !ok || !(await c.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/admin` } })).error;
}

// A phone may reload the page while the person reads the code in their mail, so where they were is kept for a while.
const WAITING = "emily-admin-code";
function waitingFor() {
  try { const w = JSON.parse(localStorage.getItem(WAITING) ?? "null"); return w && Date.now() - w.at < 15 * 60_000 ? String(w.email) : ""; } catch { return ""; }
}
function setWaiting(email: string) {
  try { if (email) localStorage.setItem(WAITING, JSON.stringify({ email, at: Date.now() })); else localStorage.removeItem(WAITING); } catch { /* private window */ }
}

function SignIn() {
  const a = useA();
  const [email, setEmail] = useState(waitingFor); const [code, setCode] = useState(""); const [pw, setPw] = useState("");
  // /staff is the address the salon's devices use: their shared login has a password.
  const [mode, setMode] = useState<"code" | "password">(() => (new URLSearchParams(window.location.search).get("login") === "salon" ? "password" : "code"));
  const [sent, setSent] = useState(() => Boolean(email)); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const ok = await sendCode(email);
    setBusy(false); if (!ok) setErr(a("Couldn't send the email. Check the internet and try again in a minute.")); else { setCode(""); setWaiting(email.trim()); setSent(true); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb()!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false); if (error) setErr(a("That code didn't work. Check it or send a new one.")); else setWaiting("");
  }
  async function withPassword(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb()!.auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false); if (error) setErr(a("Wrong email or password."));
  }
  return (
    <Shell>
      <p className="eyebrow">{a("Team only")}</p>
      <h1 className="mt-3 font-display text-4xl">{a("Sign in")}</h1>
      <p className="mt-2 text-muted">{mode === "password" ? a("For the salon team.") : a("For the salon team. Write your own email and we'll send you a code.")}</p>
      {mode === "password" ? (
        <form onSubmit={withPassword} className="mt-8 grid gap-3">
          <input className="input" type="email" required autoComplete="username" placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" required autoComplete="current-password" placeholder={a("Password")} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button disabled={busy} className="btn-primary !py-4">{busy ? a("Signing in…") : a("Sign in")}</button>
          <button type="button" onClick={() => setMode("code")} className="text-sm text-muted">{a("Use an email code instead")}</button>
        </form>
      ) : !sent ? (
        <form onSubmit={send} className="mt-8 grid gap-3">
          <input className="input" type="email" required autoComplete="email" aria-label="Email" placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button disabled={busy} className="btn-primary !py-4">{busy ? a("Sending…") : a("Email me a sign-in code")}</button>
          <button type="button" onClick={() => setMode("password")} className="text-sm text-muted">{a("Sign in with a password")}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8 grid gap-3">
          <p className="text-sm">{a("If {0} is on the team, a code is on its way by email. Type it here:", email)}</p>
          <input className="input text-center font-display text-2xl tracking-[.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
          <button disabled={busy || code.length < 6} className="btn-primary !py-4">{a("Sign in")}</button>
          <button type="button" onClick={() => { setWaiting(""); setErr(""); setSent(false); }} className="text-sm text-muted">{a("Use a different email")}</button>
        </form>
      )}
      {err && <p className="mt-4 text-sm text-accent">{err}</p>}
    </Shell>
  );
}

function Portal({ session, services, homeGalleries, legacyNailLayout }: { session: Session; services: Service[] } & GalleryProps) {
  const a = useA();
  const lang = useLang();
  const c = sb()!;
  const [me, setMe] = useState<Staff | null | undefined>(undefined);
  const [tab, setTab] = useState(tabFromHash); const [failed, setFailed] = useState(false);
  const waiting = useWaWaiting(Boolean(me?.is_admin), tab);
  const money = me?.sees_money !== false;
  const newOrders = useNewOrders(Boolean(me?.is_admin && money), tab);
  // The address follows the open tab, so a refresh or a saved link (/admin#traffic) opens the same one.
  const pick = useCallback((k: string) => { setTab(k); history.replaceState(history.state, "", `#${k}`); }, []);
  useEffect(() => {
    const f = () => { const k = tabFromHash(); if (k) setTab(k); };
    window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f);
  }, []);
  const openPush = useCallback((url: string) => pick(url.endsWith("#whatsapp") ? "whatsapp" : "all"), [pick]);
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await c.from("site_staff").select("*").eq("active", true).ilike("email", (session.user.email ?? "").replace(/[\\%_]/g, "\\$&")).maybeSingle();
    if (error) { setFailed(true); return; } // a bad connection is not "you are not on the team"
    if (data) { markTeamDevice(); setTab((t) => (data.is_admin && data.sees_money === false && NEEDS_MONEY.includes(t) ? "all" : data.is_admin ? t || "all" : "profile")); }
    setMe((data as Staff) ?? null);
  }, [c, session.user.email]);
  useEffect(() => { load(); }, [load]);

  if (failed && !me) return <Shell><p className="text-muted">{a("Couldn't load. Check the internet and try again.")}</p><button onClick={load} className="btn-ghost mt-4">{a("Try again")}</button></Shell>;
  if (me === undefined) return <Shell><Loading /></Shell>;
  if (me === null) return (
    <Shell>
      <h1 className="font-display text-3xl">{a("Almost there")}</h1>
      <p className="mt-3 text-muted">{a("{0} isn't on the team list yet. Ask Emily to add this email under Team, then sign in again.", session.user.email ?? "")}</p>
      <button onClick={() => c.auth.signOut({ scope: "local" })} className="btn-ghost mt-6">{a("Sign out")}</button>
    </Shell>
  );

  if (me.desk) return <SalonLogin session={session} services={services} />;

  // An admin account has no page, bookings or work of its own:
  // each technician's page and hours are edited under Team. Personal logins keep their own tabs.
  return (
    <Shell wide>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {!me.is_admin && <Avatar name={me.name} src={me.photo_url} size={56} />}
          {me.is_admin ? <div>{me.name !== "Admin" && <div className="text-sm text-muted">{a("Hi,")} {me.name}</div>}<div className="font-display text-3xl">{a("Salon admin")}</div></div> : <div><div className="text-sm text-muted">{a("Hi,")}</div><div className="font-display text-3xl">{me.name}</div></div>}
        </div>
        {/* Sign out is the last item of the site menu (AdminSignOut in Header). */}
        <a href="/staff/today" className="btn-primary">{a("Open today's schedule")}</a>
        {me.is_admin && <PushSettings onOpen={openPush} />}
        {me.is_admin && <WidgetSettings money={money} />}
      </div>
      {waiting > 0 && tab !== "whatsapp" && <button type="button" onClick={() => pick("whatsapp")} className="mt-6 min-h-12 w-full rounded-2xl border-2 border-accent bg-surface px-4 py-3 text-left font-medium text-accent">{waiting === 1 ? a("1 client is waiting for an answer on WhatsApp. Tap to see it.") : a("{0} clients are waiting for an answer on WhatsApp. Tap to see them.", waiting)}</button>}
      <AdminTabs admin={Boolean(me.is_admin)} money={money} tab={tab} onPick={pick} counts={{ whatsapp: waiting, orders: newOrders }} />
      <div className="mt-8">
        {!me.is_admin && tab === "profile" && <ProfileEditor staff={me} services={services} uid={session.user.id} onSave={async (patch) => {
          const { error } = await c.from("site_staff").update(patch).eq("id", me.id).select("id").single();
          if (!error) setMe((current) => current && ({ ...current, ...patch }));
          return error?.message;
        }} />}
        {!me.is_admin && tab === "bookings" && <Bookings key={session.user.id+":own"} filter={me.id} />}
        {me.is_admin && tab === "all" && <><a href="/staff/today#client-search" className="btn-primary mb-6">{lang==="el"?"Αναζήτηση πελάτη":"Find client"}</a><Bookings key={session.user.id+":all"}/></>}
        {me.is_admin && tab === "online" && <BookingAdmin onOpenBookings={() => pick("all")} />}
        {me.is_admin && tab === "traffic" && <TrafficAdmin />}
        {me.is_admin && money && tab === "reports" && <ReportsAdmin />}
        {me.is_admin && money && tab === "members" && <MembersAdmin isAdmin />}
        {me.is_admin && tab === "deals" && <DealsAdmin />}
        {me.is_admin && money && tab === "club" && <ClubSettingsAdmin />}
        {me.is_admin && tab === "team" && <div className="grid gap-10">{money && <AccessAdmin />}<TeamAdmin uid={session.user.id} services={services} /></div>}
        {me.is_admin && tab === "services" && <ServicesAdmin />}
        {me.is_admin && money && tab === "orders" && <OrdersAdmin />}
        {me.is_admin && tab === "products" && <ProductsAdmin uid={session.user.id} />}
        {me.is_admin && tab === "salon" && <SalonAdmin />}
        {me.is_admin && tab === "gallery" && <div className="grid max-w-3xl gap-5">
          <GalleryMediaAdmin uid={session.user.id} />
          <HomeGalleryAdmin uid={session.user.id} bases={homeGalleries} legacyNailLayout={legacyNailLayout} />
          <GalleryLayoutAdmin />
        </div>}
        {me.is_admin && tab === "themes" && <ThemesAdmin />}
        {me.is_admin && tab === "whatsapp" && <WhatsAppAdmin money={money} />}
      </div>
    </Shell>
  );
}

// ---------- The salon's shared login: bookings and the technicians' pages, nothing else ----------
function SalonLogin({ session, services }: { session: Session; services: Service[] }) {
  const a = useA();
  const [view, setView] = useState(() => window.location.hash.slice(1));
  useEffect(() => { const f = () => { setView(window.location.hash.slice(1)); window.scrollTo(0, 0); }; window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const home = <a href="#home" className="btn-ghost min-h-11 gap-2"><ArrowLeftIcon size={18} />{a("Start")}</a>;
  if (view === "all") return (
    <Shell wide>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        {home}<h1 className="mr-auto font-display text-3xl">{a("All bookings")}</h1>
        <a href="/staff/today" className="btn-primary">{a("Open today's schedule")}</a>
      </div>
      <Bookings key={session.user.id + ":all"} byPerson />
    </Shell>
  );
  if (view.split("/")[0] === "profiles") return <Shell wide><DeskProfiles uid={session.user.id} services={services} home={home} editing={view.split("/")[1]} /></Shell>;
  const big = "card flex min-h-28 items-center gap-5 p-6 text-left hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <Shell>
      <h1 className="font-display text-3xl">Emily Nail Bar</h1>
      <div className="mt-8 grid gap-4">
        <a href="/staff/today" className={big}><CalendarIcon size={36} className="shrink-0 text-accent" /><span><span className="block font-display text-2xl">{a("Bookings")}</span><span className="text-sm text-muted">{a("Everyone's schedule, or only yours")}</span></span></a>
        <a href="#profiles" className={big}><PeopleIcon size={36} className="shrink-0 text-accent" /><span><span className="block font-display text-2xl">{a("Our profiles")}</span><span className="text-sm text-muted">{a("Your photo, your text and your work, as clients see them")}</span></span></a>
      </div>
    </Shell>
  );
}

type DeskProfile = Pick<Staff, "id" | "slug" | "name" | "title" | "bio" | "specialties" | "photo_url" | "gallery" | "instagram" | "social_links">;
function DeskProfiles({ uid, services, home, editing }: { uid: string; services: Service[]; home: React.ReactNode; editing?: string }) {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<DeskProfile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const dirty = useRef(false);
  const load = useCallback(async () => {
    const { data, error } = await c.rpc("site_desk_profiles");
    setFailed(Boolean(error)); if (!error) setRows(data as DeskProfile[]);
  }, [c]);
  useEffect(() => { if (!editing) { dirty.current = false; void load(); } }, [load, editing]);
  useEffect(() => { if (editing && !rows) void load(); }, [load, editing, rows]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, []);
  const onDirty = useCallback((v: boolean) => { dirty.current = v; }, []);
  async function save(person: DeskProfile, next: Partial<Staff>): Promise<string | undefined> {
    const patch = { ...next, title: (next.title ?? person.title).trim() };
    // Only what changed is sent, with what it was before: two phones may be on the same page.
    const keys = (["title", "bio", "specialties", "photo_url", "gallery", "instagram", "social_links"] as const).filter((k) => k in patch && JSON.stringify(patch[k] ?? null) !== JSON.stringify(person[k] ?? null));
    if (!keys.length) return undefined;
    const pick = (o: Partial<Staff>) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
    const { data, error } = await c.rpc("site_desk_profile_save", { p_id: person.id, p_set: pick(patch), p_seen: pick(person) });
    const why = (data as { error?: string } | null)?.error;
    if (!error && !why) { setRows((all) => (all ?? []).map((x) => x.id === person.id ? { ...x, ...patch } : x)); return undefined; }
    return why === "changed" ? a("Someone else changed this page meanwhile. Go back, open it again and repeat your change.") : why === "too_long" ? a("The text is too long, or the job title is empty.") : a("Couldn't save. Please try again.");
  }
  if (!rows) return failed ? <div><p className="text-muted">{a("Couldn't load. Check the internet and try again.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div> : <Loading />;
  const person = rows.find((s) => s.id === editing);
  if (person) return (
    <div className="grid gap-6 pb-24 lg:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-ghost min-h-11 gap-2" onClick={() => { if (dirty.current && !window.confirm(a("Leave without saving your changes?"))) return; window.location.hash = "profiles"; }}><ArrowLeftIcon size={18} />{a("Our profiles")}</button>
        <h1 className="font-display text-3xl">{person.name}</h1>
      </div>
      <ProfileEditor key={person.id} own staff={person as Staff} services={services} uid={uid} onDirty={onDirty} onSave={(p) => save(person, p)} />
    </div>
  );
  return (
    <div className="mx-auto grid max-w-xl gap-3">
      <div className="mb-3 flex flex-wrap items-center gap-3">{home}<h1 className="font-display text-3xl">{a("Our profiles")}</h1></div>
      <p className="text-muted">{a("Tap your name.")}</p>
      {rows.map((s) => (
        <button key={s.id} type="button" onClick={() => { window.location.hash = `profiles/${s.id}`; }} className="card flex min-h-20 items-center gap-4 p-4 text-left hover:border-accent">
          <Avatar name={s.name} src={s.photo_url} size={52} />
          <span className="min-w-0 flex-1"><span className="block text-lg font-medium">{s.name}</span><span className="block truncate text-sm text-muted">{s.title}</span></span>
          <ArrowRightIcon size={20} className="shrink-0 text-muted" />
        </button>
      ))}
    </div>
  );
}

// ---------- Profile editor (used by staff, and in demo mode) ----------
// own: opened from the salon's shared login, which can't change name, hours or services.
export function ProfileEditor({ staff, services, uid, onSave, own, onDirty }: { staff: Staff; services: Service[]; uid?: string; own?: boolean; onDirty?: (v: boolean) => void; onSave: (patch: Partial<Staff>) => Promise<string | undefined> }) {
  const a = useA();
  const [d, setD] = useState<Staff>(staff);
  const [tag, setTag] = useState(""); const [state, setState] = useState<"" | "saving" | "saved" | string>("");
  const media = useStaffMedia(staff);
  const socials = useStaffSocialEditor(staff);
  useEffect(() => setD(staff), [staff]);
  const dirty = media.dirty || socials.dirty || d.title !== staff.title || d.bio !== staff.bio || d.specialties.join("\n") !== staff.specialties.join("\n");
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  const set = (p: Partial<Staff>) => { setD((x) => ({ ...x, ...p })); setState(""); };

  async function save() {
    if (media.processing || state === "saving") return;
    const socialPatch = socials.build();
    if (!own && d.hours?.some((h) => !validHours(h))) { setState(a("Check the working hours: each day needs a start and a later end.")); return; }
    if (socialPatch === false) { setState(a("Check the social link highlighted above.")); return; }
    setState("saving");
    try {
      const photos = media.dirty ? await media.upload(uid) : undefined;
      const err = await onSave({ title: d.title, bio: d.bio, specialties: d.specialties, ...(own ? {} : { name: d.name, hours: d.hours, service_ids: d.service_ids }), ...socialPatch, ...photos });
      if (!err && photos) media.accept(photos);
      if (!err && socialPatch) socials.accept(socialPatch);
      setState(err ? (own ? err : a("Couldn't save. Please try again.")) : "saved");
    } catch { setState(a("The photos couldn't be saved. Please try again.")); }
  }

  const hours = d.hours ?? Array(7).fill(null) as WeekHours;
  const setDay = (i: number, v: { open: string; close: string } | null) => { const h = [...hours]; h[i] = v; set({ hours: h }); };

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <div className="grid gap-8">
        <Block title={a("Photo")}>
          <StaffPortraitFields editor={media} name={d.name} saving={state === "saving"} />
        </Block>
        <Block title={a("Details")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {!own && <L label={a("Name")}><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} /></L>}
            <L label={a("Job title")}><input className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} /></L>
          </div>
          <label className="grid gap-1"><span className="sr-only">{a("Short bio")}</span><textarea rows={4} className="input placeholder:text-muted" placeholder={a("Short bio (shown on the website)")} value={d.bio} onChange={(e) => set({ bio: e.target.value })} /></label>
          <L label={a("Specialties")}>
            <div className="flex flex-wrap gap-2">
              {d.specialties.map((t) => <button key={t} onClick={() => set({ specialties: d.specialties.filter((x) => x !== t) })} className="chip gap-1 hover:border-accent">{t} <CloseIcon size={12} /></button>)}
              <form onSubmit={(e) => { e.preventDefault(); if (tag.trim()) { set({ specialties: [...d.specialties, tag.trim()] }); setTag(""); } }}>
                <input className="rounded-full border border-dashed border-line bg-transparent px-3 py-1 text-xs outline-none focus:border-accent" placeholder={a("+ add (press Enter)")} value={tag} onChange={(e) => setTag(e.target.value)} />
              </form>
            </div>
          </L>
        </Block>
        <Block title={a("Social links")}>
          <StaffSocialFields editor={socials} disabled={state === "saving"} />
        </Block>
        <Block title={a("Work gallery")}>
          <StaffGalleryFields editor={media} saving={state === "saving"} />
        </Block>
        {!own && <><Block title={a("Weekly hours")}>
          <p className="text-sm text-muted">{a("Changing the hours does not move or cancel bookings already made.")}</p>
          <div className="grid gap-2">
            {ORDER.map((i) => (
              <div key={i} className="flex flex-wrap items-center gap-3">
                <label className="flex w-36 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={!!hours[i]} onChange={(e) => setDay(i, e.target.checked ? { open: "10:00", close: "20:00" } : null)} />
                  {a(DAYS[i])}
                </label>
                {hours[i] ? (
                  <span className="flex items-center gap-2 text-sm">
                    <input type="time" step={900} aria-label={`${a(DAYS[i])}: ${a("From")}`} className="input !w-32 !py-2" value={hours[i]!.open} onChange={(e) => setDay(i, { ...hours[i]!, open: e.target.value })} />–
                    <input type="time" step={900} aria-label={`${a(DAYS[i])}: ${a("Until")}`} className="input !w-32 !py-2" value={hours[i]!.close} onChange={(e) => setDay(i, { ...hours[i]!, close: e.target.value })} />
                  </span>
                ) : <span className="text-sm text-muted">{a("Day off")}</span>}
              </div>
            ))}
          </div>
        </Block>
        <Block title={a("Services")}>
          <p className="mb-3 text-sm text-muted">{a("Leave all unticked for every service.")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {services.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={d.service_ids.includes(s.id)} onChange={(e) => set({ service_ids: e.target.checked ? [...d.service_ids, s.id] : d.service_ids.filter((x) => x !== s.id) })} />
                {s.name}
              </label>
            ))}
          </div>
        </Block></>}
      </div>
      <div>
        <div className="card sticky top-24 p-6">
          <div className="text-sm text-muted">{a("Preview")}</div>
          <Avatar name={d.name} src={media.portrait} size={72} className="mt-3" />
          <div className="mt-3 font-display text-2xl">{d.name}</div>
          <div className="text-sm text-muted">{d.title}</div>
          <p className="mt-3 line-clamp-4 text-sm">{d.bio}</p>
          <button onClick={save} disabled={state === "saving" || media.processing} className="btn-primary mt-6 w-full !py-4">{state === "saving" ? a("Saving…") : a("Save changes")}</button>
          {state === "saved" && <p className="mt-3 text-center text-sm text-accent">{a("Saved. The site updates within a minute.")}</p>}
          {state && state !== "saved" && state !== "saving" && <p className="mt-3 text-center text-sm text-accent">{state}</p>}
          <a href={`/team/${d.slug}`} target="_blank" className="mt-3 flex items-center justify-center gap-1 text-sm text-muted hover:text-ink">{a("View the public page")} <ArrowUpRightIcon size={14} /></a>
        </div>
      </div>
      {/* A phone's album can be long: Save stays in reach. */}
      {own && (dirty || state) && <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface p-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden">
        {state && state !== "saving" && !(state === "saved" && dirty) && <p role="status" className="mb-2 text-center text-sm text-accent">{state === "saved" ? a("Saved. The site updates within a minute.") : state}</p>}
        {(dirty || state === "saving") && <button onClick={save} disabled={state === "saving" || media.processing} className="btn-primary w-full !py-4">{state === "saving" ? a("Saving…") : a("Save changes")}</button>}
      </div>}
    </div>
  );
}

// Same flags as the booking page hints (lib/checks.ts); set by the database when the booking is made.
const FLAG: Record<string, string> = { two_mani: "two manicures", two_pedi: "two pedicures", two_same: "two similar services", extra_no_colour: "French or nail art without polish", two_removals: "two removals", remove_and_fill: "removal and refill together", same_day: "second booking that day", new_client: "new client, call to confirm" };
// byPerson: the shared login gets everyone's names to choose from.
function Bookings({ filter, byPerson }: { filter?: string; byPerson?: boolean }) {
  const a = useA();
  const lang = useLang();
  const c = sb()!;
  const [editing,setEditing]=useState<string|null>(null);
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [staff, setStaff] = useState<Record<string, string>>({}); const [err, setErr] = useState("");
  const [person, setPerson] = useState<string | null>(() => byPerson ? readPerson() : null);
  const [followFilter,setFollowFilter]=useState<FollowupFilter>("all");
  const followup=useBookingFollowups((rows??[]).filter(r=>r.status==="confirmed").map(r=>r.id),filter??"admin");

  // The search whose results are on screen (admin list only); null is the normal upcoming list.
  const [search, setSearch] = useState<BookingSearch | null>(null);
  const [limited, setLimited] = useState(false); const [searching, setSearching] = useState(false);
  const shown = useRef<BookingSearch | null>(null); const request = useRef(0);

  const load = useCallback(async (next: BookingSearch | null = shown.current) => {
    const own = ++request.current; // only the newest request may change the list
    if (next) {
      setSearching(true);
      try {
        const [found, { data: st }] = await Promise.all([searchBookings<BookingRow>(c, next), c.from("site_staff_public").select("id,name").order("sort")]);
        if (own !== request.current) return;
        shown.current = next; setSearch(next); setLimited(found.limited); setRows(found.rows);
        if (st) setStaff(Object.fromEntries(st.map((s: { id: string; name: string }) => [s.id, s.name])));
      } catch {
        if (own !== request.current) return;
        setErr(a("The search didn't finish. Please try again."));
        // A new search that failed must not leave the previous results under the new words.
        if (next !== shown.current) { shown.current = next; setSearch(next); setLimited(false); setRows([]); }
      }
      finally { if (own === request.current) setSearching(false); }
      return;
    }
    setSearching(false);
    let q = c.from("site_bookings").select(BOOKING_COLUMNS).gte("starts_at", new Date(Date.now() - 86400000).toISOString()).order("starts_at").limit(300);
    if (filter ?? person) q = q.eq("staff_id", (filter ?? person)!);
    const [{ data, error }, { data: st }] = await Promise.all([q, c.from("site_staff_public").select("id,name").order("sort")]);
    if (own !== request.current) return;
    if (error) { setErr(a("Couldn't load. Check the internet and try again.")); return; }
    const list = await withPrices(c, ((data as unknown as (BookingRow & { kind?: string })[]) ?? []).filter((r) => r.kind !== "block"));
    if (own !== request.current) return;
    shown.current = null; setSearch(null); setLimited(false);
    setRows(list); // time off shows on the desk view, not here
    setStaff(Object.fromEntries((st ?? []).map((s: { id: string; name: string }) => [s.id, s.name])));
  }, [c, filter, person, a]);
  useEffect(() => { load(); }, [load]);
  // Only a booking that is still confirmed changes; a row the client cancelled meanwhile stays cancelled.
  async function setStatus(id: string, status: string) {
    setErr("");
    const { data, error } = await c.from("site_bookings").update({ status }).eq("id", id).eq("status", "confirmed").select("id");
    if (error) setErr(a("Couldn't save. Please try again.")); else if (!data?.length) setErr(a("This booking changed meanwhile. The list is now up to date."));
    load();
  }
  const cancel = (r: BookingRow) => { if (window.confirm(a("Cancel {0}, {1}? The client gets an email if they gave one.", r.customer_name, `${fmtDay(new Date(r.starts_at), locale(lang))} ${fmtTime(new Date(r.starts_at))}`))) setStatus(r.id, "cancelled"); };
  // New clients from the website: the salon calls once, then clears the mark.
  async function calledOk(r: BookingRow) { await c.from("site_bookings").update({ flags: (r.flags ?? []).filter((f) => f !== "new_client") }).eq("id", r.id).then(({ error }) => setErr(error ? a("Couldn't save. Please try again.") : "")); load(); }
  if (!rows) return err ? <div><p className="text-muted">{err}</p><button onClick={() => { setErr(""); load(); }} className="btn-ghost mt-3">{a("Try again")}</button></div> : <Loading />;
  if (filter && !rows.length) return <p className="text-muted">{a("No upcoming bookings.")}</p>;
  const theirs = person ? rows.filter((r) => r.staff_id === person) : rows;
  const visibleRows=followFilter==="all"?theirs:followup.data?theirs.filter(r=>matchesFollowup(followup.data?.[r.id],followFilter)):[];
  const byDay = visibleRows.reduce<Record<string, BookingRow[]>>((m, r) => { const k = dayKey(new Date(r.starts_at)); (m[k] ||= []).push(r); return m; }, {});
  return (
    <div className="grid gap-8">
      {!filter&&editing&&<EditBooking id={editing} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);void load();}}/>}
      {err && <p role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl bg-accent p-4 text-center text-sm text-accent-ink shadow-lg">{err}</p>}
      {byPerson && <div role="group" aria-label={a("Team")} className="flex flex-wrap gap-2">
        {[["", a("Everyone")], ...Object.entries(staff)].map(([id, n]) => <button key={id} type="button" aria-pressed={(person ?? "") === id} onClick={() => { setPerson(id || null); savePerson(id || null); }}
          className={`min-h-11 rounded-full border px-4 text-sm ${(person ?? "") === id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}>{n}</button>)}
      </div>}
      {!filter && <div className="grid gap-3">
        <BookingSearchForm staff={byPerson ? undefined : staff} busy={searching} active={!!search} onSearch={(s) => { setErr(""); void load(s); }} onClear={() => { setErr(""); void load(null); }} />
        <p role="status" className="text-sm text-muted">{search && !searching && !err ? <>{theirs.length ? a("Found: {0}", theirs.length) : a("No bookings match this search.")}{limited && ` ${a("There may be more. Add a date or phone to narrow it down.")}`}</> : ""}</p>
      </div>}
      {!filter && <ClosedDayAlert staff={staff} version={rows} onEdit={setEditing} />}
      {!search && !theirs.length && <p className="text-muted">{a("No upcoming bookings.")}</p>}
      <FollowupFilters value={followFilter} onChange={setFollowFilter}/>
      {(followup.data===undefined||followup.data===null)&&<FollowupLoad failed={followup.data===null} reload={followup.reload}/>}
      {followup.data&&!!theirs.length&&!visibleRows.length&&<p className="text-muted">{lang==="el"?"Δεν βρέθηκαν ραντεβού με αυτή την εκκρεμότητα.":"No appointments match this follow-up."}</p>}
      {Object.entries(byDay).map(([k, list]) => (
        <div key={k}>
          <div className="mb-3 font-display text-xl">{search ? fmtDate(new Date(list[0].starts_at), { weekday: "long", day: "numeric", month: "long", year: "numeric" }, locale(lang)) : fmtDay(new Date(list[0].starts_at), locale(lang))}</div>
          <div className="grid gap-2">
            {list.map((r) => (
              <div key={r.id} className={`card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 ${r.status !== "confirmed" ? "opacity-50" : ""}`}>
                <div className="font-display text-lg tabular-nums sm:w-24">{fmtTime(new Date(r.starts_at))}</div>
                <span className="chip ml-auto sm:order-1 sm:ml-0">{dicts[lang].manage.status[r.status] ?? r.status}</span>
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <div className="font-medium">{r.customer_name}</div>
                  <div className="text-sm">{r.service_names}</div>
                  <div className="text-sm text-muted"><a href={`tel:${r.customer_phone}`} className="hover:text-ink">{r.customer_phone}</a>{!filter && `, ${a("with")} ${staff[r.staff_id] ?? "?"}`}</div>
                  {!!r.notes?.trim() && <BookingNote text={r.notes} />}
                  {r.status==="confirmed"&&followup.data&&<BookingFollowup id={r.id} value={followup.data[r.id]} clientNote={r.notes} onSaved={followup.update} onReload={followup.reload}/>}
                  {!!checkFlags(r.flags).length && r.status === "confirmed" && <div className="mt-1 flex flex-wrap items-center gap-2">{checkFlags(r.flags).map((f) => <span key={f} className="chip !border-accent !text-accent">{a("Check")}: {a(FLAG[f] ?? f)}</span>)}{r.flags?.includes("new_client") && <button onClick={() => calledOk(r)} className="text-sm text-accent underline underline-offset-4">{a("Called, OK")}</button>}</div>}
                  {(r.member_id || !!Number(r.discount)) && <div className="mt-1 flex flex-wrap gap-2">{r.member_id && <span className="chip">{a("Club member")}</span>}{!!Number(r.discount) && <span className="chip !border-accent !text-accent">{a("Deal: {0} off, pays {1}", eur(Number(r.discount)), eur(Number(r.price) - Number(r.discount)))}</span>}</div>}
                </div>
                {r.status === "confirmed" && <div className="flex basis-full flex-wrap items-center gap-x-5 gap-y-2 sm:order-2 sm:basis-auto sm:gap-x-4">
                  {new Date(r.starts_at) < new Date() && <button onClick={() => setStatus(r.id, "done")} className="btn-ghost !px-4 !py-2 text-sm">{a("Done")}{r.member_id ? ` ${a("(adds stamp)")}` : ""}</button>}
                  {!filter&&Date.parse(r.starts_at)>Date.now()&&<button className="btn-ghost" onClick={()=>setEditing(r.id)}>{lang==="el"?"Επεξεργασία ραντεβού":"Edit appointment"}</button>}
                  <button onClick={() => cancel(r)} className="py-2 text-sm text-muted hover:text-ink">{a("Cancel")}</button>
                  {new Date(r.starts_at) < new Date() && <button onClick={() => setStatus(r.id, "no_show")} className="py-2 text-sm text-muted hover:text-ink">{a("No-show")}</button>}
                </div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// One login runs the salon, so people here are pages and working hours, not accounts.
// Accounts that can sign in (admins) and switched-off people stay in the database but aren't listed.
function TeamAdmin({ uid, services }: { uid: string; services: Service[] }) {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await c.from("site_staff").select("*").eq("active", true).eq("login_only", false).order("sort");
    setFailed(!!error); if (!error) setRows((data as Staff[]) ?? []);
  }, [c]);
  useEffect(() => { load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim(); if (!clean) return;
    const slug = clean.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "member";
    // Hidden from the website until her hours and photo are in.
    const { data, error } = await c.from("site_staff").insert({ name: clean, listed: false, slug: `${slug}-${Math.random().toString(36).slice(2, 5)}`, title: a("Nail technician"), sort: Math.max(0, ...(rows ?? []).map((r) => r.sort ?? 0)) + 1 }).select("id").single();
    if (error || !data) { setMsg(a("Couldn't save. Please try again.")); return; }
    setMsg(a("Added {0}. Fill in the hours, then tick “On website”.", clean));
    setName(""); await load(); setEditing(data.id);
  }
  async function patch(id: string, p: Partial<Staff>) {
    const { data, error } = await c.from("site_staff").update(p).eq("id", id).select("id");
    const ok = !error && !!data?.length;
    setMsg(ok ? "" : a("Couldn't save. Please try again."));
    if (ok) setRows((all) => (all ?? []).map((s) => s.id === id ? { ...s, ...p } : s));
    return ok;
  }
  if (!rows) return failed ? <div><p className="text-muted">{a("Couldn't load. Check the internet and try again.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div> : <Loading />;
  const person = rows.find((s) => s.id === editing);
  if (person) return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => { setMsg(""); setEditing(null); }} className="btn-ghost min-h-11">{a("Back to the team")}</button>
        <h2 className="font-display text-2xl">{person.name}</h2>
      </div>
      {msg && <p role="status" className="text-sm text-accent">{msg}</p>}
      <ProfileEditor key={person.id} staff={person} services={services} uid={uid} onSave={async (p) => (await patch(person.id, p)) ? undefined : "error"} />
    </div>
  );
  return (
    <div className="grid max-w-3xl gap-6">
      <form onSubmit={add} className="card grid gap-3 p-5 sm:grid-cols-[1fr_auto]">
        <input required className="input" aria-label={a("Name")} placeholder={a("Name")} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary">{a("Add technician")}</button>
      </form>
      {msg && <p role="status" className="text-sm text-accent">{msg}</p>}
      {rows.map((s) => (
        <div key={s.id} className="card flex flex-wrap items-center gap-4 p-4">
          <Avatar name={s.name} src={s.photo_url} size={44} />
          <div className="min-w-0 flex-1"><div className="font-medium">{s.name}</div><div className="truncate text-sm text-muted">{s.title}</div></div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={s.listed !== false} onChange={(e) => void patch(s.id, { listed: e.target.checked })} /> {a("On website")}</label>
          <button type="button" className="btn-ghost min-h-11" aria-label={a("Edit {0}", s.name)} onClick={() => { setMsg(""); setEditing(s.id); }}>{a("Edit page and hours")}</button>
        </div>
      ))}
    </div>
  );
}

function ServicesAdmin() {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<(Service & { active: boolean })[]>([]);
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);
  const load = useCallback(async () => { const { data } = await c.from("site_services").select("*").order("sort"); setRows((data as (Service & { active: boolean })[]) ?? []); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function patch(id: string, p: Record<string, unknown>) {
    const { data, error } = await c.from("site_services").update(p).eq("id", id).select("id");
    setErr(error || !data?.length ? { id, text: a("Couldn't save. Please check the values.") } : null);
    load();
  }
  // An empty or impossible number is never saved as 0: the old one comes back, with a message. A typed 0 is fine.
  function num(el: HTMLInputElement, s: Service, key: "price" | "duration", max: number) {
    const v = el.value.trim(), n = Number(v), old = Number(s[key]);
    if (!v || !(n >= 0 && n <= max) || (key === "duration" && !Number.isInteger(n))) { el.value = String(old); setErr({ id: s.id, text: a("Couldn't save. Please check the values.") }); return; }
    if (n !== old) void patch(s.id, { [key]: n }); else setErr(null);
  }
  async function add() { const id = "svc-" + Math.random().toString(36).slice(2, 7); const { error } = await c.from("site_services").insert({ id, name: a("New service"), category: "Μανικιούρ", description: "", duration: 60, price: 20, sort: rows.length + 1 }); setErr(error ? { id: "", text: a("Couldn't save. Please try again.") } : null); load(); }
  return (
    <div className="grid gap-3">
      {rows.map((s) => (
        <div key={s.id} className="card grid gap-3 p-4 lg:grid-cols-[1.4fr_130px_90px_90px_auto] lg:items-center">
          <div className="grid gap-2">
            <input className="input !py-2 font-medium" defaultValue={s.name} onBlur={(e) => patch(s.id, { name: e.target.value })} />
            <input className="input !py-2 text-sm" defaultValue={s.description} onBlur={(e) => patch(s.id, { description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_100px_100px_auto] lg:contents">
          <select className="input col-span-2 !py-2 text-sm sm:col-span-1" defaultValue={s.category} onChange={(e) => patch(s.id, { category: e.target.value })}>
            {Array.from(new Set(["Μανικιούρ", "Πεντικιούρ", "Μανικιούρ & πεντικιούρ", "Extra", ...rows.map((r) => r.category)])).map((x) => <option key={x}>{x}</option>)}
          </select>
          <label className="text-xs text-muted">{a("€")}<input type="number" min={0} className="input !py-2" defaultValue={s.price} onBlur={(e) => num(e.target, s, "price", 10000)} /></label>
          <label className="text-xs text-muted">{a("min")}<input type="number" min={0} max={600} step={5} className="input !py-2" defaultValue={s.duration} onBlur={(e) => num(e.target, s, "duration", 600)} /></label>
          <div className="col-span-2 flex gap-4 py-2 text-sm sm:col-span-1 lg:gap-3 lg:py-0">
            <label className="flex items-center gap-1"><input type="checkbox" checked={!!s.popular} onChange={(e) => patch(s.id, { popular: e.target.checked })} />{a("Popular")}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={s.active} onChange={(e) => patch(s.id, { active: e.target.checked })} />{a("Shown")}</label>
          </div>
          </div>
          {err?.id === s.id && <p role="alert" className="text-sm text-accent lg:col-span-full">{err.text}</p>}
        </div>
      ))}
      {err?.id === "" && <p role="alert" className="text-sm text-accent">{err.text}</p>}
      <button onClick={add} className="btn-ghost justify-self-start">{a("+ Add service")}</button>
    </div>
  );
}

type OrderRow = { id: string; items: { id: string; name: string; brand: string; price: number; qty: number }[]; total: number; customer_name: string; customer_phone: string; customer_email: string | null; notes: string | null; status: string; created_at: string };

function OrdersAdmin() {
  const a = useA();
  const lang = useLang();
  const c = sb()!;
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => { const [open, recent] = await Promise.all([
      c.from("site_orders").select("*").in("status", ["new", "ready"]).order("created_at", { ascending: false }),
      c.from("site_orders").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    const all = [...((open.data as OrderRow[]) ?? []), ...((recent.data as OrderRow[]) ?? [])];
    setRows(all.filter((r, i) => all.findIndex((x) => x.id === r.id) === i).sort((a, b) => b.created_at.localeCompare(a.created_at))); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function setStatus(id: string, status: string) { const { data, error } = await c.from("site_orders").update({ status }).eq("id", id).select("id"); setErr(error || !data?.length ? a("Couldn't save. Please try again.") : ""); load(); }
  if (!rows) return <Loading />;
  if (!rows.length) return <p className="text-muted">{a("No shop reservations yet. They appear here when someone reserves products on the website.")}</p>;
  const label: Record<string, string> = { new: "New", ready: "Ready for pickup", collected: "Collected", cancelled: "Cancelled" };
  return (
    <div className="grid max-w-3xl gap-3">
      {err && <p role="alert" className="text-sm text-accent">{err}</p>}
      {rows.map((o) => (
        <div key={o.id} className="card grid gap-3 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="font-medium">{o.customer_name}</div>
            <div className="text-sm text-muted">{new Date(o.created_at).toLocaleString(locale(lang), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Athens" })}</div>
          </div>
          <div className="text-sm text-muted"><a href={`tel:${o.customer_phone}`} className="hover:text-ink">{o.customer_phone}</a>{o.customer_email ? `, ${o.customer_email}` : ""}</div>
          <ul className="text-sm">{o.items.map((i) => <li key={i.id}>{i.qty} x {i.brand} {i.name} <span className="text-muted">{eur(Number(i.price) * i.qty)}</span></li>)}</ul>
          {o.notes && <div className="text-sm italic text-muted">“{o.notes}”</div>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold tabular-nums text-accent">{eur(Number(o.total))}</span>
            <span className="chip">{a(label[o.status] ?? o.status)}</span>
            <span className="flex-1" />
            {o.status === "new" && <button onClick={() => setStatus(o.id, "ready")} className="btn-ghost !px-3 !py-1.5 text-sm">{a("Mark ready")}</button>}
            {(o.status === "new" || o.status === "ready") && <button onClick={() => setStatus(o.id, "collected")} className="btn-primary !px-3 !py-1.5 text-sm">{a("Collected")}</button>}
            {(o.status === "new" || o.status === "ready") && <button onClick={() => setStatus(o.id, "cancelled")} className="text-sm text-muted hover:text-ink">{a("Cancel")}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function ProductsAdmin({ uid }: { uid: string }) {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<Product[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { const { data } = await c.from("site_products").select("*").order("sort"); setRows((data as Product[]) ?? []); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function patch(id: string, p: Partial<Product>) { const { error } = await c.from("site_products").update(p).eq("id", id); setMsg(error ? a("Couldn't save. Please try again.") : ""); load(); return !error; }
  async function add() {
    const id = "p-" + Math.random().toString(36).slice(2, 8);
    const { error } = await c.from("site_products").insert({ id, name: a("New product"), brand: "", category: rows[0]?.category ?? "Νύχια", price: 10, sort: rows.length + 1, active: false });
    setMsg(error ? a("Couldn't save. Please try again.") : "");
    load();
  }
  async function photo(id: string, files: FileList | null) {
    const f = files?.[0]; if (!f) return;
    setMsg(a("Uploading photo…"));
    const blob = await shrink(f, 1200);
    const path = `${uid}/products/${id}-${Date.now()}.jpg`;
    const { error } = await c.storage.from("salon-media").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
    if (error) { setMsg(a("The photo didn't upload. Please try again.")); return; }
    await patch(id, { image: c.storage.from("salon-media").getPublicUrl(path).data.publicUrl });
  }
  const cats = Array.from(new Set(["Νύχια", "Μαλλιά", "Δώρο", ...rows.map((r) => r.category)]));
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted">{a("Products show in the website shop. Customers reserve them and pay at the studio; reservations appear under Shop orders.")}</p>
      {msg && <p className="text-sm text-accent">{msg}</p>}
      {rows.map((p) => (
        <div key={p.id} className="card grid grid-cols-[96px_1fr] gap-3 p-4 lg:grid-cols-[96px_1fr_150px_100px_auto] lg:items-center">
          <label className="relative block w-24 cursor-pointer" title={a("Change photo")}>
            <ProductImage p={p} small className="!rounded-xl" />
            <span className="absolute inset-x-1 bottom-1 rounded-md bg-surface/90 py-0.5 text-center text-[11px]">{a("Photo")}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => photo(p.id, e.target.files)} />
          </label>
          <div className="grid gap-2">
            <input className="input !py-2 font-medium" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && patch(p.id, { name: e.target.value })} />
            <input className="input !py-2 text-sm" placeholder={a("Brand")} defaultValue={p.brand} onBlur={(e) => e.target.value !== p.brand && patch(p.id, { brand: e.target.value })} />
            <input className="input !py-2 text-sm" placeholder={a("Short description")} defaultValue={p.description} onBlur={(e) => e.target.value !== p.description && patch(p.id, { description: e.target.value })} />
          </div>
          <div className="col-span-full grid grid-cols-[1fr_110px] items-end gap-3 sm:grid-cols-[1fr_110px_auto] lg:contents">
          <select className="input !py-2 text-sm" defaultValue={p.category} onChange={(e) => patch(p.id, { category: e.target.value })}>
            {cats.map((x) => <option key={x}>{x}</option>)}
          </select>
          <label className="text-xs text-muted">{a("€")}<input type="number" step="0.1" className="input !py-2" defaultValue={p.price} onBlur={(e) => { const v = e.target.value.trim(); const n = Number(v); if (!v || !(n > 0)) { e.target.value = String(p.price); setMsg(a("Couldn't save. Please check the values.")); return; } if (n !== Number(p.price)) patch(p.id, { price: n }); }} /></label>
          <div className="col-span-2 flex gap-4 py-2 text-sm sm:col-span-1 lg:flex-col lg:gap-1 lg:py-0">
            <label className="flex items-center gap-1"><input type="checkbox" checked={p.in_stock} onChange={(e) => patch(p.id, { in_stock: e.target.checked })} />{a("In stock")}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={p.active !== false} onChange={(e) => patch(p.id, { active: e.target.checked })} />{a("Shown")}</label>
          </div>
          </div>
        </div>
      ))}
      <button onClick={add} className="btn-ghost justify-self-start">{a("+ Add product")}</button>
    </div>
  );
}

function SalonAdmin() {
  const a = useA();
  const lang = useLang();
  const tt = tryonDicts[lang];
  const c = sb()!;
  const [s, setS] = useState<Partial<SalonSettings> | null>(null); const [saved, setSaved] = useState(false);
  const loaded = useRef<Partial<SalonSettings>>({}); // what this form opened with: only fields changed since are saved
  const dirtyAbout = useRef<Partial<Pick<SalonSettings, "about_el" | "about_en">>>({});
  const [loadErr, setLoadErr] = useState(false); const [saveErr, setSaveErr] = useState("");
  const load = useCallback(() => {
    setLoadErr(false);
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data, error }) => {
      if (error || !data) { setS(null); setLoadErr(true); return; }
      dirtyAbout.current = {};
      loaded.current = (data.data as Partial<SalonSettings>) ?? {};
      setS(loaded.current);
    });
  }, [c]);
  useEffect(() => { load(); }, [load]);
  if (loadErr) return <div><p className="text-muted">{a("Couldn't load the salon info.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div>;
  if (!s) return <Loading />;
  const setAbout = (key: "about_el" | "about_en", value: string) => {
    dirtyAbout.current = { ...dirtyAbout.current, [key]: value };
    setS({ ...s, [key]: value });
    setSaved(false);
  };
  const tc = tryOnCfg(s);
  const setTry = (p: TryOnCfg) => { setS({ ...s, tryon: { ...tc, ...p } }); setSaved(false); };
  const f = (k: keyof SalonSettings, label: string) => (
    <L label={label}><input className="input" value={(s[k] as string) ?? ""} onChange={(e) => { setS({ ...s, [k]: e.target.value }); setSaved(false); }} /></L>
  );
  return (
    <div className="grid max-w-2xl gap-4">
      {f("name", a("Salon name"))}{f("tagline", a("Headline"))}
      <div className="grid gap-4 sm:grid-cols-2">
        <L label={lang === "el" ? "Περιγραφή (Ελληνικά)" : "Description (Greek)"}>
          <textarea rows={3} lang="el" className="input" value={s.about_el ?? legacyGreekAbout(s.about)}
            onChange={(e) => setAbout("about_el", e.target.value)} />
        </L>
        <L label={lang === "el" ? "Περιγραφή (Αγγλικά)" : "Description (English)"}>
          <textarea rows={3} lang="en" className="input" value={s.about_en ?? ""}
            onChange={(e) => setAbout("about_en", e.target.value)} />
        </L>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{f("phone", a("Phone"))}{f("email", "Email")}</div>
      {f("address", a("Address"))}{f("map_url", a("Google Maps link"))}
      <div className="grid gap-4 sm:grid-cols-3">{f("instagram", "Instagram")}{f("facebook", "Facebook")}{f("tiktok", "TikTok")}</div>
      <label className="flex items-start gap-3 rounded-xl border border-line p-4 text-sm">
        <input type="checkbox" className="mt-1" checked={s.show_staff_socials !== false} onChange={(e) => {
          setS({ ...s, show_staff_socials: e.target.checked }); setSaved(false);
        }} />
        <span><span className="font-medium">{a("Show staff social links on the website")}</span><br />
          <span className="text-muted">{a("Turning this off hides the links on all public team profiles without deleting them.")}</span></span>
      </label>
      <L label={a("Greek wording on the public site")}>
        <select className="input" value={s.greek_address === "plural" ? "plural" : "singular"} onChange={(e) => {
          setS({ ...s, greek_address: e.target.value === "plural" ? "plural" : "singular" }); setSaved(false);
        }}>
          <option value="singular">{a("Singular (Κλείσε ραντεβού)")}</option>
          <option value="plural">{a("Plural (Κλείστε ραντεβού)")}</option>
        </select>
      </L>
      <HairGridAdmin initial={s.hair_grid} onSaved={grid => setS(prev => prev && { ...prev, hair_grid: grid })} />
      <HairCatalogAdmin initial={s.hair_catalog} grid={s.hair_grid} visitorCustom={s.hair_visitor_custom} />
      <fieldset className="grid gap-4 rounded-xl border border-line p-4 text-sm">
        <legend className="px-1 font-medium">{a("Legal details (shown on the Terms and Privacy pages)")}</legend>
        <p className="text-muted">{a("Fill these in as they appear on your receipts. Empty lines are left out of the pages.")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(([["company", "Company name (as registered)"], ["afm", "Tax number (ΑΦΜ)"], ["doy", "Tax office (ΔΟΥ)"], ["gemi", "GEMI number (ΓΕΜΗ)"], ["email", "Email for privacy requests"]]) as const).map(([k, l]) => (
            <L key={k} label={a(l)}><input className="input" value={s.legal?.[k] ?? ""} onChange={(e) => { setS({ ...s, legal: { ...(s.legal ?? {}), [k]: e.target.value } }); setSaved(false); }} /></L>
          ))}
        </div>
      </fieldset>
      <label className="flex items-start gap-3 rounded-xl border border-accent/40 bg-soft/50 p-4 text-sm">
        <input type="checkbox" className="mt-1" checked={isSimple(s)} onChange={(e) => { setS({ ...s, simple: e.target.checked }); setSaved(false); }} />
        <span><span className="font-medium">{a("Simple mode")}</span><br /><span className="text-muted">{a("Keeps the site to booking, prices, the team, your work and the nail try-on. The shop, Emily Club, gift cards and hair try-on are hidden until you switch this off. Nothing is deleted.")}</span></span>
      </label>
      <a href="/staff/poster" target="_blank" rel="noreferrer" className="justify-self-start text-sm text-accent underline underline-offset-4">{a("Print a QR poster for the shop (opens the booking page)")}</a>
      <label className="flex items-start gap-3 rounded-xl border border-line p-4 text-sm">
        <input type="checkbox" className="mt-1" checked={!!s.verify_email} onChange={(e) => { setS({ ...s, verify_email: e.target.checked }); setSaved(false); }} />
        <span><span className="font-medium">{a("Email code for online bookings")}</span><br /><span className="text-muted">{a("When on, customers must give an email and type the code we send them before the booking counts. Fake phone numbers and booking limits are always checked either way.")}</span></span>
      </label>
      <fieldset className="grid gap-4 rounded-xl border border-line p-4 text-sm">
        <legend className="px-1 font-medium">{a("Nail try-on: beautify (hand retouch)")}</legend>
        <L label={a("Beautify")}>
          <select className="input" value={tc.beautify} onChange={(e) => setTry({ beautify: e.target.value as TryOnCfg["beautify"] })}>
            <option value="on">{a("Always on")}</option><option value="user">{a("Let the visitor choose (starts on)")}</option><option value="off">{a("Off")}</option>
          </select>
        </L>
        {tc.beautify !== "off" && <>
          <L label={`${a("Strength")}: ${tc.level} (${a(tc.level < 35 ? "light" : tc.level < 70 ? "medium" : "strong")})`}>
            <input type="range" min={10} max={100} step={5} value={tc.level} onChange={(e) => setTry({ level: Number(e.target.value) })} />
          </L>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1" checked={tc.animated} onChange={(e) => setTry({ animated: e.target.checked })} />
            <span><span className="font-medium">{a("Animated glow")}</span><br /><span className="text-muted">{a("Light moves over the nails and a soft glow drifts across the hand.")}</span></span>
          </label>
        </>}
      </fieldset>
      <fieldset className="grid gap-4 rounded-xl border border-line p-4 text-sm">
        <legend className="px-1 font-medium">{a("Nail try-on: what visitors can try")}</legend>
        <p className="text-muted">{a("Untick anything the salon doesn't do. Shade is always there.")}</p>
        <div>
          <div className="mb-2 font-medium">{a("Lengths (cm added past the nail tip; 0 hides it)")}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {nailLengths.filter((l) => l.id !== "natural").map((l) => (
              <L key={l.id} label={nameOf(tt, `length:${l.id}`, l.name)}><input type="number" min={0} max={4} step={0.1} className="input" value={tc.lengths[l.id] ?? 0} onChange={(e) => setTry({ lengths: { ...tc.lengths, [l.id]: Math.max(0, Math.min(4, Number(e.target.value) || 0)) } })} /></L>
            ))}
          </div>
        </div>
        {([["Shapes", "no_shapes", "shape", nailShapes.filter((x) => x.id !== "natural")], ["Nail art", "no_arts", "art", nailArts.filter((x) => x.id !== "none")], ["3D extras", "no_charms", "charm", nailCharms.filter((x) => x.id !== "none")]] as const).map(([title, key, pre, items]) => (
          <div key={key}>
            <div className="mb-2 font-medium">{a(title)}</div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {items.map((it) => (
                <label key={it.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={!tc[key].includes(it.id)} onChange={(e) => setTry({ [key]: e.target.checked ? tc[key].filter((x) => x !== it.id) : [...tc[key], it.id] })} />{nameOf(tt, `${pre}:${it.id}`, it.name)}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      {([["client", "Emails to clients", "Confirmation, a reminder the day before and 2 hours before, with a link to change or cancel."],
         ["salon", "Emails to the salon", "New, moved and cancelled bookings go to every admin, the booked team member and the salon email above. Bookings that look like a mistake are marked."]] as const).map(([k, title, sub]) => (
        <label key={k} className="flex items-start gap-3 rounded-xl border border-line p-4 text-sm">
          <input type="checkbox" className="mt-1" checked={s.mail?.[k] !== false} onChange={(e) => { setS({ ...s, mail: { ...s.mail, [k]: e.target.checked } }); setSaved(false); }} />
          <span><span className="font-medium">{a(title)}</span><br /><span className="text-muted">{a(sub)}</span></span>
        </label>
      ))}
      <p className="text-sm text-muted">{a("Looking for what falls on the home page (nails, glitter, snow)? It is under Themes and effects.")}</p>
      <button onClick={async () => {
        setSaveErr("");
        // Other tabs own these settings; don't spread stale values from when
        // Salon Info was opened even when the publication CAS retries.
        const { hair_catalog: _hairCatalog, hair_grid: _hairGrid, hair_visitor_custom: _hairVisitorCustom, gallery_layouts: _galleryLayouts, home_galleries: _homeGalleries, home_presentation: _homePresentation, gallery_media: _galleryMedia, themes: _themes, home_fx: _effects, club: _club,
          booking_window_days: _window, fully_booked: _fullyBooked, open_days: _openDays,
          about: _legacyAbout, about_el: _aboutEl, about_en: _aboutEn, ...formValues } = s as Partial<SalonSettings> & { gallery_media?: unknown };
        const descriptionPatch = dirtyAbout.current;
        // A phone or tablet with an old copy of this form must not put old values back.
        const changed = Object.fromEntries(Object.entries(formValues).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(loaded.current[k as keyof SalonSettings])));
        try {
          await updateSiteSettings(c, (latest) => ({ ...latest, ...changed, ...descriptionPatch }));
          loaded.current = { ...loaded.current, ...changed };
          if (dirtyAbout.current === descriptionPatch) { dirtyAbout.current = {}; setSaved(true); }
        }
        catch { setSaveErr(a("Couldn't save. Please try again.")); }
      }} className="btn-primary justify-self-start">{a("Save")}</button>
      {saved && <p className="text-sm text-accent">{a("Saved. The site updates within a minute.")}</p>}
      {saveErr && <p className="text-sm text-accent">{saveErr}</p>}
    </div>
  );
}

// ---------- Demo mode (no database yet) ----------
function DemoPortal({ services, staff }: { services: Service[]; staff: Staff[] }) {
  const a = useA();
  const [who, setWho] = useState(staff[0]);
  return (
    <Shell wide>
      <div className="mb-8 rounded-xl bg-soft p-4 text-sm">{a("Preview mode: the salon database isn't switched on yet, so changes here stay on this device. Once it's on, each team member signs in with their email and edits their own page.")}</div>
      <div className="mb-8 flex flex-wrap gap-2">
        {staff.map((s) => <button key={s.id} onClick={() => setWho(s)} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${who.id === s.id ? "border-accent bg-soft" : "border-line"}`}><Avatar name={s.name} src={s.photo_url} size={24} />{s.name}</button>)}
      </div>
      <ProfileEditor key={who.id} staff={who} services={services} onSave={async () => undefined} />
    </Shell>
  );
}

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="card grid gap-4 p-6"><h2 className="font-display text-xl">{title}</h2>{children}</section>;
const L = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;

async function shrink(file: File, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob((b) => r(b ?? file), "image/jpeg", 0.85));
}
