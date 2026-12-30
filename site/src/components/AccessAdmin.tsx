"use client";
import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { locale } from "@/lib/i18n";
import { useLang } from "./Lang";
import { LinkPhone } from "./LinkPhone";

// Admin > Team > Access: who can sign in and what they see. Only full admins get this list, and the
// database checks every change again (supabase/migrations/20261230170000_site_access.sql).
export type Level = "full" | "no_money" | "team" | "own";
export type Person = { id: string; name: string; email: string; level: Level; on: boolean; me: boolean; technician: boolean; account: boolean; last: string | null; phones: string[] };
type Access = { people: Person[]; team: { id: string; name: string }[] };

const LEVELS: [Level, string, string][] = [
  ["full", "Everything", "Sees and changes everything, also this list."],
  ["no_money", "Everything except money", "No revenue, statistics, orders, members or club. Also on WhatsApp."],
  ["team", "Bookings only", "The schedule and everyone's bookings. Nothing else."],
  ["own", "Only their own bookings", "Their own bookings and their own page."],
];
const ERRORS: Record<string, string> = {
  bad_email: "Check the email.", bad_name: "Write a name.", email_taken: "This email already belongs to someone else.", yourself: "You can't change your own access. Another admin can.",
  own_needs_page: "Only someone with a page under Team can have this. Pick them from the list.", not_admin: "WhatsApp phones go only to admins whose access is on.",
  bad_password: "At least 10 characters, without a space at the start or end.", no_account: "Sign in once with an email code first, then set a password.",
};

export function AccessAdmin() {
  const a = useA();
  const [data, setData] = useState<Access | null>(null); const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data: d, error } = await sb()!.rpc("site_access_list");
    setFailed(!!error); if (!error && d) setData(d as Access);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const call = useCallback(async (fn: string, args: Record<string, unknown>, done: string): Promise<boolean> => {
    setBusy(true); setMsg("");
    const { data: d, error } = await sb()!.rpc(fn, args);
    setBusy(false);
    const why = (d as { error?: string } | null)?.error;
    if (error || why) { setMsg(a((why && ERRORS[why]) || "Couldn't save. Please try again.")); return false; }
    if ((d as Access | null)?.people) setData(d as Access);
    setMsg(done); return true;
  }, [a]);
  const save = (id: string | null, set: Record<string, unknown>, done = a("Saved.")) => call("site_access_save", { p_id: id, p_set: set }, done);

  if (!data) return failed ? <div className="card p-6"><p className="text-muted">{a("Couldn't load. Check the internet and try again.")}</p><button onClick={load} className="btn-ghost mt-3">{a("Try again")}</button></div> : <LoadingRows label={a("Loading…")} />;
  return (
    <section className="card grid gap-4 p-4 sm:p-6" aria-busy={busy}>
      <div>
        <h2 className="font-display text-2xl">{a("Access")}</h2>
        <p className="mt-1 text-sm text-muted">{a("Who can sign in and what they see. Tap a person to change it.")}</p>
      </div>
      <ul className="grid gap-2">
        {data.people.map((p) => (
          <li key={p.id} className={`rounded-2xl border ${open === p.id ? "border-accent" : "border-line"}`}>
            <button type="button" aria-expanded={open === p.id} onClick={() => { setMsg(""); setOpen(open === p.id ? null : p.id); }} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left">
              <span className="min-w-0">
                <span className="block font-medium">{p.name}{p.me && <span className="text-muted"> ({a("you")})</span>}</span>
                <span className="block truncate text-sm text-muted">{p.email || a("No email: WhatsApp only")}</span>
              </span>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs ${p.on ? "bg-soft" : "border border-line text-muted"}`}>{p.on ? a(LEVELS.find(([l]) => l === p.level)![1]) : a("Off")}</span>
            </button>
            {open === p.id && <Details p={p} busy={busy} save={save} call={call} reload={load} />}
          </li>
        ))}
      </ul>
      {msg && <p role="status" className="text-sm text-accent">{msg}</p>}
      <AddPerson team={data.team} busy={busy} save={save} />
    </section>
  );
}

function Levels({ value, technician, disabled, name, onPick }: { value: Level; technician: boolean; disabled?: boolean; name: string; onPick: (l: Level) => void }) {
  const a = useA();
  return (
    <div role="radiogroup" aria-label={a("What they see")} className="grid gap-1">
      {LEVELS.filter(([l]) => l !== "own" || technician).map(([l, title, text]) => (
        <label key={l} className={`flex min-h-12 items-start gap-3 rounded-xl px-3 py-2 ${value === l ? "bg-soft" : ""}`}>
          <input type="radio" name={name} disabled={disabled} checked={value === l} onChange={() => onPick(l)} className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]" />
          <span><span className="block font-medium">{a(title)}</span><span className="block text-sm text-muted">{a(text)}</span></span>
        </label>
      ))}
    </div>
  );
}

function Details({ p, busy, save, call, reload }: { p: Person; busy: boolean; save: (id: string, set: Record<string, unknown>, done?: string) => Promise<boolean>; call: (fn: string, args: Record<string, unknown>, done: string) => Promise<boolean>; reload: () => Promise<void> }) {
  const a = useA(); const lang = useLang();
  const [email, setEmail] = useState(p.email); const [linking, setLinking] = useState(false);
  const admin = p.on && (p.level === "full" || p.level === "no_money");
  const level = (l: Level) => { if (l !== "full" || window.confirm(a("Give {0} access to everything, also revenue and this list?", p.name))) void save(p.id, { level: l }); };
  const unlink = async (phone: string) => { if (window.confirm(a("Unlink +{0}? It will stop getting answers.", phone)) && await call("site_wa_admin_remove", { p_phone: phone }, a("Saved."))) await reload(); };
  return (
    <div className="grid gap-5 border-t border-line p-4">
      {p.last && <p className="text-sm text-muted">{a("Last sign-in: {0}", new Date(p.last).toLocaleString(locale(lang), { timeZone: "Europe/Athens", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))}</p>}
      {p.me ? <p className="text-sm text-muted">{a("You can't change your own access. Another admin can.")}</p> : <>
        <Levels value={p.level} technician={p.technician} disabled={busy || !p.on} name={`level-${p.id}`} onPick={level} />
        <form onSubmit={(e) => { e.preventDefault(); void save(p.id, { email }); }} className="grid gap-1.5">
          <label className="grid gap-1.5 text-sm font-medium">{a("Email they sign in with")}
            <input className="input" type="email" autoComplete="off" placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {email.trim().toLowerCase() !== p.email.toLowerCase() && <button disabled={busy} className="btn-ghost min-h-11 w-fit">{a("Save email")}</button>}
        </form>
      </>}
      {p.level === "team" && p.on && <Password p={p} busy={busy} call={call} />}
      {(admin || p.phones.length > 0) && <div className="grid gap-2">
        <h3 className="text-sm font-medium">{a("WhatsApp assistant")}</h3>
        {!p.phones.length && <p className="text-sm text-muted">{a("No phone linked.")}</p>}
        {p.phones.map((x) => <div key={x} className="flex items-center justify-between gap-3 text-sm"><span>+{x}</span><button type="button" disabled={busy} onClick={() => void unlink(x)} className="btn-ghost min-h-11">{a("Unlink")}</button></div>)}
        {admin && (linking ? <LinkPhone staffId={p.id} name={p.name} onDone={() => { setLinking(false); void reload(); }} /> : <button type="button" onClick={() => setLinking(true)} className="btn-ghost min-h-11 w-fit">{a("Link a phone")}</button>)}
      </div>}
      {!p.me && (p.on
        ? <button type="button" disabled={busy} onClick={() => { if (window.confirm(a("Turn off access for {0}? They can't sign in or use the assistant until you turn it on again. Nothing is deleted.", p.name))) void save(p.id, { on: false }); }} className="btn-ghost min-h-11 w-fit text-accent">{a("Turn off access")}</button>
        : <button type="button" disabled={busy} onClick={() => void save(p.id, { on: true })} className="btn-primary min-h-11 w-fit">{a("Turn access on")}</button>)}
    </div>
  );
}

// Only for the login the salon's devices share. Everyone else signs in with a code to their own email.
function Password({ p, busy, call }: { p: Person; busy: boolean; call: (fn: string, args: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const a = useA();
  const [open, setOpen] = useState(false); const [pw, setPw] = useState(""); const [out, setOut] = useState(true);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn-ghost min-h-11 w-fit">{a("Change password")}</button>;
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await call("site_access_password", { p_id: p.id, p_password: pw, p_sign_out: out }, a("The new password works now."))) { setPw(""); setOpen(false); } }}>
      <label className="grid gap-1.5 text-sm font-medium">{a("New password")}
        <input className="input" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={10} maxLength={72} required value={pw} onChange={(e) => setPw(e.target.value)} />
        <span className="font-normal text-muted">{a("At least 10 characters, without a space at the start or end.")}</span>
      </label>
      <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" checked={out} onChange={(e) => setOut(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
        <span>{a("Sign out the devices that use it now")}<span className="block text-muted">{a("They need the new password within an hour.")}</span></span></label>
      <div className="flex gap-2"><button disabled={busy || pw.length < 10} className="btn-primary min-h-11 disabled:opacity-50">{a("Save password")}</button><button type="button" onClick={() => { setPw(""); setOpen(false); }} className="btn-ghost min-h-11">{a("Cancel")}</button></div>
    </form>
  );
}

function AddPerson({ team, busy, save }: { team: Access["team"]; busy: boolean; save: (id: string | null, set: Record<string, unknown>, done?: string) => Promise<boolean> }) {
  const a = useA();
  const [open, setOpen] = useState(false); const [who, setWho] = useState(""); const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [level, setLevel] = useState<Level>("team");
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn-primary min-h-12 w-fit">{a("Give someone access")}</button>;
  const picked = team.find((t) => t.id === who);
  return (
    <form className="grid gap-4 rounded-2xl border border-line p-4" onSubmit={async (e) => {
      e.preventDefault();
      if (await save(who || null, { email, level, ...(picked ? {} : { name }) }, a("Done. {0} can sign in at {1} with a code sent to that email.", picked?.name ?? name.trim(), `${window.location.host}/admin`))) { setOpen(false); setWho(""); setName(""); setEmail(""); setLevel("team"); }
    }}>
      <label className="grid gap-1.5 text-sm font-medium">{a("Who is it?")}
        <select className="input" value={who} onChange={(e) => { setWho(e.target.value); setLevel(e.target.value ? "own" : "team"); }}>
          <option value="">{a("Someone new")}</option>
          {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {!picked && <label className="grid gap-1.5 text-sm font-medium">{a("Name")}<input className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <label className="grid gap-1.5 text-sm font-medium">{a("Email they sign in with")}<input className="input" type="email" required autoComplete="off" placeholder={a("you@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <Levels value={level} technician={!!picked} name="level-new" onPick={setLevel} />
      <div className="flex gap-2"><button disabled={busy} className="btn-primary min-h-11">{a("Give access")}</button><button type="button" onClick={() => setOpen(false)} className="btn-ghost min-h-11">{a("Cancel")}</button></div>
    </form>
  );
}
