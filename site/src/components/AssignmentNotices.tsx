"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {sb} from "@/lib/supabase";
import {fmtDay,fmtTime} from "@/lib/slots";
import {useLang} from "./Lang";

type Notice={event_id:number;starts_at:string;direction:"received"|"released"|"admin";changed_at:string};
export function AssignmentNotices({onChange}:{onChange?:()=>void}) {
  const lang=useLang(),el=lang==="el";
  const [rows,setRows]=useState<Notice[]>([]),[error,setError]=useState(false),[busy,setBusy]=useState<number|null>(null);
  const last=useRef(""),cb=useRef(onChange);cb.current=onChange;
  const fetchId=useRef(0);
  const load=useCallback(async()=>{
    const c=sb();if(!c)return;
    const id=++fetchId.current;
    try {
      const {data,error}=await c.rpc("site_assignment_notices");
      if(id!==fetchId.current)return;
      if(error){if(error.code==="PGRST202"||error.code==="42883")return;setError(true);return;}
      const next=(data??[]) as Notice[];
      setRows(next);setError(false);
      const signature=next.map(n=>n.event_id).join(",");
      if(signature!==last.current){last.current=signature;cb.current?.();}
    }catch{if(id===fetchId.current)setError(true);}
  },[]);
  useEffect(()=>{
    // Deployment gate: after this migration is installed, continue showing notices
    // even when new flexible assignments are disabled (unread notices still matter).
    // Backend migration installs this reader before the UI release. Old schemas have no notices.
    void load();
    const timer=setInterval(()=>void load(),30000);
    window.addEventListener("focus",load);
    return()=>{clearInterval(timer);window.removeEventListener("focus",load);fetchId.current++};
  },[load]);
  async function ack(id:number){
    const c=sb();if(!c||busy!==null)return;
    setBusy(id);
    try {
      const {data,error}=await c.rpc("site_ack_assignment_notice",{p_event_id:id});
      if(error||data!==true){setError(true);return;}
      await load();
    }catch{setError(true)}finally{setBusy(null)}
  }
  if(!rows.length&&!error)return null;
  const copy={received:el?"Νέο ραντεβού ανατέθηκε σε εσένα.":"An appointment was assigned to you.",released:el?"Ένα ραντεβού ανατέθηκε σε άλλη τεχνίτρια.":"An appointment was reassigned to a colleague.",admin:el?"Άλλαξε η ανάθεση ενός ραντεβού.":"An appointment assignment changed."};
  return <section aria-label={el?"Αλλαγές αναθέσεων":"Assignment changes"} className="max-h-48 shrink-0 overflow-y-auto border border-line bg-soft p-3 text-sm">
    {error&&<p role="alert">{el?"Δεν ενημερώθηκαν οι ειδοποιήσεις. Δοκίμασε ξανά.":"Assignment notices could not refresh."} <button type="button" className="underline" onClick={()=>void load()}>{el?"Ανανέωση":"Retry"}</button></p>}
    {rows.map(n=><div key={n.event_id} className="flex flex-wrap items-center justify-between gap-2 py-2" role="status"><span>{fmtDay(new Date(n.starts_at),el?"el-GR":"en-GB")} {fmtTime(new Date(n.starts_at))}: {copy[n.direction]} {el?"Ίδια ώρα· έλεγξε το πρόγραμμα.":"Same time; check the schedule."}</span><button type="button" disabled={busy!==null} className="btn-ghost !px-3 !py-1" onClick={()=>void ack(n.event_id)}>{el?"Το είδα":"Mark seen"}</button></div>)}
  </section>;
}
