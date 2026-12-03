"use client";

import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";

// Admin > WhatsApp: link your phone to the salon's WhatsApp assistant with a one-time code,
// see which numbers are linked, and unlink one. Only admins see this tab.
const BOT = (process.env.NEXT_PUBLIC_WA_NUMBER || "").replace(/\D/g, "");

type Linked = { phone: string; staff_id: string; staff_name: string; linked_at: string };

export function WhatsAppAdmin() {
  const c = sb()!; const a = useA();
  const [rows, setRows] = useState<Linked[] | null>(null);
  const [code, setCode] = useState("");
  const [sentFrom, setSentFrom] = useState(""); // the number the code was made for
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    c.rpc("site_wa_admin_list").then(({ data, error }) => {
      if (error) { setErr(a("Couldn't load the linked numbers.")); return; } // keep what was shown
      setRows((data as Linked[]) ?? []);
    });
  }, [c]);
  useEffect(() => { load(); }, [load]);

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

  return (
    <div className="grid max-w-2xl gap-6 text-sm">
      <section className="card grid gap-3 p-6">
        <h2 className="font-display text-xl">{a("WhatsApp assistant")}</h2>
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
        {err && <p className="text-red-600">{err}</p>}
      </section>
      <section className="card grid gap-3 p-6">
        <h3 className="font-medium">{a("Linked numbers")}</h3>
        {rows === null ? <p className="text-muted">{err ? a("Couldn't load.") : a("Loading…")}</p> : rows.length === 0 ? <p className="text-muted">{a("None yet.")}</p> : (
          <ul className="grid gap-2">
            {rows.map((r) => (
              <li key={r.phone} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
                <span><span className="font-medium">+{r.phone}</span> <span className="text-muted">· {r.staff_name} · {new Date(r.linked_at).toLocaleDateString()}</span></span>
                <button onClick={() => remove(r.phone)} className="btn-ghost">{a("Unlink")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
