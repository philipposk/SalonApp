"use client";
import {preferenceLabel} from "@/lib/priority";
import { deviceAction,deviceBookingsEnabled } from "@/lib/deviceBookings";
import { LegalNote } from "./LegalNote";
import { track } from "@/lib/track";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { hasBackend, sb } from "@/lib/supabase";
import { cancelPlan, createCircle, getMe, getMyBookings, joinCircle, joinClub, leaveCircle, leaveClub, redeemGift, startCheckout, type ClubCfg, type GiftExtras, type Member, type MemberBooking, type Plan } from "@/lib/club";
import { visitorClubDict } from "@/lib/i18n-club";
import { locale, pick } from "@/lib/i18n";
import { eur } from "@/lib/money";
import { fmtDay, fmtTime } from "@/lib/slots";
import { GIFT_STYLES, GiftCardFace } from "./GiftCard";
import { CheckIcon } from "./Icons";
import { useGreekAddress, useLang } from "./Lang";

async function signOutPrivate(){
 // A club logout on a shared browser should also forget local booking access.
 // Does not cancel a reservation or revoke an emailed link.
 if(deviceBookingsEnabled)await deviceAction("forget");
 return sb()!.auth.signOut();
}

export const useClubT = () => visitorClubDict(useLang(), useGreekAddress());

// The signed-in visitor and their club card (null = signed in but no card yet).
export function useMember() {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Member | null>(null);
  const [ready, setReady] = useState(!hasBackend);
  const reload = useCallback(async () => { setMe(await getMe()); }, []);
  useEffect(() => {
    const c = sb(); if (!c) return;
    let alive = true;
    const apply = async (s: Session | null) => { if (!alive) return; setSession(s); setMe(s ? await getMe() : null); if (alive) setReady(true); };
    c.auth.getSession().then(({ data }) => apply(data.session));
    const { data } = c.auth.onAuthStateChange((e, s) => { if (e !== "TOKEN_REFRESHED") setTimeout(() => apply(s), 0); });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  return { ready, session, me, reload };
}

// Sign in with a code sent by email. Anyone can join, so this creates the login if it's new.
export function EmailSignIn() {
  const t = useClubT();
  const [email, setEmail] = useState(""); const [code, setCode] = useState("");
  const [sent, setSent] = useState(false); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb()!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/account` } });
    setBusy(false); if (error) setErr(t.sendErr); else setSent(true);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb()!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false); if (error) setErr(t.badCode);
  }
  return (
    <div className="mx-auto max-w-md">
      <span className="script-accent">{t.title}</span>
      <h1 className="title mt-2 text-2xl sm:text-3xl">{t.inTitle}</h1>
      <p className="mt-3 text-muted">{t.inSub}</p>
      {!sent ? (
        <form onSubmit={send} className="mt-8 grid gap-3">
          <input className="input" type="email" required autoComplete="email" aria-label={t.email} placeholder={t.email} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button disabled={busy} className="btn-primary !py-4">{busy ? t.sending : t.send}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8 grid gap-3">
          <p className="text-sm">{t.sent(email)}</p>
          <input className="input text-center text-2xl tracking-[.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={8} aria-label="Code" value={code} onChange={(e) => setCode(e.target.value)} />
          <button disabled={busy || code.length < 6} className="btn-primary !py-4">{t.verify}</button>
          <button type="button" onClick={() => { setSent(false); setCode(""); }} className="text-sm text-muted">{t.other}</button>
        </form>
      )}
      {err && <p className="mt-4 text-sm text-accent">{err}</p>}
    </div>
  );
}

function DetailsForm({ me, onDone, first }: { me: Member | null; onDone: () => void; first?: boolean }) {
  const t = useClubT();
  const [f, setF] = useState({ name: me?.name ?? "", phone: me?.phone ?? "", day: me?.birth_day ? String(me.birth_day) : "", month: me?.birth_month ? String(me.birth_month) : "", marketing: me?.marketing ?? false, ref: "" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => {
    if (!first) return;
    try {
      const saved = JSON.parse(localStorage.getItem("emily-details") || "null");
      const ref = new URLSearchParams(window.location.search).get("ref") ?? "";
      setF((x) => ({ ...x, name: x.name || saved?.name || "", phone: x.phone || saved?.phone || "", ref }));
    } catch {}
  }, [first]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await joinClub({ name: f.name, phone: f.phone, day: f.day ? Number(f.day) : null, month: f.month ? Number(f.month) : null, marketing: f.marketing, ref: f.ref });
    setBusy(false); if (r) setErr(t.errors[r] ?? t.errors.generic); else { if (!me) track("club"); onDone(); }
  }
  const fixedBday = !!me?.birth_month;
  return (
    <form onSubmit={save} className="grid max-w-md gap-3">
      <input className="input" required autoComplete="name" aria-label={t.name} placeholder={t.name} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input className="input" type="tel" inputMode="tel" autoComplete="tel" aria-label={t.phone} placeholder={t.phone} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <div className="grid grid-cols-2 gap-3">
        <select className="input" aria-label={`${t.bday}: ${t.day}`} disabled={fixedBday} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>
          <option value="">{t.bday}: {t.day}</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <select className="input" aria-label={`${t.bday}: ${t.month}`} disabled={fixedBday} value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })}>
          <option value="">{t.month}</option>{t.months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>
      {first && <input className="input uppercase" aria-label={t.refCode} placeholder={t.refCode} value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />}
      <label className="flex items-start gap-3 text-sm text-muted"><input type="checkbox" className="mt-1 accent-[rgb(var(--accent))]" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} />{t.marketing}</label>
      {first && <LegalNote kind="club" />}
      <button disabled={busy} className="btn-primary mt-1 justify-self-start">{busy ? t.saving : first ? t.create : t.save}</button>
      {err && <p className="text-sm text-accent">{err}</p>}
    </form>
  );
}

const Box = ({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) => (
  <section className={`card p-6 ${className}`}><div className="eyebrow">{title}</div><div className="mt-4">{children}</div></section>
);

export function AccountView({ cfg, plans }: { cfg: ClubCfg; plans: Plan[] }) {
  const t = useClubT(); const lang = useLang(); const loc = locale(lang);
  const { ready, session, me, reload } = useMember();
  const [bookings, setBookings] = useState<MemberBooking[] | null>(null);
  const [edit, setEdit] = useState(false); const [paid, setPaid] = useState(false);
  useEffect(() => { if (me) getMyBookings().then(setBookings); }, [me]);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("paid")) { setPaid(true); const id = setTimeout(reload, 4000); return () => clearTimeout(id); } }, [reload]);

  if (!ready) return <div className="container-x py-16 text-muted">…</div>;
  if (!hasBackend) return <div className="container-x py-16 text-muted">{t.errors.generic}</div>;
  if (!session) return <div className="container-x py-12"><EmailSignIn /></div>;
  if (!me) return (
    <div className="container-x py-12"><div className="mx-auto max-w-md">
      <span className="script-accent">{t.title}</span>
      <h1 className="title mt-2 text-2xl sm:text-3xl">{t.joinTitle}</h1>
      <p className="mb-8 mt-3 text-muted">{t.joinSub}</p>
      <DetailsForm me={null} first onDone={reload} />
      <button onClick={() => signOutPrivate()} className="mt-8 text-sm text-muted hover:text-ink">{t.signOut}</button>
    </div></div>
  );

  const need = Math.max(cfg.stamps_needed, 1); const have = Math.max(0, Math.min(Math.round(me.stamps), need));
  const now = Date.now();
  const upcoming = (bookings ?? []).filter((b) => b.status === "confirmed" && new Date(b.starts_at).getTime() > now).reverse();
  const past = (bookings ?? []).filter((b) => !(b.status === "confirmed" && new Date(b.starts_at).getTime() > now)).slice(0, 6);
  const sub = plans.find((p) => p.kind === "subscription");

  return (
    <div className="container-x py-10">
      <span className="script-accent">{t.title}</span>
      <h1 className="title mt-2 text-2xl sm:text-3xl">{t.hi(me.name.split(" ")[0])}</h1>
      {paid && <p className="mt-6 rounded-xl bg-soft p-4 text-sm">{t.paid}</p>}
      {cfg.birthday && me.birthday_now && <p className="mt-6 rounded-xl bg-soft p-4 text-sm">{t.birthday}</p>}

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Box title={t.stamps} className="lg:col-span-2">
          <div className="flex flex-wrap gap-2.5">
            {Array.from({ length: need }, (_, i) => (
              <span key={i} className={`grid h-11 w-11 place-items-center rounded-full border ${i < have ? "border-accent bg-accent text-accent-ink" : "border-dashed border-line text-muted"}`}>{i < have ? <CheckIcon size={18} /> : <span className="text-xs">{i + 1}</span>}</span>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">{t.stampsLeft(need - have, eur(cfg.stamp_reward))}</p>
        </Box>
        <Box title={t.balance}>
          <div className="text-4xl font-light tabular-nums">{eur(me.credit)}</div>
          <p className="mt-2 text-sm text-muted">{t.balanceSub}</p>
          <div className="mt-5 border-t border-line pt-4"><div className="text-xs uppercase tracking-wider text-muted">{t.cardCode}</div>
            <div className="mt-1 text-2xl tracking-[.3em]">{me.card_code}</div><p className="mt-1 text-xs text-muted">{t.cardCodeSub}</p></div>
        </Box>

        <Box title={t.visits} className="lg:col-span-2">
          {!bookings ? <p className="text-sm text-muted">…</p> : !bookings.length ? <p className="text-sm text-muted">{t.noVisits}</p> : (
            <ul className="divide-y divide-line">
              {[...upcoming, ...past].map((b) => {
                const d = new Date(b.starts_at); const soon = upcoming.includes(b);
                return (
                  <li key={b.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 text-sm ${soon ? "" : "text-muted"}`}>
                    <div className="min-w-0"><div className={soon ? "font-medium" : ""}>{b.services}</div>
                      <div className="text-muted">{fmtDay(d, loc)}, {fmtTime(d)}, {preferenceLabel(undefined,b.staff_name,lang==="el")}</div>
                      {!!Number(b.discount) && <div className="text-accent">{t.saved(eur(Number(b.discount)))}</div>}</div>
                    {soon ? <Link className="btn-ghost !px-4 !py-2" href={`/book/manage?id=${b.id}&token=${b.token}`}>{t.manage}</Link>
                      : <Link className="btn-ghost !px-4 !py-2" href={`/book?service=${b.service_ids[0] ?? ""}&staff=${b.staff_id}`}>{t.again}</Link>}
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/book" className="btn-primary mt-5">{t.book}</Link>
        </Box>

        <Box title={t.group}><Circle me={me} max={cfg.circle_max} reload={reload} /></Box>

        {cfg.subscription && sub && (
          <Box title={t.planTitle} className="lg:col-span-2"><PlanBox me={me} plan={sub} online={cfg.online} reload={reload} /></Box>
        )}
        {cfg.gift && <Box title={t.giftTitle}><GiftRedeem reload={reload} />
          {!!me.gifts.length && <div className="mt-5 border-t border-line pt-4 text-sm"><div className="text-xs uppercase tracking-wider text-muted">{t.giftYours}</div>
            {me.gifts.map((g) => <div key={g.code} className="mt-2 flex justify-between gap-3"><span className={g.used ? "text-muted line-through" : ""}>{g.title ?? eur(Number(g.amount))}{g.recipient ? `, ${g.recipient}` : ""}</span>{g.used ? <span className="text-muted">{t.giftUsed}</span> : <Link href={`/gift/${g.code}`} className="text-accent underline">{t.giftOpen}</Link>}</div>)}</div>}
          <Link href="/gift" className="mt-4 inline-block text-sm text-accent underline">{t.giftPage}</Link>
        </Box>}

        {!!me.ledger.length && <Box title={t.history} className="lg:col-span-2">
          <ul className="space-y-2 text-sm">
            {me.ledger.map((l, i) => (
              <li key={i} className="flex justify-between gap-3"><span>{t.reasons[l.reason] ?? l.reason}<span className="text-muted">, {new Date(l.created_at).toLocaleDateString(loc, { day: "numeric", month: "short" })}</span></span>
                <span className="tabular-nums">{Number(l.delta) > 0 ? "+" : ""}{l.kind === "credit" ? eur(Number(l.delta)).replace("€-", "-€") : `${Number(l.delta)} ${t.stampWord(Number(l.delta))}`}</span></li>
            ))}
          </ul>
        </Box>}

        <Box title={t.details}>
          {edit ? <DetailsForm me={me} onDone={() => { setEdit(false); reload(); }} /> : (
            <div className="text-sm"><div>{me.name}</div><div className="text-muted">{me.email}</div><div className="text-muted">{me.phone}</div>
              <button onClick={() => setEdit(true)} className="btn-ghost mt-4 !px-4 !py-2">{t.details}</button></div>
          )}
          <div className="mt-5 flex flex-wrap gap-4 border-t border-line pt-4 text-sm text-muted">
            <button onClick={() => signOutPrivate()} className="hover:text-ink">{t.signOut}</button>
            <button onClick={async () => { if (confirm(t.removeAsk)) { await leaveClub(); await signOutPrivate(); } }} className="hover:text-ink">{t.remove}</button>
          </div>
        </Box>
      </div>
      <p className="mt-8 text-sm"><Link href="/club" className="text-accent underline">{t.title}: {t.dealsTitle}, {t.cardTitle}</Link></p>
    </div>
  );
}

function Circle({ me, max, reload }: { me: Member; max: number; reload: () => void }) {
  const t = useClubT();
  const [name, setName] = useState(""); const [invite, setInvite] = useState(""); const [err, setErr] = useState("");
  const run = async (p: Promise<string>) => { setErr(""); const r = await p; if (r) setErr(t.errors[r] ?? t.errors.generic); else reload(); };
  if (me.circle) return (
    <div className="text-sm">
      <div className="text-lg">{me.circle.name}</div>
      <ul className="mt-2 space-y-1 text-muted">{me.circle.members.map((m, i) => <li key={i}>{m.name}{m.me ? ` (${t.you})` : ""}</li>)}</ul>
      <div className="mt-4 text-xs uppercase tracking-wider text-muted">{t.groupInvite}</div>
      <div className="mt-1 text-xl tracking-[.25em]">{me.circle.invite_code}</div>
      <p className="mt-1 text-xs text-muted">{t.groupInviteSub}</p>
      <button onClick={() => run(leaveCircle())} className="mt-4 text-muted hover:text-ink">{me.circle.owner ? t.groupClose : t.groupLeave}</button>
      {err && <p className="mt-2 text-accent">{err}</p>}
    </div>
  );
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted">{t.groupSub(max)}</p>
      <form onSubmit={(e) => { e.preventDefault(); run(createCircle(name)); }} className="grid gap-2">
        <input className="input" aria-label={t.groupName} placeholder={t.groupName} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-ghost justify-self-start !px-4 !py-2">{t.groupCreate}</button>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); run(joinCircle(invite)); }} className="grid gap-2 border-t border-line pt-3">
        <input className="input uppercase" required aria-label={t.groupCode} placeholder={t.groupCode} value={invite} onChange={(e) => setInvite(e.target.value)} />
        <button className="btn-ghost justify-self-start !px-4 !py-2">{t.groupJoin}</button>
      </form>
      {err && <p className="text-accent">{err}</p>}
    </div>
  );
}

function PlanBox({ me, plan, online, reload }: { me: Member; plan: Plan; online: boolean; reload: () => void }) {
  const t = useClubT(); const lang = useLang();
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const active = me.sub && ["active", "trialing", "past_due"].includes(me.sub.status);
  const date = me.sub?.period_end ? new Date(me.sub.period_end).toLocaleDateString(locale(lang), { day: "numeric", month: "long" }) : "";
  if (active) return (
    <div className="text-sm">
      <p>{me.sub!.cancel ? t.planEnding(date) : t.planOn(date)}</p>
      {!me.sub!.cancel && <button disabled={busy} onClick={async () => { setBusy(true); const r = await cancelPlan(); setBusy(false); setMsg(r ? t.errors.generic : t.planStopped); if (!r) reload(); }} className="mt-3 text-muted hover:text-ink">{t.planStop}</button>}
      {msg && <p className="mt-2 text-accent">{msg}</p>}
    </div>
  );
  return (
    <div className="text-sm">
      <p className="text-muted">{t.planSub(eur(plan.price), eur(plan.credit))}</p>
      {online ? <button disabled={busy} onClick={async () => { setBusy(true); const r = await startCheckout(plan.id); setBusy(false); if (r) setMsg(t.errors[r] ?? t.errors.generic); }} className="btn-primary mt-4">{t.planStart}</button>
        : <p className="mt-3">{t.atSalon}</p>}
      {msg && <p className="mt-2 text-accent">{msg}</p>}
    </div>
  );
}

export function GiftRedeem({ reload, initial = "" }: { reload?: () => void; initial?: string }) {
  const t = useClubT();
  const [giftCode, setGiftCode] = useState(initial); const [msg, setMsg] = useState("");
  return (
    <form className="grid gap-2 text-sm" onSubmit={async (e) => { e.preventDefault(); const r = await redeemGift(giftCode); setMsg(r.ok ? t.giftAdded(eur(r.amount)) : t.errors[r.error] ?? t.errors.generic); if (r.ok) { setGiftCode(""); reload?.(); } }}>
      <input className="input uppercase tracking-widest" required aria-label={t.giftCode} placeholder={t.giftCode} value={giftCode} onChange={(e) => setGiftCode(e.target.value)} />
      <button className="btn-ghost justify-self-start !px-4 !py-2">{t.giftUse}</button>
      {msg && <p className="text-accent">{msg}</p>}
    </form>
  );
}

// Buttons on the public club and gift pages. What they do depends on whether the visitor is signed in.
export function ClubCta() {
  const t = useClubT(); const { ready, me } = useMember();
  return <Link href="/account" className="btn-primary">{ready && me ? t.open : t.join}</Link>;
}

export function BuyButton({ plan, online, label, gift }: { plan: Plan; online: boolean; label?: string; gift?: GiftExtras }) {
  const t = useClubT(); const { ready, me } = useMember();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  if (!online) return <span className="text-sm text-muted">{t.atSalon}</span>;
  if (ready && !me) return <Link href="/account" className="btn-ghost !px-4 !py-2">{t.signInFirst}</Link>;
  return (
    <span>
      <button disabled={busy || !ready} onClick={async () => { setBusy(true); const r = await startCheckout(plan.id, gift); setBusy(false); if (r) setMsg(t.errors[r] ?? t.errors.generic); }} className="btn-primary !px-5 !py-2.5">{label ?? t.buy}</button>
      {msg && <span className="mt-2 block text-sm text-accent">{msg}</span>}
    </span>
  );
}

const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm transition ${on ? "border-accent bg-accent text-white" : "border-line hover:border-accent"}`;

// Gift cards: pick a look, a name and a few words, then an amount or a treat. The preview is the card the other person will open.
export function GiftView({ plans, online }: { plans: Plan[]; online: boolean }) {
  const t = useClubT(); const lang = useLang(); const { ready, me, reload } = useMember();
  const [style, setStyle] = useState<string>("marble"); const [recipient, setRecipient] = useState(""); const [message, setMessage] = useState("");
  const [planId, setPlanId] = useState(""); const [paid, setPaid] = useState(false); const [code, setCode] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search); setCode(q.get("code") ?? "");
    if (q.get("paid")) { setPaid(true); const id = setTimeout(reload, 4000); return () => clearTimeout(id); }
  }, [reload]);
  const amounts = plans.filter((p) => !p.description); const treats = plans.filter((p) => p.description);
  const plan = plans.find((p) => p.id === planId) ?? amounts[1] ?? plans[0];
  const isTreat = !!plan?.description;
  return (
    <div className="container-x max-w-5xl py-12">
      <span className="script-accent">{t.giftScript}</span>
      <h1 className="title mt-2 text-2xl sm:text-3xl">{t.giftTitle}</h1>
      <p className="mt-3 text-muted">{t.giftSub}</p>
      {paid && <p className="mt-6 rounded-xl bg-soft p-4 text-sm">{t.paid}</p>}
      {!!me?.gifts.length && <div className="card mt-6 max-w-xl p-6 text-sm"><div className="eyebrow">{t.giftYours}</div>
        {me.gifts.map((g) => <div key={g.code} className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className={g.used ? "text-muted line-through" : ""}>{g.title ?? eur(Number(g.amount))}{g.recipient ? `, ${g.recipient}` : ""}</span>
          {g.used ? <span className="text-muted">{t.giftUsed}</span> : <Link href={`/gift/${g.code}`} className="text-accent underline">{t.giftOpen}</Link>}</div>)}</div>}

      {plan && <div className="mt-10 grid items-start gap-10 lg:grid-cols-2">
        <div className="lg:sticky lg:top-24">
          <GiftCardFace style={style} amount={plan.credit} title={isTreat ? pick(lang, plan.name, plan.name_en) : null} to={recipient} lang={lang} />
          {message.trim() && <p className="mt-5 whitespace-pre-line text-center text-sm italic text-muted">{message.trim()}</p>}
        </div>
        <div className="grid gap-7">
          <div><div className="eyebrow">{t.giftStyle}</div>
            <div className="mt-3 flex flex-wrap gap-2">{GIFT_STYLES.map((s) => <button key={s} type="button" aria-pressed={style === s} onClick={() => setStyle(s)} className={chip(style === s)}>{t.giftStyles[s]}</button>)}</div></div>
          {!!amounts.length && <div><div className="eyebrow">{t.giftAmount}</div>
            <div className="mt-3 flex flex-wrap gap-2">{amounts.map((p) => <button key={p.id} type="button" aria-pressed={plan.id === p.id} onClick={() => setPlanId(p.id)} className={chip(plan.id === p.id)}>{eur(p.credit)}</button>)}</div></div>}
          {!!treats.length && <div><div className="eyebrow">{t.giftTreats}</div>
            <div className="mt-3 grid gap-2">{treats.map((p) => (
              <button key={p.id} type="button" aria-pressed={plan.id === p.id} onClick={() => setPlanId(p.id)} className={`flex items-start justify-between gap-4 rounded-2xl border p-4 text-left text-sm transition ${plan.id === p.id ? "border-accent bg-soft" : "border-line hover:border-accent"}`}>
                <span><span className="block font-medium">{pick(lang, p.name, p.name_en)}</span><span className="mt-1 block text-muted">{pick(lang, p.description ?? "", p.description_en)}</span></span>
                <span className="tabular-nums">{eur(p.price)}</span>
              </button>))}</div></div>}
          <label className="grid gap-2 text-sm"><span className="eyebrow">{t.giftTo}</span><input className="input" maxLength={40} value={recipient} onChange={(e) => setRecipient(e.target.value)} /></label>
          <label className="grid gap-2 text-sm"><span className="eyebrow">{t.giftMsg}</span><textarea className="input min-h-[5.5rem]" maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          {online
            ? <div><BuyButton plan={plan} online label={t.giftBuy(eur(plan.price))} gift={{ recipient, style, message }} /><p className="mt-3 text-sm text-muted">{t.giftHow}</p></div>
            : <p className="rounded-xl bg-soft p-4 text-sm">{t.giftTill}</p>}
        </div>
      </div>}

      <div className="card mt-12 max-w-md p-6"><div className="eyebrow">{t.giftHave}</div>
        <div className="mt-4">{ready && !me ? <Link href="/account" className="btn-ghost !px-4 !py-2">{t.signIn}</Link> : <GiftRedeem key={code} reload={reload} initial={code} />}</div></div>
    </div>
  );
}

// Buttons under a gift card opened from its link.
export function GiftActions({ code, used }: { code: string; used: boolean }) {
  const t = useClubT(); const [copied, setCopied] = useState(false);
  return (
    <div className="no-print mt-8 flex flex-wrap justify-center gap-3">
      {!used && <Link href="/book" className="btn-primary !px-5 !py-2.5">{t.giftBook}</Link>}
      {!used && <Link href={`/gift?code=${code}`} className="btn-ghost !px-4 !py-2">{t.giftAdd}</Link>}
      <button type="button" className="btn-ghost !px-4 !py-2" onClick={async () => { try { await navigator.clipboard.writeText(window.location.href.split("?")[0]); setCopied(true); } catch {} }}>{copied ? t.giftCopied : t.giftShare}</button>
      <button type="button" className="btn-ghost !px-4 !py-2" onClick={() => window.print()}>{t.giftPrint}</button>
    </div>
  );
}

// Small account link for the header.
export function AccountLink({ className = "" }: { className?: string }) {
  const t = useClubT(); const { ready, me } = useMember();
  // Signed out: one "Club" link to the club page. Signed in: the member's first name, to their card.
  return ready && me ? <Link href="/account" className={className}>{me.name.split(" ")[0] || t.account}</Link> : <Link href="/club" className={className}>{t.nav}</Link>;
}
