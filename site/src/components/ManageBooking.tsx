"use client";
import { deviceAction, deviceBookingsEnabled, visitsChanged } from "@/lib/deviceBookings";
import { isTeamDevice } from "@/lib/track";
import { SavedBookings } from "./SavedBookings";
import { BookingHelp } from "./BookingHelp";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelBooking, lookupBooking, type BookingInfo } from "@/lib/data";
import { fmtDay, fmtTime } from "@/lib/slots";
import { locale } from "@/lib/i18n";
import { useLang, useT } from "./Lang";

type B = BookingInfo;

export function ManageBooking({ phone = "", email="", address="", name="", wa=null, sms=false }: { phone?: string;email?:string;address?:string;name?:string;wa?:string|null;sms?:boolean }) {
  const p = useSearchParams();
  const lang = useLang(); const t = useT(); const m = t.manage;
  const id = p.get("id") ?? ""; const token = p.get("token") ?? "";
  const [epoch, refresh]=useState(0);
  useEffect(()=>{const update=()=>{if(!token && document.visibilityState==="visible")refresh(n=>n+1);};window.addEventListener("storage",update);window.addEventListener("pageshow",update);document.addEventListener("visibilitychange",update);return()=>{window.removeEventListener("storage",update);window.removeEventListener("pageshow",update);document.removeEventListener("visibilitychange",update);};},[token]);
  const [b, setB] = useState<B | null | undefined | "offline">(undefined);
  const noLink = !id || !token;
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  const [msg, setMsg] = useState(""); const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    let current = true;
    setB(undefined); setMsg("");
    if (!id || (!token && (!deviceBookingsEnabled||isTeamDevice()))) { setB(null); return; }
    (token ? lookupBooking(id, token) : deviceAction("detail",{id}).then(r=>r.booking||(r.error==="unavailable"?"offline" as const:null))).then((r) => { if (current) setB(r); });
    return () => { current = false; };
  }, [id, token,epoch]);
  async function cancel() {
    if (!b || b === "offline" || b.id !== id || cancelling) return;
    if (!window.confirm(m.cancelAsk(`${fmtDay(new Date(b.starts_at), locale(lang))} ${m.at} ${fmtTime(new Date(b.starts_at))}`))) return;
    setCancelling(true);
    const r = token ? await cancelBooking(b.id, token) : await deviceAction("cancel",{id:b.id});
    setCancelling(false);
    if (r.ok) { if (token) visitsChanged(); setB((x) => (x && x !== "offline" ? { ...x, status: "cancelled" } : x)); setMsg(m.cancelled); }
    else setMsg((t.errors as Record<string, string>)[r.error ?? ""] ?? m.cantCancel);
  }
  // A private link that is wrong, cut off or older than the appointment: say so, and help find the booking.
  const oldLink = p.get("link") === "old" || (!!token && b === null);
  if(deviceBookingsEnabled && ((!id && !token) || oldLink))return <SavedBookings {...{phone,email,address,name,wa,sms,oldLink}}/>;
  return (
    <div className="container-x max-w-xl py-16">
      <h1 className="title text-2xl sm:text-3xl">{m.title}</h1>
      {b === undefined && <p className="mt-6 text-muted">{m.loading}</p>}
      {b === null && (
        <>
          <p className="mt-6 text-muted">{noLink && !deviceBookingsEnabled ? m.noLink : m.notFound}</p>
          {deviceBookingsEnabled && <BookingHelp phone={phone} email={email}/>}
          <div className="mt-6 flex flex-wrap gap-3">
            {tel && <a href={tel} className="btn-primary">{m.call}{phone ? ` · ${phone}` : ""}</a>}
            <Link href="/book" className={tel ? "btn-ghost" : "btn-primary"}>{m.bookNew}</Link>
          </div>
        </>
      )}
      {b === "offline" && <div role="alert" className="mt-6"><p className="text-muted">{t.errors.offline}</p>
        <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={() => refresh((n) => n + 1)} className="btn-primary">{t.book.tryAgain}</button>{tel && <a href={tel} className="btn-ghost">{m.call}</a>}</div></div>}
      {b && b !== "offline" && (
        <div className="card mt-6 p-6">
          <div className="text-lg font-medium">{b.services}</div>
          <div className="mt-1 text-muted">{fmtDay(new Date(b.starts_at), locale(lang))} {m.at} {fmtTime(new Date(b.starts_at))} {m.with} {b.staff_name}</div>
          <div className="mt-3 chip">{m.status[b.status] ?? b.status}</div>
          {b.status === "confirmed" && new Date(b.starts_at) > new Date() && (
            <>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={token ? `/book?reschedule=${b.id}&token=${encodeURIComponent(token)}` : `/book?reschedule=${b.id}`} className="btn-primary">{m.change}</Link>
                <button onClick={cancel} disabled={cancelling} className="btn-ghost">{m.cancel}</button>
              </div>
              <p className="mt-4 text-sm text-muted">{m.changeServices}</p>
            </>
          )}
        </div>
      )}
      {msg && <p className="mt-4 rounded-xl bg-soft p-4 text-sm">{msg}</p>}
    </div>
  );
}
