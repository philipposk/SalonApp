"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { clubDefaults, type ClubCfg, type Deal, type DealSlot, type Plan } from "@/lib/club";
import { eur } from "@/lib/money";
import { GiftCardFace, giftCodeText } from "./GiftCard";

// Admin screens for Emily Club: members (stamps, credit, gift cards), deals, and the club rules.

type Row = { id: string; name: string; phone: string; email: string; card_code: string; stamps: number; credit: number; birthday_now: boolean; sub_status: string | null; grp: string | null; joined: string };
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type GiftRow = { code: string; amount: number; title: string | null; style: string; buyer_name: string | null; recipient_name: string | null; redeemed_at: string | null; created_at: string };

// Gift cards at the till: choose the card, create it, then print it or send its link.
function GiftAdmin() {
  const c = sb()!;
  const [plans, setPlans] = useState<Plan[]>([]); const [rows, setRows] = useState<GiftRow[]>([]);
  const [f, setF] = useState({ what: "", amount: "30", buyer: "", recipient: "", style: "marble", message: "" });
  const [made, setMade] = useState(""); const [msg, setMsg] = useState(""); const [copied, setCopied] = useState("");
  const load = useCallback(async () => {
    const { data } = await c.from("site_gift_cards").select("code,amount,title,style,buyer_name,recipient_name,redeemed_at,created_at").order("created_at", { ascending: false }).limit(30);
    setRows((data ?? []) as GiftRow[]);
  }, [c]);
  useEffect(() => { load(); c.from("site_plans").select("*").eq("kind", "gift").eq("active", true).order("sort").then(({ data }) => setPlans((data ?? []) as Plan[])); }, [c, load]);
  const plan = plans.find((p) => p.id === f.what);
  const link = (code: string) => `${window.location.origin}/gift/${code}`;
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(link(code)); setCopied(code); } catch {} };
  async function sell(e: React.FormEvent) {
    e.preventDefault(); setMade(""); setMsg("");
    const { data, error } = await c.rpc("site_gift_sell", { p_amount: plan ? null : Number(f.amount), p_plan: plan?.id ?? null, p_buyer: f.buyer || null, p_recipient: f.recipient || null, p_style: f.style, p_message: f.message || null });
    if (error) setMsg("Couldn't create the gift card. The amount must be between 5 and 500."); else { setMade(String(data)); setF({ ...f, buyer: "", recipient: "", message: "" }); load(); }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={sell} className="card grid gap-3 p-5">
        <div className="font-medium">Sell a gift card at the till</div>
        <div className="mx-auto w-full max-w-xs"><GiftCardFace style={f.style} amount={plan ? Number(plan.credit) : Number(f.amount) || 0} title={plan?.description ? plan.name : null} to={f.recipient} lang="el" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-muted">Card<select className="input !py-2" value={f.style} onChange={set("style")}><option value="marble">Marble</option><option value="deep">Burgundy</option><option value="ribbon">Ribbon (December)</option><option value="note">With love</option></select></label>
          <label className="text-xs text-muted">Gift<select className="input !py-2" value={f.what} onChange={set("what")}><option value="">An amount I type</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.description ? `${p.name} (${eur(Number(p.price))})` : p.name}</option>)}</select></label>
          {!plan && <label className="text-xs text-muted">Amount €<input type="number" min={5} max={500} required className="input !py-2" value={f.amount} onChange={set("amount")} /></label>}
          <label className="text-xs text-muted">For<input className="input !py-2" maxLength={40} value={f.recipient} onChange={set("recipient")} /></label>
          <label className="text-xs text-muted">From<input className="input !py-2" maxLength={40} value={f.buyer} onChange={set("buyer")} /></label>
        </div>
        <label className="text-xs text-muted">A few words on the card page (optional)<textarea className="input !py-2" maxLength={200} value={f.message} onChange={set("message")} /></label>
        <button className="btn-primary justify-self-start !px-5 !py-2.5">Create the gift card{plan ? `, take ${eur(Number(plan.price))}` : f.amount ? `, take ${eur(Number(f.amount))}` : ""}</button>
        {msg && <p className="text-sm text-accent">{msg}</p>}
        {made && <div className="rounded-xl bg-soft p-4 text-sm">
          <div>Gift card ready. Code: <b className="tracking-[.2em]">{giftCodeText(made)}</b>. Valid for 12 months.</div>
          <div className="mt-3 flex flex-wrap gap-3"><a className="btn-ghost !px-4 !py-2" href={`/gift/${made}`} target="_blank" rel="noreferrer">Open and print</a><button type="button" className="btn-ghost !px-4 !py-2" onClick={() => copy(made)}>{copied === made ? "Link copied" : "Copy the link to send"}</button></div>
        </div>}
      </form>
      <div className="card p-5 text-sm">
        <div className="font-medium">Latest gift cards</div>
        {!rows.length && <p className="mt-3 text-muted">No gift cards yet.</p>}
        <ul className="mt-3 divide-y divide-line">{rows.map((g) => (
          <li key={g.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className={g.redeemed_at ? "text-muted" : ""}>{g.title ?? eur(Number(g.amount))}{g.recipient_name ? `, for ${g.recipient_name}` : ""}<span className="block text-xs text-muted">{giftCodeText(g.code)}, {new Date(g.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{g.buyer_name ? `, from ${g.buyer_name}` : ""}</span></span>
            {g.redeemed_at ? <span className="text-xs text-muted">used</span> : <span className="flex gap-3 text-xs"><a className="text-accent underline" href={`/gift/${g.code}`} target="_blank" rel="noreferrer">Open</a><button type="button" className="text-accent underline" onClick={() => copy(g.code)}>{copied === g.code ? "Copied" : "Copy link"}</button></span>}
          </li>))}</ul>
      </div>
    </div>
  );
}

export function MembersAdmin({ isAdmin }: { isAdmin: boolean }) {
  const c = sb()!;
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Row[] | null>(null); const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(async (term: string) => {
    const { data, error } = await c.rpc("site_staff_members", { p_q: term });
    setRows(error ? [] : ((data ?? []) as Row[])); if (error) setMsg("Couldn't load members.");
  }, [c]);
  useEffect(() => { load(""); c.from("site_plans").select("*").eq("kind", "topup").eq("active", true).order("sort").then(({ data }) => setPlans((data ?? []) as Plan[])); }, [c, load]);

  async function act(m: Row, action: string, extra: Record<string, unknown> = {}, done = "Saved.") {
    setMsg("");
    const { error } = await c.rpc("site_staff_ledger", { p_member: m.id, p_action: action, ...extra });
    setMsg(error ? (error.message.includes("not_enough") ? "Not enough balance on this card." : "Couldn't save. Please try again.") : `${m.name}: ${done}`);
    load(q);
  }
  function redeem(m: Row) {
    const v = Number((prompt(`Take how many euros off ${m.name}'s balance (${eur(Number(m.credit))} available)?`) ?? "").replace(",", "."));
    if (v > 0) act(m, "redeem", { p_amount: v }, `${eur(v)} taken from the balance.`);
  }
  function adjust(m: Row, kind: "credit" | "stamps") {
    const v = Number((prompt(kind === "credit" ? "Correction in euros (use a minus to remove):" : "Correction in stamps (use a minus to remove):") ?? "").replace(",", "."));
    const note = v ? prompt("Reason (kept in the history):") ?? "" : "";
    if (v) act(m, kind, { p_amount: v, p_note: note }, "corrected.");
  }
  return (
    <div className="grid gap-8">
      <div>
        <form onSubmit={(e) => { e.preventDefault(); load(q); }} className="flex max-w-xl gap-2">
          <input className="input" placeholder="Card code, phone, name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-primary">Find</button>
        </form>
        {msg && <p className="mt-3 text-sm text-accent">{msg}</p>}
        <div className="mt-5 grid gap-2">
          {!rows ? <p className="text-muted">Loading…</p> : !rows.length ? <p className="text-muted">No members found.</p> : rows.map((m) => (
            <div key={m.id} className="card grid gap-3 p-4 lg:grid-cols-[1.3fr_1fr_auto] lg:items-center">
              <div className="min-w-0">
                <div className="font-medium">{m.name} <span className="ml-2 text-sm tracking-widest text-muted">{m.card_code}</span></div>
                <div className="truncate text-sm text-muted">{m.phone}{m.phone && ", "}{m.email}</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  {m.birthday_now && <span className="chip !border-accent !text-accent">Birthday month: free design</span>}
                  {m.grp && <span className="chip">Group: {m.grp}</span>}
                  {m.sub_status && <span className="chip">Monthly plan: {m.sub_status}</span>}
                </div>
              </div>
              <div className="flex gap-6 text-sm"><div><div className="text-2xl font-light tabular-nums">{Number(m.stamps)}</div><div className="text-muted">stamps</div></div>
                <div><div className="text-2xl font-light tabular-nums">{eur(Number(m.credit))}</div><div className="text-muted">balance</div></div></div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button onClick={() => act(m, "stamp", {}, "stamp added.")} className="btn-ghost !px-4 !py-2">+ Stamp</button>
                <button onClick={() => redeem(m)} disabled={Number(m.credit) <= 0} className="btn-ghost !px-4 !py-2">Use balance</button>
                <select className="input !w-auto !py-2 text-sm" value="" onChange={(e) => { const p = plans.find((x) => x.id === e.target.value); if (p && confirm(`${m.name} paid ${eur(Number(p.price))} at the till? This adds ${eur(Number(p.credit))} to the card.`)) act(m, "topup", { p_plan: p.id }, `${eur(Number(p.credit))} added.`); }}>
                  <option value="">Sell prepaid card…</option>{plans.map((p) => <option key={p.id} value={p.id}>{eur(Number(p.price))} gives {eur(Number(p.credit))}</option>)}
                </select>
                {isAdmin && <><button onClick={() => adjust(m, "credit")} className="text-muted hover:text-ink">Fix balance</button><button onClick={() => adjust(m, "stamps")} className="text-muted hover:text-ink">Fix stamps</button></>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <GiftAdmin />
    </div>
  );
}

export function DealsAdmin() {
  const c = sb()!;
  const [rows, setRows] = useState<Deal[]>([]); const [err, setErr] = useState("");
  const load = useCallback(async () => { const { data } = await c.from("site_deals").select("*").order("sort"); setRows((data ?? []) as Deal[]); }, [c]);
  useEffect(() => { load(); }, [load]);
  async function patch(id: string, p: Partial<Deal>) { const { error } = await c.from("site_deals").update(p).eq("id", id); setErr(error ? "Couldn't save. Please check the values." : ""); load(); }
  async function add() { await c.from("site_deals").insert({ title: "Νέα προσφορά", title_en: "New deal", percent: 10, active: false, sort: rows.length + 1 }); load(); }
  async function remove(id: string) { if (confirm("Delete this deal?")) { await c.from("site_deals").delete().eq("id", id); load(); } }
  return (
    <div className="grid gap-3">
      <p className="max-w-2xl text-sm text-muted">The best matching deal is taken off automatically when a booking is made. One deal per visit. Leave days empty for every day, and times empty for all day.</p>
      {err && <p className="text-sm text-accent">{err}</p>}
      {rows.map((d) => (
        <div key={d.id} className={`card grid gap-3 p-4 ${d.active ? "" : "opacity-60"}`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input !py-2 font-medium" aria-label="Title (Greek)" defaultValue={d.title} onBlur={(e) => patch(d.id, { title: e.target.value })} />
            <input className="input !py-2" aria-label="Title (English)" placeholder="Title in English" defaultValue={d.title_en ?? ""} onBlur={(e) => patch(d.id, { title_en: e.target.value || null })} />
            <input className="input !py-2 text-sm" aria-label="Text (Greek)" placeholder="Text in Greek" defaultValue={d.body} onBlur={(e) => patch(d.id, { body: e.target.value })} />
            <input className="input !py-2 text-sm" aria-label="Text (English)" placeholder="Text in English" defaultValue={d.body_en ?? ""} onBlur={(e) => patch(d.id, { body_en: e.target.value || null })} />
          </div>
          <div className="flex flex-wrap items-end gap-4 text-xs text-muted">
            <label>% off<input type="number" min={1} max={90} className="input !w-20 !py-2" defaultValue={d.percent} onBlur={(e) => patch(d.id, { percent: Number(e.target.value) })} /></label>
            <div className="flex gap-1">{DAY.map((n, i) => { const on = d.days.includes(i); return <button key={n} onClick={() => patch(d.id, { days: on ? d.days.filter((x) => x !== i) : [...d.days, i].sort() })} className={`rounded-full border px-2.5 py-1.5 ${on ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>{n}</button>; })}</div>
            <label>From<input type="time" className="input !w-28 !py-2" defaultValue={d.from_time?.slice(0, 5) ?? ""} onBlur={(e) => patch(d.id, { from_time: e.target.value || null })} /></label>
            <label>Until<input type="time" className="input !w-28 !py-2" defaultValue={d.to_time?.slice(0, 5) ?? ""} onBlur={(e) => patch(d.id, { to_time: e.target.value || null })} /></label>
            <label>First day<input type="date" className="input !w-40 !py-2" defaultValue={d.valid_from ?? ""} onBlur={(e) => patch(d.id, { valid_from: e.target.value || null })} /></label>
            <label>Last day<input type="date" className="input !w-40 !py-2" defaultValue={d.valid_to ?? ""} onBlur={(e) => patch(d.id, { valid_to: e.target.value || null })} /></label>
          </div>
          <DealSlots slots={d.slots ?? []} onChange={(slots) => patch(d.id, { slots })} />
          <div className="flex flex-wrap items-center gap-5 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={d.members_only} onChange={(e) => patch(d.id, { members_only: e.target.checked })} />Members only</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={d.group_min > 1} onChange={(e) => patch(d.id, { group_min: e.target.checked ? 2 : 1, members_only: e.target.checked ? true : d.members_only })} />Needs 2 people of a group on the same day</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={d.active} onChange={(e) => patch(d.id, { active: e.target.checked })} />Shown</label>
            <button onClick={() => remove(d.id)} className="text-muted hover:text-ink">Delete</button>
          </div>
        </div>
      ))}
      <button onClick={add} className="btn-ghost justify-self-start">+ Add deal</button>
    </div>
  );
}

// Marked times: the deal only applies inside these. Clients see a small "-10%" on those times when booking that day.
const athensToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const slotLabel = (x: DealSlot) => `${new Date(x.d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}, ${x.f} to ${x.t}`;
function DealSlots({ slots, onChange }: { slots: DealSlot[]; onChange: (s: DealSlot[]) => void }) {
  const today = athensToday();
  const [n, setN] = useState<DealSlot>({ d: today, f: "10:00", t: "12:00" });
  const upcoming = slots.filter((x) => x.d >= today).sort((a, b) => (a.d + a.f).localeCompare(b.d + b.f));
  const save = (list: DealSlot[]) => onChange(list.filter((x) => x.d >= today).sort((a, b) => (a.d + a.f).localeCompare(b.d + b.f)));
  function repeatWeek() {
    if (!upcoming.length) return;
    const last = upcoming[upcoming.length - 1].d; const from = addDays(last, -6);
    const next = upcoming.filter((x) => x.d >= from).map((x) => ({ ...x, d: addDays(x.d, 7) }));
    save([...upcoming, ...next.filter((x) => !upcoming.some((y) => y.d === x.d && y.f === x.f))]);
  }
  return (
    <div className="grid gap-2 rounded-xl bg-soft p-3 text-sm">
      <div className="text-xs text-muted">Marked times. When any are set, the deal applies only then and the days and times above are ignored.</div>
      {upcoming.length > 0 && <div className="flex flex-wrap gap-2">{upcoming.map((x) => (
        <span key={x.d + x.f} className="chip">{slotLabel(x)}<button aria-label="Remove" onClick={() => save(upcoming.filter((y) => y !== x))} className="ml-2 text-muted hover:text-ink">×</button></span>
      ))}</div>}
      <div className="flex flex-wrap items-end gap-2 text-xs text-muted">
        <label>Day<input type="date" min={today} className="input !w-40 !py-2" value={n.d} onChange={(e) => setN({ ...n, d: e.target.value })} /></label>
        <label>From<input type="time" step={900} className="input !w-28 !py-2" value={n.f} onChange={(e) => setN({ ...n, f: e.target.value })} /></label>
        <label>Until<input type="time" step={900} className="input !w-28 !py-2" value={n.t} onChange={(e) => setN({ ...n, t: e.target.value })} /></label>
        <button disabled={!n.d || n.t <= n.f} onClick={() => save([...upcoming, n])} className="btn-ghost !px-4 !py-2 text-sm">+ Mark</button>
        {upcoming.length > 0 && <button onClick={repeatWeek} className="!py-2 text-sm text-accent underline underline-offset-4">Repeat last week</button>}
      </div>
    </div>
  );
}

export function ClubSettingsAdmin() {
  const c = sb()!;
  const [cfg, setCfg] = useState<ClubCfg | null>(null); const [plans, setPlans] = useState<Plan[]>([]); const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const [{ data: s }, { data: p }] = await Promise.all([c.from("site_settings").select("data").eq("id", 1).single(), c.from("site_plans").select("*").order("sort")]);
    setCfg({ ...clubDefaults, ...((s?.data as { club?: Partial<ClubCfg> })?.club ?? {}) }); setPlans((p ?? []) as Plan[]);
  }, [c]);
  useEffect(() => { load(); }, [load]);
  if (!cfg) return <p className="text-muted">Loading…</p>;
  async function save() {
    setMsg("");
    // Merge onto the latest stored copy so the other salon settings are kept.
    const { data: cur, error } = await c.from("site_settings").select("data").eq("id", 1).single();
    if (error || !cur) { setMsg("Couldn't save. Please try again."); return; }
    const { error: e2 } = await c.from("site_settings").update({ data: { ...(cur.data as object), club: cfg } }).eq("id", 1);
    setMsg(e2 ? "Couldn't save. Please try again." : "Saved. The site updates within a minute.");
  }
  async function patchPlan(id: string, p: Partial<Plan>) { const { error } = await c.from("site_plans").update(p).eq("id", id); setMsg(error ? "Couldn't save the price." : ""); load(); }
  const num = (k: keyof ClubCfg, label: string) => (
    <label className="grid gap-1.5 text-sm font-medium">{label}<input type="number" min={0} className="input" value={Number(cfg[k])} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} /></label>
  );
  const flag = (k: keyof ClubCfg, label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(cfg[k])} onChange={(e) => setCfg({ ...cfg, [k]: e.target.checked })} />{label}</label>
  );
  return (
    <div className="grid max-w-3xl gap-8">
      <div className="grid gap-4">
        <div className="font-display text-xl">Rules</div>
        <div className="grid gap-3">{flag("enabled", "Emily Club is on (sign-in, stamp card, deals)")}{flag("birthday", "Birthday treat")}{flag("prepaid", "Prepaid card")}{flag("gift", "Gift cards")}{flag("subscription", "Monthly plan")}{flag("online", "Take card payments online (needs Stripe set up)")}</div>
        <div className="grid gap-4 sm:grid-cols-3">{num("stamp_min", "Smallest visit that earns a stamp (€)")}{num("stamps_needed", "Stamps for a reward")}{num("stamp_reward", "Reward (€ off)")}{num("referral", "Bring a friend (€ each, 0 = off)")}{num("circle_max", "People in a group")}</div>
        <button onClick={save} className="btn-primary justify-self-start">Save</button>
        {msg && <p className="text-sm text-accent">{msg}</p>}
      </div>
      <div className="grid gap-3">
        <div className="font-display text-xl">Prices</div>
        <p className="text-sm text-muted">What the client pays, and what they get to spend. For the monthly plan both are per month.</p>
        {plans.map((p) => (
          <div key={p.id} className={`card grid gap-3 p-4 sm:grid-cols-[1.4fr_110px_110px_auto] sm:items-center ${p.active ? "" : "opacity-60"}`}>
            <div><input className="input !py-2 font-medium" defaultValue={p.name} onBlur={(e) => patchPlan(p.id, { name: e.target.value })} /><div className="mt-1 text-xs text-muted">{p.kind === "topup" ? "Prepaid card" : p.kind === "gift" ? (p.description ? "Gift treat" : "Gift card") : "Monthly plan"}</div></div>
            <label className="text-xs text-muted">Pays €<input type="number" min={1} className="input !py-2" defaultValue={Number(p.price)} onBlur={(e) => patchPlan(p.id, { price: Number(e.target.value) })} /></label>
            <label className="text-xs text-muted">Gets €<input type="number" min={1} className="input !py-2" defaultValue={Number(p.credit)} onBlur={(e) => patchPlan(p.id, { credit: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={p.active} onChange={(e) => patchPlan(p.id, { active: e.target.checked })} />Shown</label>
          </div>
        ))}
      </div>
    </div>
  );
}
