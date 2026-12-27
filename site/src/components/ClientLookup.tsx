"use client";
import {useEffect,useRef,useState} from "react";
import {useLang} from "./Lang";
import {sb} from "@/lib/supabase";
import {fmtDate,fmtTime} from "@/lib/slots";
type Match={id:string;staff_id:string;staff_name:string;starts_at:string;ends_at:string;customer_name:string;customer_phone:string;status:string;service_names:string};
export type SelectedClient={name:string;phone:string};
function valid(v:string){const s=v.trim();return s.length<=100&&(/^[0-9+(). -]+$/.test(s)?s.replace(/\D/g,"").length>=4:s.length>=3);}
export default function ClientLookup({onClose,onSelect,onCancel,onJump,onEdit}:{onClose:()=>void;onSelect:(client:SelectedClient)=>void;onCancel:()=>void;onJump:(startsAt:string)=>void;onEdit:(id:string)=>void}){
 const el=useLang()==="el", l=(g:string,e:string)=>el?g:e;
 const [query,Q]=useState(""),[results,R]=useState<Match[]|null>(null),[busy,B]=useState(false),[error,E]=useState(""),[target,T]=useState<Match|null>(null);
 const pending=useRef(false), version=useRef(0);useEffect(()=>()=>{version.current++},[]);
 async function search(){
  if(!valid(query)||pending.current)return;
  pending.current=true;const own=++version.current;B(true);E("");R(null);T(null);
  try{const c=sb();if(!c)throw Error();const {data,error}=await c.rpc("site_find_client_bookings",{p_query:query.trim()});if(error||!Array.isArray(data))throw Error();
   if(own===version.current)R(data);
  }catch{if(own===version.current)E(l("Η αναζήτηση δεν ολοκληρώθηκε. Δοκίμασε ξανά.","Search failed. Try again."));}
  finally{pending.current=false;if(own===version.current)B(false);}
 }
 async function cancel(r:Match){
  if(pending.current)return;pending.current=true;B(true);E("");const own=++version.current;
  try{const c=sb();if(!c)throw Error();const {data,error}=await c.rpc("site_cancel_found_booking",{p_id:r.id,p_start:r.starts_at,p_staff:r.staff_id,p_name:r.customer_name,p_phone:r.customer_phone});
   if(own!==version.current)return;if(error)throw Error();if(data!==true){R(null);E(l("Το ραντεβού άλλαξε. Κάνε νέα αναζήτηση.","Booking changed. Search again."));}
   else{R(rs=>rs?.map(x=>x.id===r.id?{...x,status:"cancelled"}:x)??null);onCancel();}
   T(null);
  }catch{if(own===version.current){R(null);T(null);E(l("Η ακύρωση δεν επιβεβαιώθηκε. Κάνε νέα αναζήτηση για έλεγχο.","Cancellation not confirmed. Search again to check."));}}
  finally{pending.current=false;if(own===version.current)B(false);}
 }
 const status=(s:string)=>({confirmed:l("Επιβεβαιωμένο","Confirmed"),cancelled:l("Ακυρωμένο","Cancelled"),done:l("Ολοκληρωμένο","Done"),no_show:l("Δεν προσήλθε","No-show")}[s]??s);
 const date=(s:string)=>fmtDate(new Date(s),{year:"numeric",month:"short",day:"numeric"},el?"el-GR":"en-GB")+" "+fmtTime(new Date(s));
 return <div role="dialog" aria-modal aria-label={l("Αναζήτηση πελάτη","Find client")} className="fixed inset-0 z-[90] flex flex-col bg-bg">
 <div className="flex items-center justify-between border-b border-line p-4"><h2 className="font-display text-xl">{l("Αναζήτηση πελάτη","Find client")}</h2><button className="btn-ghost" onClick={onClose}>{l("Κλείσιμο","Close")}</button></div>
 <div className="overflow-y-auto p-4"><div className="mx-auto max-w-3xl space-y-4">
 <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void search()}}>
 <label className="min-w-[220px] flex-1">{l("Όνομα ή τηλέφωνο","Name or phone")}<input className="input" autoFocus autoComplete="off" maxLength={100} disabled={busy} value={query} onChange={e=>{Q(e.target.value);R(null);T(null);E("");}} /></label>
 <button className="btn-primary self-end" disabled={busy||!valid(query)}>{busy?l("Περιμένετε…","Working…"):l("Αναζήτηση","Search")}</button></form>
 <p className="text-sm text-muted">{l("Τουλάχιστον 3 γράμματα ή 4 ψηφία από το τέλος του αριθμού. Εμφανίζονται έως 40 ραντεβού.","At least 3 letters or 4 final phone digits. Up to 40 appointments.")}</p>
 {error&&<p role="alert">{error}</p>}
 {results&&(!results.length?<p role="status">{l("Δεν βρέθηκαν ραντεβού.","No matching appointments.")}</p>:<ul className="grid gap-3">
 {results.map(r=><li key={r.id} className="card space-y-2 p-4">
 <div className="font-semibold">{r.customer_name} · {r.customer_phone||l("Χωρίς τηλέφωνο","No phone")}</div>
 <div>{date(r.starts_at)} – {fmtTime(new Date(r.ends_at))} · {r.staff_name}</div><div>{r.service_names} · {status(r.status)}</div>
 {target?.id===r.id?<div className="rounded border border-accent p-2"><p>{l("Να ακυρωθεί αυτό το ραντεβού; Εφόσον υπάρχει έγκυρο email και είναι ενεργές οι ειδοποιήσεις, μπορεί να σταλεί ενημέρωση.","Cancel this appointment? A cancellation email may be sent if notifications are enabled and a valid email is on file.")}</p>
 <div className="flex gap-2"><button disabled={busy} className="btn-primary" onClick={()=>void cancel(r)}>{l("Ναι, ακύρωση","Yes, cancel")}</button><button disabled={busy} className="btn-ghost" onClick={()=>T(null)}>{l("Όχι","No")}</button></div></div>:
 <div className="flex flex-wrap gap-2"><button disabled={busy} className="btn-primary" onClick={()=>onSelect({name:r.customer_name,phone:r.customer_phone})}>{l("Νέο ραντεβού για αυτόν τον πελάτη","New appointment for this client")}</button>
 <button disabled={busy} className="btn-ghost" onClick={()=>onJump(r.starts_at)}>{l("Άνοιγμα ημέρας","Open day")}</button>
 {r.status==="confirmed"&&Date.parse(r.starts_at)>=Date.now()&&<button disabled={busy} className="btn-ghost" onClick={()=>onEdit(r.id)}>{l("Επεξεργασία ραντεβού","Edit appointment")}</button>}
 {r.status==="confirmed"&&Date.parse(r.starts_at)>=Date.now()&&<button disabled={busy} className="btn-ghost" onClick={()=>T(r)}>{l("Ακύρωση ραντεβού","Cancel appointment")}</button>}</div>}
 </li>)}</ul>)}
 <button className="btn-ghost" disabled={busy} onClick={()=>onSelect({name:"",phone:""})}>{l("Νέος πελάτης (κενή φόρμα)","New client (blank form)")}</button>
 </div></div></div>;
}
