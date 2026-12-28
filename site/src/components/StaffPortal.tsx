"use client";
/* eslint-disable @next/next/no-img-element */
import EditBooking from "./EditBooking";
import { TrafficAdmin } from "./TrafficAdmin";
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
import { searchBookings, type BookingSearch } from "@/lib/bookingSearch";
import { StaffGalleryFields, StaffPortraitFields, useStaffMedia } from "./StaffMediaEditor";
import { StaffSocialFields, useStaffSocialEditor } from "./StaffSocialEditor";
import { HairCatalogAdmin } from "./HairCatalogAdmin";
import { HairGridAdmin } from "./HairGridAdmin";
import { GalleryLayoutAdmin } from "./GalleryLayoutAdmin";
import { HomeGalleryAdmin, type HomeGalleryBases } from "./HomeGalleryAdmin";
import { GalleryMediaAdmin } from "./GalleryMediaAdmin";
import { GalleryClaims } from "./GalleryClaims";
import type { GalleryLayout } from "@/lib/types";
import { ArrowUpRightIcon, CloseIcon } from "./Icons";
import { ClubSettingsAdmin, DealsAdmin, MembersAdmin } from "./ClubAdmin";
import { WhatsAppAdmin } from "./WhatsAppAdmin";
import { BookingAdmin } from "./BookingAdmin";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const Loading = () => { const a = useA(); return <p className="text-muted">{a("Loading…")}</p>; };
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

async function sendCode(email: string): Promise<{ message: string; notOnTeam?: boolean } | null> {
  // Only people an admin added under Team get an email. Everyone sees the same reply, so the form doesn't reveal who's on the team.
  const c = sb()!;
  const { data: ok, error: checkError } = await c.rpc("site_can_sign_in", { p_email: email.trim() });
  if (checkError) return checkError;
  if (!ok) return { message: "", notOnTeam: true };
  const { error } = await c.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/admin` } });
  return error;
}

function SignIn() {
  const a = useA();
  const [email, setEmail] = useState(""); const [code, setCode] = useState(""); const [pw, setPw] = useState("");
  const [mode, setMode] = useState<"code" | "password">("code");
  const [sent, setSent] = useState(false); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const error = await sendCode(email);
    setBusy(false); if (error && !error.notOnTeam) setErr(a("Couldn't send the email. Check the internet and try again in a minute.")); else setSent(true);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb()!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false); if (error) setErr(a("That code didn't work. Check it or send a new one."));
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
      <p className="mt-2 text-muted">{a("For the salon team. Emily adds you under Team, then you get a sign-in code by email.")}</p>
      {mode === "password" ? (
        <form onSubmit={withPassword} className="mt-8 grid gap-3">
          <input className="input" type="email" required autoComplete="username" placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" required autoComplete="current-password" placeholder={a("Password")} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button disabled={busy} className="btn-primary !py-4">{busy ? a("Signing in…") : a("Sign in")}</button>
          <button type="button" onClick={() => setMode("code")} className="text-sm text-muted">{a("Use an email code instead")}</button>
        </form>
      ) : !sent ? (
        <form onSubmit={send} className="mt-8 grid gap-3">
          <input className="input" type="email" required placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button disabled={busy} className="btn-primary !py-4">{busy ? a("Sending…") : a("Email me a sign-in code")}</button>
          <button type="button" onClick={() => setMode("password")} className="text-sm text-muted">{a("Sign in with a password")}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8 grid gap-3">
          <p className="text-sm">{a("If {0} is on the team, a sign-in email is on its way. Tap the link in it, or type the code here:", email)}</p>
          <input className="input text-center font-display text-2xl tracking-[.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
          <button disabled={busy || code.length < 6} className="btn-primary !py-4">{a("Sign in")}</button>
          <button type="button" onClick={() => setSent(false)} className="text-sm text-muted">{a("Use a different email")}</button>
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
  const [tab, setTab] = useState("profile"); const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await c.from("site_staff").select("*").ilike("email", session.user.email ?? "").maybeSingle();
    if (error) { setFailed(true); return; } // a bad connection is not "you are not on the team"
    if (data) markTeamDevice();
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

  const tabs = [["profile", "My profile"], ["bookings", "My bookings"], ["work", lang === "el" ? "Η δουλειά μου" : "My work"], ...(me.is_admin ? [["all", "All bookings"], ["online", "Online booking"], ["traffic", "Traffic"], ["members", "Members"], ["deals", "Deals"], ["club", "Club"], ["team", "Team"], ["services", "Services"], ["orders", "Shop orders"], ["products", "Products"], ["salon", "Salon info"], ["gallery", "Gallery styles"], ["themes", "Themes and effects"], ["whatsapp", "WhatsApp"]] : [])].map(([k, l]) => [k, a(l)]);
  return (
    <Shell wide>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={me.name} src={me.photo_url} size={56} />
          <div><div className="text-sm text-muted">{a("Hi,")}</div><div className="font-display text-3xl">{me.name}</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/staff/today" className="btn-primary">{a("Open today's schedule")}</a>
          <button onClick={() => c.auth.signOut({ scope: "local" })} className="btn-ghost">{a("Sign out")}</button>
        </div>
      </div>
      <TabBar tabs={tabs} tab={tab} onPick={setTab} />
      <div className="mt-8">
        {tab === "profile" && <ProfileEditor staff={me} services={services} uid={session.user.id} onSave={async (patch) => {
          const { error } = await c.from("site_staff").update(patch).eq("id", me.id).select("id").single();
          if (!error) setMe((current) => current && ({ ...current, ...patch }));
          return error?.message;
        }} />}
        {tab === "bookings" && <Bookings key={session.user.id+":own"} filter={me.id} />}
        {tab === "work" && <GalleryClaims admin={false} />}
        {me.is_admin && tab === "all" && <><a href="/staff/today#client-search" className="btn-primary mb-6">{lang==="el"?"Αναζήτηση πελάτη":"Find client"}</a><Bookings key={session.user.id+":all"}/></>}
        {me.is_admin && tab === "online" && <BookingAdmin />}
        {me.is_admin && tab === "traffic" && <TrafficAdmin />}
        {me.is_admin && tab === "members" && <MembersAdmin isAdmin />}
        {me.is_admin && tab === "deals" && <DealsAdmin />}
        {me.is_admin && tab === "club" && <ClubSettingsAdmin />}
        {me.is_admin && tab === "team" && <TeamAdmin uid={session.user.id} meId={me.id} onStaffSave={(id, patch) => {
          if (id === me.id) setMe((current) => current && ({ ...current, ...patch }));
        }} />}
        {tab === "services" && <ServicesAdmin />}
        {tab === "orders" && <OrdersAdmin />}
        {tab === "products" && <ProductsAdmin uid={session.user.id} />}
        {me.is_admin && tab === "salon" && <SalonAdmin />}
        {me.is_admin && tab === "gallery" && <div className="grid max-w-3xl gap-5">
          <GalleryMediaAdmin uid={session.user.id} />
          <GalleryClaims admin />
          <HomeGalleryAdmin uid={session.user.id} bases={homeGalleries} legacyNailLayout={legacyNailLayout} />
          <GalleryLayoutAdmin />
        </div>}
        {me.is_admin && tab === "themes" && <ThemesAdmin />}
        {me.is_admin && tab === "whatsapp" && <WhatsAppAdmin />}
      </div>
    </Shell>
  );
}

// ---------- Profile editor (used by staff, and in demo mode) ----------
// The tab row scrolls sideways when it doesn't fit. Small arrows at the edges show there is more.
export function TabBar({ tabs, tab, onPick }: { tabs: string[][]; tab: string; onPick: (k: string) => void }) {
  const a = useA();
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const check = () => setMore({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    check();
    el.addEventListener("scroll", check, { passive: true }); window.addEventListener("resize", check);
    return () => { el.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, [tabs.length]);
  const nudge = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * Math.max(160, ref.current.clientWidth * 0.6), behavior: "smooth" });
  const arrow = (dir: 1 | -1) => (
    <button type="button" onClick={() => nudge(dir)} aria-label={dir > 0 ? a("More tabs") : a("Earlier tabs")}
      className={`absolute inset-y-0 z-10 flex w-12 items-center text-accent ${dir > 0 ? "right-0 justify-end bg-gradient-to-l" : "left-0 justify-start bg-gradient-to-r"} from-bg from-45% to-transparent`}>
      <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden><path d={dir > 0 ? "M3.5 1.5 9 6l-5.5 4.5Z" : "M8.5 1.5 3 6l5.5 4.5Z"} fill="currentColor" /></svg>
    </button>
  );
  return (
    <div className="relative mt-8 border-b border-line">
      {more.left && arrow(-1)}
      <div ref={ref} className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(([k, l]) => <button key={k} onClick={(e) => { onPick(k); e.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); }} className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm ${tab === k ? "border-accent text-ink" : "border-transparent text-muted"}`}>{l}</button>)}
      </div>
      {more.right && arrow(1)}
    </div>
  );
}

export function ProfileEditor({ staff, services, uid, onSave }: { staff: Staff; services: Service[]; uid?: string; onSave: (patch: Partial<Staff>) => Promise<string | undefined> }) {
  const a = useA();
  const [d, setD] = useState<Staff>(staff);
  const [tag, setTag] = useState(""); const [state, setState] = useState<"" | "saving" | "saved" | string>("");
  const media = useStaffMedia(staff);
  const socials = useStaffSocialEditor(staff);
  useEffect(() => setD(staff), [staff]);
  const set = (p: Partial<Staff>) => { setD((x) => ({ ...x, ...p })); setState(""); };

  async function save() {
    if (media.processing || state === "saving") return;
    const socialPatch = socials.build();
    if (d.hours?.some((h) => !validHours(h))) { setState(a("Check the working hours: each day needs a start and a later end.")); return; }
    if (socialPatch === false) { setState(a("Check the social link highlighted above.")); return; }
    setState("saving");
    try {
      const photos = media.dirty ? await media.upload(uid) : undefined;
      const err = await onSave({ name: d.name, title: d.title, bio: d.bio, specialties: d.specialties, hours: d.hours, service_ids: d.service_ids, ...socialPatch, ...photos });
      if (!err && photos) media.accept(photos);
      if (!err && socialPatch) socials.accept(socialPatch);
      setState(err ? a("Couldn't save. Please try again.") : "saved");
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
        <Block title={a("About you")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <L label={a("Name")}><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} /></L>
            <L label={a("Job title")}><input className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} /></L>
          </div>
          <label className="grid gap-1"><span className="sr-only">{a("Short bio")}</span><textarea rows={4} className="input placeholder:text-muted" placeholder={a("Short bio (shown on your page)")} value={d.bio} onChange={(e) => set({ bio: e.target.value })} /></label>
          <L label={a("What you're great at")}>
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
        <Block title={a("My work")}>
          <StaffGalleryFields editor={media} saving={state === "saving"} />
        </Block>
        <Block title={a("When I work")}>
          <div className="grid gap-2">
            {ORDER.map((i) => (
              <div key={i} className="flex flex-wrap items-center gap-3">
                <label className="flex w-36 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={!!hours[i]} onChange={(e) => setDay(i, e.target.checked ? { open: "10:00", close: "20:00" } : null)} />
                  {a(DAYS[i])}
                </label>
                {hours[i] ? (
                  <span className="flex items-center gap-2 text-sm">
                    <input type="time" step={900} className="input !w-32 !py-2" value={hours[i]!.open} onChange={(e) => setDay(i, { ...hours[i]!, open: e.target.value })} />–
                    <input type="time" step={900} className="input !w-32 !py-2" value={hours[i]!.close} onChange={(e) => setDay(i, { ...hours[i]!, close: e.target.value })} />
                  </span>
                ) : <span className="text-sm text-muted">{a("Day off")}</span>}
              </div>
            ))}
          </div>
        </Block>
        <Block title={a("Services I do")}>
          <p className="mb-3 text-sm text-muted">{a("Leave all unticked if you do everything.")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {services.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={d.service_ids.includes(s.id)} onChange={(e) => set({ service_ids: e.target.checked ? [...d.service_ids, s.id] : d.service_ids.filter((x) => x !== s.id) })} />
                {s.name}
              </label>
            ))}
          </div>
        </Block>
      </div>
      <div>
        <div className="card sticky top-24 p-6">
          <div className="text-sm text-muted">{a("Preview")}</div>
          <Avatar name={d.name} src={media.portrait} size={72} className="mt-3" />
          <div className="mt-3 font-display text-2xl">{d.name}</div>
          <div className="text-sm text-muted">{d.title}</div>
          <p className="mt-3 line-clamp-4 text-sm">{d.bio}</p>
          <button onClick={save} disabled={state === "saving" || media.processing} className="btn-primary mt-6 w-full !py-4">{state === "saving" ? a("Saving…") : a("Save changes")}</button>
          {state === "saved" && <p className="mt-3 text-center text-sm text-accent">{a("Saved. Your page updates within a minute.")}</p>}
          {state && state !== "saved" && state !== "saving" && <p className="mt-3 text-center text-sm text-accent">{state}</p>}
          <a href={`/team/${d.slug}`} target="_blank" className="mt-3 flex items-center justify-center gap-1 text-sm text-muted hover:text-ink">{a("View my public page")} <ArrowUpRightIcon size={14} /></a>
        </div>
      </div>
    </div>
  );
}

// Same flags as the booking page hints (lib/checks.ts); set by the database when the booking is made.
const FLAG: Record<string, string> = { two_mani: "two manicures", two_pedi: "two pedicures", two_same: "two similar services", extra_no_colour: "French or nail art without polish", two_removals: "two removals", remove_and_fill: "removal and refill together", same_day: "second booking that day", new_client: "new client, call to confirm" };
function Bookings({ filter }: { filter?: string }) {
  const a = useA();
  const lang = useLang();
  const c = sb()!;
  const [editing,setEditing]=useState<string|null>(null);
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [staff, setStaff] = useState<Record<string, string>>({}); const [err, setErr] = useState("");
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
        const [found, { data: st }] = await Promise.all([searchBookings<BookingRow>(c, next), c.from("site_staff_public").select("id,name")]);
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
    let q = c.from("site_bookings").select("*").gte("starts_at", new Date(Date.now() - 86400000).toISOString()).order("starts_at").limit(300);
    if (filter) q = q.eq("staff_id", filter);
    const [{ data, error }, { data: st }] = await Promise.all([q, c.from("site_staff_public").select("id,name")]);
    if (own !== request.current) return;
    if (error) { setErr(a("Couldn't load. Check the internet and try again.")); return; }
    shown.current = null; setSearch(null); setLimited(false);
    setRows(((data as (BookingRow & { kind?: string })[]) ?? []).filter((r) => r.kind !== "block")); // time off shows on the desk view, not here
    setStaff(Object.fromEntries((st ?? []).map((s: { id: string; name: string }) => [s.id, s.name])));
  }, [c, filter, a]);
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
  const visibleRows=followFilter==="all"?rows:followup.data?rows.filter(r=>matchesFollowup(followup.data?.[r.id],followFilter)):[];
  const byDay = visibleRows.reduce<Record<string, BookingRow[]>>((m, r) => { const k = dayKey(new Date(r.starts_at)); (m[k] ||= []).push(r); return m; }, {});
  return (
    <div className="grid gap-8">
      {!filter&&editing&&<EditBooking id={editing} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);void load();}}/>}
      {err && <p role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl bg-accent p-4 text-center text-sm text-accent-ink shadow-lg">{err}</p>}
      {!filter && <div className="grid gap-3">
        <BookingSearchForm busy={searching} active={!!search} onSearch={(s) => { setErr(""); void load(s); }} onClear={() => { setErr(""); void load(null); }} />
        <p role="status" className="text-sm text-muted">{search && !searching && !err ? <>{rows.length ? a("Found: {0}", rows.length) : a("No bookings match this search.")}{limited && ` ${a("There may be more. Add a date or phone to narrow it down.")}`}</> : ""}</p>
      </div>}
      {!search && !rows.length && <p className="text-muted">{a("No upcoming bookings.")}</p>}
      <FollowupFilters value={followFilter} onChange={setFollowFilter}/>
      {(followup.data===undefined||followup.data===null)&&<FollowupLoad failed={followup.data===null} reload={followup.reload}/>}
      {followup.data&&!!rows.length&&!visibleRows.length&&<p className="text-muted">{lang==="el"?"Δεν βρέθηκαν ραντεβού με αυτή την εκκρεμότητα.":"No appointments match this follow-up."}</p>}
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
                  {!!r.flags?.length && r.status === "confirmed" && <div className="mt-1 flex flex-wrap items-center gap-2">{r.flags.map((f) => <span key={f} className="chip !border-accent !text-accent">{a("Check")}: {a(FLAG[f] ?? f)}</span>)}{r.flags.includes("new_client") && <button onClick={() => calledOk(r)} className="text-sm text-accent underline underline-offset-4">{a("Called, OK")}</button>}</div>}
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

type StaffMedia = Pick<Staff, "photo_url" | "gallery">;
type StaffSocial = Partial<Pick<Staff, "instagram" | "social_links">>;

function TeamAdmin({ uid, meId, onStaffSave }: { uid: string; meId: string; onStaffSave: (id: string, patch: StaffMedia | StaffSocial) => void }) {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<Staff[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [socialEditing, setSocialEditing] = useState<string | null>(null);
  const [n, setN] = useState({ name: "", email: "" });
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { const { data } = await c.from("site_staff").select("*").order("sort"); setRows((data as Staff[]) ?? []); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const slug = n.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "member";
    const { error } = await c.from("site_staff").insert({ name: n.name, email: n.email.trim().toLowerCase(), slug: `${slug}-${Math.random().toString(36).slice(2, 5)}`, title: a("Nail technician"), sort: rows.length + 1 });
    if (error) { setMsg(a("Couldn't add {0}: {1}", n.name, error.message)); return; }
    const e2 = await sendCode(n.email);
    setMsg(e2 ? a("Added {0}, but the invite email failed. Try \"Send invite\" again later.", n.name) : a("Added {0} and emailed them a sign-in invite.", n.name));
    setN({ name: "", email: "" }); load();
  }
  async function invite(s: Staff) {
    if (!s.email) return;
    const e = await sendCode(s.email);
    setMsg(e ? a("Invite to {0} failed: {1}", s.email, e.message || a("not on the team list")) : a("Sign-in invite sent to {0}.", s.email));
  }
  async function patch(id: string, p: Partial<Staff>) {
    const { data, error } = await c.from("site_staff").update(p).eq("id", id).select("id");
    setMsg(error || !data?.length ? a("Couldn't save. Please try again.") : "");
    load();
  }
  const setEmail = (s: Staff, input: HTMLInputElement) => {
    const email = input.value.trim().toLowerCase() || null;
    if (email === (s.email ?? null)) { input.value = s.email ?? ""; return; }
    if (!input.reportValidity() || (s.email && !window.confirm(a("Change {0}'s sign-in email? The old email stops working.", s.name)))) { input.value = s.email ?? ""; return; }
    patch(s.id, { email });
  };
  return (
    <div className="grid max-w-3xl gap-6">
      <form onSubmit={add} className="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto]">
        <input required className="input" placeholder={a("Name")} value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} />
        <input required type="email" className="input" placeholder={a("Their email (for sign in)")} value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} />
        <button className="btn-primary">{a("Add and invite")}</button>
      </form>
      <p className="-mt-3 text-sm text-muted">{a("Only people on this list can sign in at /admin.")}</p>
      {msg && <p className="text-sm text-accent">{msg}</p>}
      {rows.map((s) => (
        <div key={s.id} className="card flex flex-wrap items-center gap-4 p-4">
          <Avatar name={s.name} src={s.photo_url} size={44} />
          <div className="min-w-0 flex-1"><div className="font-medium">{s.name}</div><div className="truncate text-sm text-muted">{s.email || a("no email yet")}</div></div>
          <input className="input !w-full !py-2 text-sm lg:!w-56" type="email" key={s.email ?? ""} disabled={s.id === meId} defaultValue={s.email ?? ""} placeholder={a("email")} onBlur={(e) => setEmail(s, e.target)} />
          {s.email && <button type="button" onClick={() => invite(s)} className="btn-ghost !px-3 !py-2 text-sm">{a("Send invite")}</button>}
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={!!s.is_admin} disabled={s.id === meId} onChange={(e) => { const on = e.target.checked; if (window.confirm(a(on ? "Give {0} full admin access?" : "Remove admin access from {0}?", s.name))) patch(s.id, { is_admin: on }); }} /> {a("Admin")}</label>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={s.listed !== false} onChange={(e) => patch(s.id, { listed: e.target.checked })} /> {a("On website")}</label>
          {editing !== s.id && <button type="button" className="btn-ghost !px-3 !py-2 text-sm" disabled={editing !== null || socialEditing !== null}
            aria-label={a("Edit photos for {0}", s.name)} onClick={() => setEditing(s.id)}>{a("Edit photos")}</button>}
          {socialEditing !== s.id && <button type="button" className="btn-ghost !px-3 !py-2 text-sm" disabled={editing !== null || socialEditing !== null}
            aria-label={a("Edit social links for {0}", s.name)} onClick={() => setSocialEditing(s.id)}>{a("Edit social links")}</button>}
          {socialEditing === s.id && (
            <TeamSocialForm key={s.id} staff={s} onClose={() => setSocialEditing(null)} onSave={async (links) => {
              const { error } = await c.from("site_staff").update(links).eq("id", s.id).select("id").single();
              if (error) return false;
              setRows((current) => current.map((person) => person.id === s.id ? { ...person, ...links } : person));
              onStaffSave(s.id, links);
              return true;
            }} />
          )}
          {editing === s.id && (
            <TeamMediaForm key={s.id} staff={s} uid={uid} onClose={() => setEditing(null)} onSave={async (media) => {
              // Team media saves cannot change permissions, contact data or any other staff fields.
              const { error } = await c.from("site_staff").update({ photo_url: media.photo_url, gallery: media.gallery }).eq("id", s.id).select("id").single();
              if (error) return false;
              setRows((current) => current.map((person) => person.id === s.id ? { ...person, ...media } : person));
              onStaffSave(s.id, media);
              return true;
            }} />
          )}
        </div>
      ))}
    </div>
  );
}

function TeamMediaForm({ staff, uid, onClose, onSave }: {
  staff: Staff; uid: string; onClose: () => void; onSave: (media: StaffMedia) => Promise<boolean>;
}) {
  const a = useA();
  const editor = useStaffMedia(staff);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const saving = status === "saving";
  async function save() {
    if (saving || editor.processing || !editor.dirty) return;
    setStatus("saving");
    try {
      const media = await editor.upload(uid);
      if (!(await onSave(media))) { setStatus("error"); return; }
      editor.accept(media);
      setStatus("saved");
    } catch { setStatus("error"); }
  }

  return (
    <section className="grid min-w-0 basis-full gap-4 border-t border-line pt-4" aria-label={a("Photos for {0}", staff.name)}>
      <h2 className="font-display text-xl">{a("Photos for {0}", staff.name)}</h2>
      <StaffPortraitFields editor={editor} name={staff.name} saving={saving} />
      <h3 className="text-sm font-medium">{a("Work gallery")}</h3>
      <StaffGalleryFields editor={editor} saving={saving} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={saving || editor.processing || !editor.dirty} className="btn-primary min-h-11">
          {saving ? a("Saving…") : a("Save photos")}
        </button>
        <button type="button" disabled={saving || editor.processing} onClick={onClose} className="btn-ghost min-h-11">
          {editor.dirty ? a("Discard changes") : a("Close")}
        </button>
      </div>
      {status === "saved" && !editor.dirty && <p role="status" className="text-sm text-accent">{a("Photos saved.")}</p>}
      {status === "error" && <p role="alert" className="text-sm text-accent">{a("The photos couldn't be saved. Please try again.")}</p>}
    </section>
  );
}

function TeamSocialForm({ staff, onClose, onSave }: {
  staff: Staff; onClose: () => void; onSave: (links: StaffSocial) => Promise<boolean>;
}) {
  const a = useA();
  const editor = useStaffSocialEditor(staff);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const saving = status === "saving";

  async function save() {
    if (saving || !editor.dirty) return;
    const patch = editor.build();
    if (!patch) return;
    setStatus("saving");
    try {
      if (!(await onSave(patch))) { setStatus("error"); return; }
      editor.accept(patch);
      setStatus("saved");
    } catch { setStatus("error"); }
  }

  return (
    <section className="grid min-w-0 basis-full gap-4 border-t border-line pt-4" aria-label={a("Social links for {0}", staff.name)}>
      <h2 className="font-display text-xl">{a("Social links for {0}", staff.name)}</h2>
      <StaffSocialFields editor={editor} disabled={saving} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={saving || !editor.dirty} className="btn-primary min-h-11">
          {saving ? a("Saving…") : a("Save social links")}
        </button>
        <button type="button" disabled={saving} onClick={onClose} className="btn-ghost min-h-11">
          {editor.dirty ? a("Discard changes") : a("Close")}
        </button>
      </div>
      {status === "saved" && !editor.dirty && <p role="status" className="text-sm text-accent">{a("Social links saved.")}</p>}
      {status === "error" && <p role="alert" className="text-sm text-accent">{a("Couldn't save. Please try again.")}</p>}
    </section>
  );
}

function ServicesAdmin() {
  const a = useA();
  const c = sb()!;
  const [rows, setRows] = useState<(Service & { active: boolean })[]>([]);
  const load = useCallback(async () => { const { data } = await c.from("site_services").select("*").order("sort"); setRows((data as (Service & { active: boolean })[]) ?? []); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function patch(id: string, p: Record<string, unknown>) { await c.from("site_services").update(p).eq("id", id); load(); }
  async function add() { const id = "svc-" + Math.random().toString(36).slice(2, 7); await c.from("site_services").insert({ id, name: a("New service"), category: "Μανικιούρ", description: "", duration: 60, price: 20, sort: rows.length + 1 }); load(); }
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
            {Array.from(new Set(["Μανικιούρ", "Πεντικιούρ", "Extra", s.category])).map((x) => <option key={x}>{x}</option>)}
          </select>
          <label className="text-xs text-muted">{a("€")}<input type="number" className="input !py-2" defaultValue={s.price} onBlur={(e) => patch(s.id, { price: Number(e.target.value) })} /></label>
          <label className="text-xs text-muted">{a("min")}<input type="number" step={5} className="input !py-2" defaultValue={s.duration} onBlur={(e) => patch(s.id, { duration: Number(e.target.value) })} /></label>
          <div className="col-span-2 flex gap-4 py-2 text-sm sm:col-span-1 lg:gap-3 lg:py-0">
            <label className="flex items-center gap-1"><input type="checkbox" checked={!!s.popular} onChange={(e) => patch(s.id, { popular: e.target.checked })} />{a("Popular")}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={s.active} onChange={(e) => patch(s.id, { active: e.target.checked })} />{a("Shown")}</label>
          </div>
          </div>
        </div>
      ))}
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
  const load = useCallback(async () => { const [open, recent] = await Promise.all([
      c.from("site_orders").select("*").in("status", ["new", "ready"]).order("created_at", { ascending: false }),
      c.from("site_orders").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    const all = [...((open.data as OrderRow[]) ?? []), ...((recent.data as OrderRow[]) ?? [])];
    setRows(all.filter((r, i) => all.findIndex((x) => x.id === r.id) === i).sort((a, b) => b.created_at.localeCompare(a.created_at))); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function setStatus(id: string, status: string) { await c.from("site_orders").update({ status }).eq("id", id); load(); }
  if (!rows) return <Loading />;
  if (!rows.length) return <p className="text-muted">{a("No shop reservations yet. They appear here when someone reserves products on the website.")}</p>;
  const label: Record<string, string> = { new: "New", ready: "Ready for pickup", collected: "Collected", cancelled: "Cancelled" };
  return (
    <div className="grid max-w-3xl gap-3">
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
  async function patch(id: string, p: Partial<Product>) { const { error } = await c.from("site_products").update(p).eq("id", id); if (error) setMsg(a("Couldn't save. Please try again.")); load(); }
  async function add() {
    const id = "p-" + Math.random().toString(36).slice(2, 8);
    await c.from("site_products").insert({ id, name: a("New product"), brand: "", category: rows[0]?.category ?? "Νύχια", price: 10, sort: rows.length + 1, active: false });
    load();
  }
  async function photo(id: string, files: FileList | null) {
    const f = files?.[0]; if (!f) return;
    setMsg(a("Uploading photo…"));
    const blob = await shrink(f, 1200);
    const path = `${uid}/products/${id}-${Date.now()}.jpg`;
    const { error } = await c.storage.from("salon-media").upload(path, blob, { contentType: "image/jpeg" });
    if (error) { setMsg(a("The photo didn't upload. Please try again.")); return; }
    await patch(id, { image: c.storage.from("salon-media").getPublicUrl(path).data.publicUrl });
    setMsg("");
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
          <label className="text-xs text-muted">{a("€")}<input type="number" step="0.1" className="input !py-2" defaultValue={p.price} onBlur={(e) => { const v = e.target.value.trim(); const n = Number(v); if (!v || !(n > 0)) { e.target.value = String(p.price); return; } if (n !== Number(p.price)) patch(p.id, { price: n }); }} /></label>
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
