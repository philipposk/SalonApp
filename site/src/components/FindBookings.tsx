"use client";
import { useEffect, useRef, useState } from "react";
import { deviceAction, type AccessResponse } from "@/lib/deviceBookings";
import { fmtDay, fmtTime } from "@/lib/slots";
import { locale } from "@/lib/i18n";
import { sb } from "@/lib/supabase";
import { WhatsAppIcon } from "./Icons";
import { useLang } from "./Lang";
import { isTeamDevice } from "@/lib/track";

// Appointments made on another device or by phone: a private link from the salon's WhatsApp (#k=... in the
// address, which browsers never send to a server), a code to the email on the booking, or, for those who gave
// only a phone, the same kind of link by SMS (while the salon has SMS on).
// The link opens on a tap, not by itself, so a program that only previews links can't use it up.
type Past = NonNullable<AccessResponse["past"]>;
export function FindBookings({ wa, sms = false, onFound }: { wa: string | null; sms?: boolean; onFound: () => void }) {
  const lang = useLang(), el = lang === "el";
  const [key, setKey] = useState(""), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const [email, setEmail] = useState(""), [sentTo, setSentTo] = useState(""), [code, setCode] = useState("");
  const [phone, setPhone] = useState(""), [bySms, setBySms] = useState(false);
  const [past, setPast] = useState<Past | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    const read = () => {
      const k = /^#k=([0-9a-f]{32})$/.exec(window.location.hash)?.[1];
      if (!k) return;
      setKey(k); setPast(null); setMsg("");
      window.history.replaceState(window.history.state, "", window.location.pathname); // not kept in the address or history
    };
    read(); window.addEventListener("hashchange", read);
    return () => { live.current = false; window.removeEventListener("hashchange", read); };
  }, []);

  const errors: Record<string, string> = {
    expired: el ? "Αυτός ο σύνδεσμος έχει λήξει ή έχει ήδη ανοίξει. Ζητήστε νέο." : "This link has expired or was already opened. Ask for a new one.",
    bad_code: el ? "Ο κωδικός δεν είναι σωστός ή έχει λήξει." : "That code is wrong or has expired.",
    too_many: el ? "Πολλές προσπάθειες. Δοκιμάστε ξανά αργότερα." : "Too many tries. Please try again later.",
    bad_phone: el ? "Γράψτε ένα ελληνικό κινητό που αρχίζει από 69." : "Enter a Greek mobile number that starts with 69.",
    send: el ? "Δεν μπορέσαμε να στείλουμε τον κωδικό. Δοκιμάστε ξανά σε ένα λεπτό." : "We couldn't send the code. Please try again in a minute.",
  };
  async function find(action: string, fields: Record<string, unknown>) {
    if (isTeamDevice()) { onFound(); return; } // never save a client's appointments on the salon's own devices
    if (busy) return;
    setBusy(true); setMsg("");
    const r = await deviceAction(action, fields);
    if (!live.current) return;
    setBusy(false);
    if (!r.ok) {
      setMsg(errors[r.error ?? ""] ?? (el ? "Κάτι πήγε στραβά. Δοκιμάστε ξανά." : "Something went wrong. Please try again."));
      if (r.error === "expired") setKey("");
      return;
    }
    setKey(""); setOpen(false); setSentTo(""); setCode(""); setPast(r.past ?? []);
    if (!r.items?.length) setMsg(el ? "Δεν βρέθηκε επερχόμενο ραντεβού με αυτά τα στοιχεία." : "No upcoming appointment was found with these details.");
    onFound();
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const c = sb(), to = email.trim().toLowerCase();
    if (!c || busy) return;
    setBusy(true); setMsg("");
    // The same for every address, so it never tells whether there is a booking.
    const { error } = await c.auth.signInWithOtp({ email: to, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setMsg(errors.send); else { setSentTo(to); setCode(""); }
  }

  async function text(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg("");
    const r = await deviceAction("sms", { phone });
    if (!live.current) return;
    setBusy(false);
    if (r.ok) setBySms(false);
    setMsg(r.ok ? (el ? "Αν υπάρχει επερχόμενο ραντεβού με αυτό το κινητό και χωρίς email, σας στείλαμε σύνδεσμο με SMS. Ισχύει για 30 λεπτά. Αν δώσατε email, βρείτε το με email." : "If there is an upcoming appointment with this mobile and no email, we sent you a link by SMS. It works for 30 minutes. If you gave an email, find it by email.")
      : errors[r.error ?? ""] ?? (el ? "Κάτι πήγε στραβά. Δοκιμάστε ξανά." : "Something went wrong. Please try again."));
  }

  const when = (s: string) => `${fmtDay(new Date(s), locale(lang))} · ${fmtTime(new Date(s))}`;
  return (
    <>
      {key && (
        <section className="card mt-6 p-5">
          <p>{el ? "Ο σύνδεσμός σας είναι έτοιμος. Τα ραντεβού θα αποθηκευτούν σε αυτή τη συσκευή, γι' αυτό ανοίξτε τον μόνο στη δική σας." : "Your link is ready. Your appointments will be saved on this device, so open it only on your own."}</p>
          <button onClick={() => find("open", { key })} disabled={busy} className="btn-primary mt-4">{el ? "Δείτε τα ραντεβού μου" : "Show my appointments"}</button>
        </section>
      )}
      {past && past.length > 0 && (
        <section className="mt-8"><h2 className="font-medium">{el ? "Προηγούμενα ραντεβού" : "Past appointments"}</h2>
          <ul className="mt-2 text-sm text-muted">{past.map((p) => <li key={p.starts_at + p.services} className="border-b border-line py-2">{when(p.starts_at)} · {p.services} · {p.staff_name}</li>)}</ul>
        </section>
      )}
      {msg && <p role="status" className="mt-4">{msg}</p>}
      {!key && (
        <section className="card mt-6 p-5">
          <h2 className="font-medium">{el ? "Κλείσατε από άλλη συσκευή ή με άλλο τρόπο;" : "Booked on another device or another way?"}</h2>
          {bySms ? (
            <form onSubmit={text} className="mt-3 grid gap-3">
              <label className="grid gap-1.5 text-sm">{el ? "Το κινητό που δώσατε στο ραντεβού" : "The mobile you gave when booking"}
                <input className="input" type="tel" required autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
              <div className="flex flex-wrap gap-3"><button disabled={busy} className="btn-primary">{el ? "Στείλτε μου σύνδεσμο" : "Send me a link"}</button>
                <button type="button" onClick={() => { setBySms(false); setMsg(""); }} className="btn-ghost">{el ? "Πίσω" : "Back"}</button></div>
            </form>
          ) : !open ? (
            <div className="mt-3 flex flex-wrap gap-3">
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost inline-flex items-center gap-2"><WhatsAppIcon className="h-5 w-5" />{el ? "Βρείτε τα με WhatsApp" : "Find them with WhatsApp"}</a>}
              <button onClick={() => { setOpen(true); setMsg(""); }} className="btn-ghost">{el ? "Βρείτε τα με email" : "Find them by email"}</button>
              {sms && <button onClick={() => { setBySms(true); setMsg(""); }} className="btn-ghost">{el ? "Δεν έδωσα email: με SMS" : "I gave no email: by SMS"}</button>}
            </div>
          ) : !sentTo ? (
            <form onSubmit={send} className="mt-3 grid gap-3">
              <label className="grid gap-1.5 text-sm">{el ? "Το email που δώσατε στο ραντεβού" : "The email you gave when booking"}
                <input className="input" type="email" required autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <button disabled={busy} className="btn-primary w-fit">{el ? "Στείλτε μου κωδικό" : "Send me a code"}</button>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void find("code", { email: sentTo, code: code.replace(/\s/g, "") }); }} className="mt-3 grid gap-3">
              <label className="grid gap-1.5 text-sm">{el ? `Στείλαμε έναν κωδικό στο ${sentTo}. Γράψτε τον εδώ:` : `We sent a code to ${sentTo}. Type it here:`}
                <input className="input" inputMode="numeric" autoComplete="one-time-code" required maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <div className="flex flex-wrap gap-3"><button disabled={busy || code.replace(/\s/g, "").length < 6} className="btn-primary">{el ? "Δείτε τα ραντεβού μου" : "Show my appointments"}</button>
                <button type="button" onClick={() => { setSentTo(""); setMsg(""); }} className="btn-ghost">{el ? "Άλλο email" : "Different email"}</button></div>
            </form>
          )}
        </section>
      )}
    </>
  );
}
