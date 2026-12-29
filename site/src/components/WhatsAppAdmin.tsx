"use client";

import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import { WhatsAppChats, type Desk } from "./WhatsAppChats";

// Admin > WhatsApp. Two switches (the team's assistant, the clients' assistant), the clients' chats,
// and which phones are linked to the team's assistant. Only admins see this tab.
const BOT = (process.env.NEXT_PUBLIC_WA_NUMBER || "").replace(/\D/g, "");

type Linked = { phone: string; staff_id: string; staff_name: string; linked_at: string };

type Missed = { id: number; kind: string; name: string; phone: string; starts_at: string }; // a booking message that didn't arrive

export function WhatsAppAdmin() {
  const c = sb()!; const a = useA();
  const [rows, setRows] = useState<Linked[] | null>(null);
  const [code, setCode] = useState("");
  const [sentFrom, setSentFrom] = useState(""); // the number the code was made for
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [on, setOn] = useState<{ team: boolean; clients: boolean; bookings: boolean; sms: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [missed, setMissed] = useState<Missed[]>([]);
  const load = useCallback(() => {
    c.rpc("site_wa_admin_list").then(({ data, error }) => {
      if (error) { setErr(a("Couldn't load the linked numbers.")); return; } // keep what was shown
      setRows((data as Linked[]) ?? []);
    });
  }, [c]);
  const loadDesk = useCallback(async () => {
    const { data } = await c.rpc("site_wa_desk");
    if (data) setDesk(data as Desk); // a bad connection keeps what was shown
  }, [c]);
  const loadMissed = useCallback(async () => {
    const { data } = await c.rpc("site_wa_notify_failed");
    if (data) setMissed(data as Missed[]);
  }, [c]);
  useEffect(() => {
    load(); void loadDesk(); void loadMissed();
    c.from("site_settings").select("data").eq("id", 1).single().then(({ data }) => {
      const w = (data?.data as { whatsapp?: { team?: boolean; clients?: boolean; bookings?: boolean; sms?: boolean } } | undefined)?.whatsapp;
      if (data) setOn({ team: w?.team !== false, clients: w?.clients === true, bookings: w?.bookings === true, sms: w?.sms === true });
    });
    const id = setInterval(() => { if (document.visibilityState === "visible") { void loadDesk(); void loadMissed(); } }, 20_000);
    return () => clearInterval(id);
  }, [c, load, loadDesk, loadMissed]);

  const flip = async (who: "team" | "clients" | "bookings" | "sms") => {
    if (!on || saving) return;
    const next = !on[who];
    if (who === "clients" && !confirm(next ? a("Open the assistant to clients? Anyone who writes to the salon's WhatsApp gets an answer, and the WhatsApp buttons show on the website.") : a("Close it for clients? They will get no answer on WhatsApp, and the buttons on the website are hidden."))) return;
    if (who === "bookings" && next && !confirm(a("Turn on booking messages? Clients who book online without an email get them on WhatsApp. Meta charges about 2 cents for each one."))) return;
    if (who === "sms" && next && !confirm(a("Turn on SMS? It goes only to clients with no email and no WhatsApp, and costs about 5 cents each from the BudgetSMS credit."))) return;
    setErr(""); setSaving(true);
    try {
      await updateSiteSettings(c, (d) => ({ ...d, whatsapp: { ...((d.whatsapp as object | undefined) ?? {}), [who]: next } }));
      setOn({ ...on, [who]: next });
    } catch { setErr(a("Couldn't save. Please try again.")); }
    setSaving(false);
  };
  const setTester = async (phone: string, add: boolean) => {
    setErr("");
    const { error } = await c.rpc("site_wa_tester_set", { p_phone: phone, p_on: add });
    if (error) setErr(error.message.includes("bad_phone") ? a("Type your WhatsApp number with the country code, e.g. +30 69…") : a("Couldn't save. Please try again."));
    else { setTestPhone(""); await loadDesk(); }
  };

  const newCode = async () => {
    if (busy) return;
    setErr(""); setBusy(true);
    const asked = phone;
    const { data, error } = await c.rpc("site_wa_link_code", { p_phone: asked });
    setBusy(false);
    if (error?.message?.includes("bad_phone")) { setErr(a("Type your WhatsApp number with the country code, e.g. +30 69…")); return; }
    if (error || !data) { setErr(a("Couldn't make a code. Are you signed in as an admin?")); return; }
    setSentFrom(asked); setCode(String(data));
  };
  const remove = async (phone: string) => {
    if (!confirm(a("Unlink +{0}? It will stop getting answers.", phone))) return;
    const { error } = await c.rpc("site_wa_admin_remove", { p_phone: phone });
    if (error) setErr(a("Couldn't unlink it.")); else load();
  };

  const testers = desk?.testers ?? [];
  const linked = new Set((rows ?? []).map((r) => r.phone));
  return (
    <div className="grid max-w-2xl gap-6 text-sm">
      <section className="card grid gap-2 p-6" aria-busy={saving}>
        <h2 className="font-display text-xl">{a("Who can use the assistant")}</h2>
        <Switch on={!!on?.team} disabled={!on || saving} onClick={() => flip("team")} title={a("Team")} text={a("Phones linked below can ask about bookings, clients and revenue.")} />
        <Switch on={!!on?.clients} disabled={!on || saving} onClick={() => flip("clients")} title={a("Clients")} text={on?.clients
          ? a("On: anyone who writes to the salon's WhatsApp can ask, book, move or cancel their own appointments. They never see anything else.")
          : a("Off: clients get no answer on WhatsApp. Only the test numbers below do.")} />
        {err && <p role="alert" className="text-red-600">{err}</p>}
      </section>
      <section className="card grid gap-2 p-6" aria-busy={saving}>
        <h2 className="font-display text-xl">{a("Booking messages to clients")}</h2>
        <Switch on={!!on?.bookings} disabled={!on || saving} onClick={() => flip("bookings")} title={a("Send on WhatsApp too")} text={on?.bookings
          ? a("On: clients who book online get a confirmation, any change and a reminder the day before, with a link to change or cancel. One message each time: by email if they gave one, otherwise on WhatsApp.")
          : a("Off: only clients who gave an email get a confirmation and reminders. Before turning this on, Meta needs a payment card and must approve the texts.")} />
        <Switch on={!!on?.sms} disabled={!on?.bookings || saving} onClick={() => flip("sms")} title={a("SMS if they have no WhatsApp")} text={a("Only for clients with no email whose phone can't get WhatsApp. About 5 cents each; it needs credit in the BudgetSMS account.")} />
        {missed.length > 0 && <>
          <h3 className="mt-2 font-medium">{a("Didn't get their message. Call them:")}</h3>
          <ul className="grid gap-2">{missed.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
              <span><span className="font-medium">{m.name}</span> <span className="text-muted">· {new Date(m.starts_at).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}{m.kind === "cancelled" ? ` · ${a("Cancelled")}` : ""}</span></span>
              <a className="btn-ghost min-h-11 shrink-0" href={`tel:+${m.phone}`}>{a("Call")}</a>
            </li>))}</ul>
        </>}
      </section>
      <WhatsAppChats desk={desk} reload={loadDesk} />
      <section className="card grid gap-3 p-6">
        <h2 className="font-display text-xl">{a("Try it as a client")}</h2>
        <p className="text-muted">{a("These numbers talk to the clients' assistant even while it is off for everyone else. Bookings they make are real, so cancel them afterwards.")}</p>
        {testers.map((p) => (
          <div key={p} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
            <span className="font-medium">+{p}</span><button onClick={() => setTester(p, false)} className="btn-ghost min-h-11">{linked.has(p) ? a("Back to the team's assistant") : a("Remove")}</button>
          </div>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); void setTester(testPhone, true); }} className="flex flex-wrap gap-2">
          <input className="input min-w-0 flex-1" inputMode="tel" aria-label={a("Test number")} placeholder="+30 69…" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
          <button disabled={testPhone.replace(/\D/g, "").length < 10} className="btn-ghost min-h-11 disabled:opacity-50">{a("Add test number")}</button>
        </form>
        {testers.length > 0 && BOT && <a className="btn-primary w-fit" href={`https://wa.me/${BOT}`} target="_blank" rel="noreferrer">{a("Open WhatsApp")}</a>}
      </section>
      <section className="card grid gap-3 p-6">
        <h2 className="font-display text-xl">{a("Link a team phone")}</h2>
        <p className="text-muted">
          {a("Ask about bookings, the schedule, clients, Emily Club, revenue and the shop from WhatsApp, in Greek or English. It only answers numbers linked here. It reads the data; to cancel a booking, mark a no-show or change stock it asks you to press Yes first.")}
        </p>
        {!code ? (
          <div className="grid gap-2">
            <label className="grid gap-1.5 font-medium">{a("Your WhatsApp number")}
              <input className="input" inputMode="tel" placeholder="+30 69…" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            <button onClick={newCode} disabled={busy || phone.replace(/\D/g, "").length < 10} className="btn-primary w-fit disabled:opacity-50">{a("Link my phone")}</button>
          </div>
        ) : (
          <div className="grid gap-2 rounded-xl border border-line p-4">
            <p>{a("Send this code from {0} to {1} within 10 minutes. It works only from that number.", sentFrom, BOT ? `+${BOT}` : a("the salon's WhatsApp number"))}</p>
            <p className="font-display text-3xl tracking-[0.3em]">{code}</p>
            {BOT && <a className="btn-primary w-fit" href={`https://wa.me/${BOT}?text=${encodeURIComponent(code)}`} target="_blank" rel="noreferrer">{a("Open WhatsApp")}</a>}
            <button onClick={() => { setCode(""); load(); }} className="btn-ghost w-fit">{a("Done, refresh the list")}</button>
          </div>
        )}
      </section>
      <section className="card grid gap-3 p-6">
        <h3 className="font-medium">{a("Linked numbers")}</h3>
        {rows === null ? <p className="text-muted">{err ? a("Couldn't load.") : a("Loading…")}</p> : rows.length === 0 ? <p className="text-muted">{a("None yet.")}</p> : (
          <ul className="grid gap-2">
            {rows.map((r) => (
              <li key={r.phone} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
                <span><span className="font-medium">+{r.phone}</span> <span className="text-muted">· {r.staff_name} · {new Date(r.linked_at).toLocaleDateString()}</span></span>
                <span className="flex gap-2">
                  {!testers.includes(r.phone) && <button onClick={() => setTester("+" + r.phone, true)} className="btn-ghost min-h-11">{a("Try as a client")}</button>}
                  <button onClick={() => remove(r.phone)} className="btn-ghost min-h-11">{a("Unlink")}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function Switch({ on, disabled, onClick, title, text }: { on: boolean; disabled: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className="flex min-h-12 items-center justify-between gap-4 rounded-xl py-2 text-left disabled:opacity-60">
      <span><span className="block text-base font-medium">{title}</span><span className="mt-1 block text-muted">{text}</span></span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-line"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
