"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelBooking, lookupBooking, type BookingInfo } from "@/lib/data";
import { fmtDay, fmtTime } from "@/lib/slots";
import { locale } from "@/lib/i18n";
import { useLang, useT } from "./Lang";

type B = BookingInfo;

export function ManageBooking({ phone = "" }: { phone?: string }) {
  const p = useSearchParams();
  const lang = useLang(); const t = useT(); const m = t.manage;
  const id = p.get("id") ?? ""; const token = p.get("token") ?? "";
  const [b, setB] = useState<B | null | undefined>(undefined);
  const noLink = !id || !token;
  const tel = phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "";
  const [msg, setMsg] = useState(""); const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    let current = true;
    setB(undefined); setMsg("");
    if (!id || !token) { setB(null); return; }
    lookupBooking(id, token).then((r) => { if (current) setB(r); });
    return () => { current = false; };
  }, [id, token]);
  async function cancel() {
    if (!b || b.id !== id || cancelling) return;
    if (!window.confirm(m.cancelAsk(`${fmtDay(new Date(b.starts_at), locale(lang))} ${m.at} ${fmtTime(new Date(b.starts_at))}`))) return;
    setCancelling(true);
    const r = await cancelBooking(b.id, token);
    setCancelling(false);
    if (r.ok) { setB((x) => (x ? { ...x, status: "cancelled" } : x)); setMsg(m.cancelled); }
    else setMsg((t.errors as Record<string, string>)[r.error ?? ""] ?? m.cantCancel);
  }
  return (
    <div className="container-x max-w-xl py-16">
      <h1 className="title text-2xl sm:text-3xl">{m.title}</h1>
      {b === undefined && <p className="mt-6 text-muted">{m.loading}</p>}
      {b === null && (
        <>
          <p className="mt-6 text-muted">{noLink ? m.noLink : m.notFound}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {tel && <a href={tel} className="btn-primary">{m.call}{phone ? ` · ${phone}` : ""}</a>}
            <Link href="/book" className={tel ? "btn-ghost" : "btn-primary"}>{m.bookNew}</Link>
          </div>
        </>
      )}
      {b && (
        <div className="card mt-6 p-6">
          <div className="text-lg font-medium">{b.services}</div>
          <div className="mt-1 text-muted">{fmtDay(new Date(b.starts_at), locale(lang))} {m.at} {fmtTime(new Date(b.starts_at))} {m.with} {b.staff_name}</div>
          <div className="mt-3 chip">{m.status[b.status] ?? b.status}</div>
          {b.status === "confirmed" && new Date(b.starts_at) > new Date() && (
            <>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={`/book?reschedule=${b.id}&token=${encodeURIComponent(token)}`} className="btn-primary">{m.change}</Link>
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
