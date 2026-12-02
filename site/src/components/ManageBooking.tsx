"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelBooking } from "@/lib/data";
import { sb } from "@/lib/supabase";
import { fmtDay, fmtTime } from "@/lib/slots";

type B = { id: string; starts_at: string; status: string; staff_name: string; services: string };

export function ManageBooking() {
  const p = useSearchParams();
  const id = p.get("id") ?? ""; const token = p.get("token") ?? "";
  const [b, setB] = useState<B | null | undefined>(undefined);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const c = sb();
    let current = true;
    setB(undefined); setMsg("");
    if (!c || !id || !token) { setB(null); return; }
    c.rpc("site_lookup", { p_id: id, p_token: token }).then(({ data }) => { if (current) setB((Array.isArray(data) ? data[0] : data) ?? null); });
    return () => { current = false; };
  }, [id, token]);
  async function cancel() {
    if (!b || b.id !== id) return;
    const r = await cancelBooking(b.id, token);
    if (r.ok) { setB((x) => (x ? { ...x, status: "cancelled" } : x)); setMsg("Your booking is cancelled and the time is free for someone else. Hope to see you soon!"); }
    else setMsg(r.error ?? "Could not cancel.");
  }
  return (
    <div className="container-x max-w-xl py-16">
      <h1 className="font-display text-4xl">Your booking</h1>
      {b === undefined && <p className="mt-6 text-muted">Loading…</p>}
      {b === null && <p className="mt-6 text-muted">We couldn't find this booking. Use the link from your confirmation, or call the salon.</p>}
      {b && (
        <div className="card mt-6 p-6">
          <div className="text-lg font-medium">{b.services}</div>
          <div className="mt-1 text-muted">{fmtDay(new Date(b.starts_at))} at {fmtTime(new Date(b.starts_at))} with {b.staff_name}</div>
          <div className="mt-3 chip">{b.status}</div>
          {b.status === "confirmed" && new Date(b.starts_at) > new Date() && (
            <div className="mt-6 flex gap-3">
              <button onClick={cancel} className="btn-ghost">Cancel booking</button>
              <Link href="/book" className="btn-primary">Book another time</Link>
            </div>
          )}
        </div>
      )}
      {msg && <p className="mt-4 rounded-xl bg-soft p-4 text-sm">{msg}</p>}
    </div>
  );
}
