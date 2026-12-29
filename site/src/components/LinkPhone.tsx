"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";

export const WA_NUMBER = (process.env.NEXT_PUBLIC_WA_NUMBER || "").replace(/\D/g, "");

// Links a WhatsApp phone to one person: the code works only from that number, and the assistant then knows who is writing.
export function LinkPhone({ staffId, name, onDone }: { staffId?: string; name?: string; onDone: () => void }) {
  const a = useA();
  const [phone, setPhone] = useState(""); const [code, setCode] = useState(""); const [sentFrom, setSentFrom] = useState(""); // the number the code was made for
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function newCode(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setErr(""); setBusy(true);
    const { data, error } = await sb()!.rpc("site_wa_link_code", { p_phone: phone, ...(staffId ? { p_staff: staffId } : {}) });
    setBusy(false);
    if (error?.message?.includes("bad_phone")) { setErr(a("Type the WhatsApp number with the country code, e.g. +30 69…")); return; }
    if (error || !data) { setErr(a("Couldn't make a code. Are you signed in as an admin?")); return; }
    setSentFrom(phone); setCode(String(data));
  }
  if (code) return (
    <div className="grid gap-2 rounded-xl border border-line p-4 text-sm">
      <p>{a("Send this code from {0} to {1} within 10 minutes. It works only from that number.", sentFrom, WA_NUMBER ? `+${WA_NUMBER}` : a("the salon's WhatsApp number"))}</p>
      {name && <p>{a("The assistant will know this phone as {0}.", name)}</p>}
      <p className="font-display text-3xl tracking-[0.3em]">{code}</p>
      {WA_NUMBER && <a className="btn-primary w-fit" href={`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(code)}`} target="_blank" rel="noreferrer">{a("Open WhatsApp")}</a>}
      <button type="button" onClick={() => { setCode(""); setPhone(""); onDone(); }} className="btn-ghost w-fit">{a("Done, refresh the list")}</button>
    </div>
  );
  return (
    <form onSubmit={newCode} className="grid gap-2 text-sm">
      <label className="grid gap-1.5 font-medium">{name ? a("{0}'s WhatsApp number", name) : a("WhatsApp number")}
        <input className="input" inputMode="tel" placeholder="+30 69…" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <button disabled={busy || phone.replace(/\D/g, "").length < 10} className="btn-ghost min-h-11 w-fit disabled:opacity-50">{a("Get a code")}</button>
      {err && <p role="alert" className="text-accent">{err}</p>}
    </form>
  );
}
