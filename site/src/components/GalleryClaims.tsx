"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readGalleryMedia, type GalleryMediaEntry, type PublicGalleryTechnician } from "@/lib/galleryMedia";
import { sb } from "@/lib/supabase";
import { useLang } from "./Lang";

type Claim = {id:string;work_id:string;technician_id:string;state:"pending"|"approved"|"declined"};
const labels = {
  en:{ mine:"Claim my work", review:"Credit requests", fallback:"Online credit requests aren’t enabled yet. Ask Emily to assign the work.",
    info:"Request credit for work you actually did. It will only appear on your profile after approval.", noItems:"No work to claim or review yet.",
    item:"Gallery item", claim:"Request credit", approve:"Approve credit", decline:"Decline", pending:"Awaiting review", approved:"Approved", declined:"Declined", loading:"Loading…", error:"This request couldn’t be saved. Refresh and try again." },
  el:{ mine:"Ζήτησε απόδοση έργου", review:"Αιτήματα απόδοσης έργου", fallback:"Τα ηλεκτρονικά αιτήματα δεν είναι ακόμη διαθέσιμα. Ζήτησε από την Έμιλυ να αποδώσει το έργο.",
    info:"Ζήτησε απόδοση μόνο για δικό σου έργο. Θα εμφανιστεί στο προφίλ σου μετά την έγκριση.", noItems:"Δεν υπάρχουν ακόμη έργα για αίτημα ή έλεγχο.",
    item:"Έργο συλλογής", claim:"Ζήτησε απόδοση", approve:"Έγκρινε", decline:"Απόρριψε", pending:"Σε αναμονή", approved:"Εγκρίθηκε", declined:"Απορρίφθηκε", loading:"Φόρτωση…", error:"Το αίτημα δεν αποθηκεύτηκε. Δοκίμασε ξανά." },
};

export function GalleryClaims({ admin }: {admin:boolean}) {
  const t = labels[useLang()];
  const router = useRouter();
  const [claims,setClaims] = useState<Claim[]|null>(null);
  const [items,setItems] = useState<GalleryMediaEntry[]>([]);
  const [team,setTeam] = useState<PublicGalleryTechnician[]>([]);
  const [unavailable,setUnavailable] = useState(false);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const load = useCallback(async () => {
    const client = sb();
    if (!client) {setUnavailable(true);return;}
    try {
      const [catalog,requests,people] = await Promise.all([
        client.from("site_settings").select("data").eq("id",1).single(),
        client.from("site_gallery_claims").select("id,work_id,technician_id,state").order("requested_at",{ascending:false}),
        admin ? client.from("site_staff_public").select("id,name,slug") : Promise.resolve({data:[],error:null}),
      ]);
      if (catalog.error || requests.error || people.error) throw new Error();
      setItems(readGalleryMedia(catalog.data?.data)?.items ?? []);
      setClaims((requests.data ?? []) as Claim[]);setTeam((people.data ?? []) as PublicGalleryTechnician[]);setUnavailable(false);
    } catch {setUnavailable(true);}
  },[admin]);
  useEffect(() => {void load();},[load]);
  async function act(id: string, approve?: boolean) {
    const client = sb();
    if (!client || running.current) return;
    running.current = true;setBusy(true);setError(false);
    try {
      const result = approve === undefined ? await client.rpc("site_claim_gallery_work",{ p_work_id:id })
        : await client.rpc("site_review_gallery_claim",{ p_claim_id:id,p_approve:approve });
      if (result.error) throw result.error;
      await load(); if (approve) router.refresh();
    } catch {setError(true);}
    finally {running.current=false;setBusy(false);}
  }
  const byId = new Map(items.map((item) => [item.id,item]));
  const pending = (claims ?? []).filter((c) => c.state === "pending");
  const eligible = items.filter((item) => !item.technicianId || claims?.some((claim) => claim.work_id === item.id));
  const heading = admin ? t.review : t.mine;
  // Requests come from technicians' own logins. Without that table there is nothing for the admin to do.
  if (admin && (unavailable || !claims)) return null;
  return <section className="card grid gap-3 p-4 sm:p-5" aria-label={heading}>
    <h2 className="font-display text-xl">{heading}</h2>
    {unavailable ? <p className="text-sm text-muted">{t.fallback}</p> : !claims ? <p role="status">{t.loading}</p> : admin ?
      <>{!pending.length && <p className="text-muted">{t.noItems}</p>}
        <ul className="grid gap-2">{pending.map((claim) => {
          const item = byId.get(claim.work_id), technician=team.find((person) => person.id === claim.technician_id);
          return <li key={claim.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3">
            <span className="flex-1">{item ? <a href={item.src} target="_blank" rel="noopener noreferrer" className="underline">{item.title || t.item}</a> : t.item}{technician ? ` · ${technician.name}` : ""}</span>
            <button type="button" className="btn-primary min-h-11" disabled={busy || !technician || !item || Boolean(item.technicianId && item.technicianId !== claim.technician_id)} onClick={() => void act(claim.id,true)}>{t.approve}</button>
            <button type="button" className="btn-ghost min-h-11" disabled={busy} onClick={() => void act(claim.id,false)}>{t.decline}</button>
          </li>;
        })}</ul>
      </> : <><p className="text-sm text-muted">{t.info}</p>
        {!eligible.length && <p className="text-muted">{t.noItems}</p>}
        <ul className="grid gap-2">{eligible.map((item,index) => {
          const claim = claims.find((request) => request.work_id === item.id);
          return <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3">
            <a className="min-w-0 flex-1 truncate underline" href={item.src} target="_blank" rel="noopener noreferrer">{item.title || `${t.item} ${index+1}`} · {item.serviceGroup}</a>
            {claim ? <span className="text-sm text-muted">{t[claim.state]}</span> : <button type="button" className="btn-ghost min-h-11" disabled={busy} onClick={() => void act(item.id)}>{t.claim}</button>}
          </li>;
        })}</ul>
      </>}
    {error && <p role="alert" className="text-accent">{t.error}</p>}
  </section>;
}
