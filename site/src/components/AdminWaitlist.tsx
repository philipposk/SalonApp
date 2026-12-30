"use client";
import { LoadingRows } from "./Skeleton";
import { useEffect,useRef,useState } from "react";
import { sb } from "@/lib/supabase";
import { athens,canDo,fmtTime,tzParts } from "@/lib/slots";
import { isoDay } from "@/lib/bookingWindow";
import type { Service,Staff } from "@/lib/types";
import { useLang } from "./Lang";

export type WaitlistDraft={day:string;time:string;serviceIds:string[];staffId:string|null;name:string;phone:string;notes:string};
type WaitStatus="waiting"|"contacted"|"resolved"|"cancelled";
type WaitRow={id:string;revision:number;wanted_at:string;service_ids:string[];service_names:string;preferred_staff:string|null;preferred_name:string|null;customer_name:string;customer_phone:string|null;notes:string|null;status:WaitStatus;booking_id:string|null};
const timeRe=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dateRe=/^\d{4}-\d{2}-\d{2}$/;
function when(day:string,time:string){
 if(!dateRe.test(day)||!timeRe.test(time))return null;
 const [y,m,d]=day.split("-").map(Number),[h,mi]=time.split(":").map(Number),v=athens(y,m,d,h,mi),p=tzParts(v);
 return p.y===y&&p.m===m&&p.d===d&&p.h===h&&p.min===mi&&+v>=Date.now()?v:null;
}
function blank(day:string):WaitlistDraft {return {day,time:"",serviceIds:[],staffId:null,name:"",phone:"",notes:""}}
function msg(error:unknown,l:(g:string,e:string)=>string){
 const s=typeof error==="object"&&error&&"message" in error?String(error.message):String(error);
 if(s.includes("slot_taken"))return l("Η ώρα δεν είναι διαθέσιμη. Το αίτημα παραμένει σε εκκρεμότητα.","Time is unavailable. The request remains pending.");
 if(s.includes("outside_hours"))return l("Εκτός ωραρίου. Το αίτημα παραμένει σε εκκρεμότητα.","Outside working hours. The request remains pending.");
 if(s.includes("stale_request"))return l("Το αίτημα άλλαξε σε άλλη συσκευή. Κάνε επαναφόρτωση.","This request changed on another device. Reload.");
 if(s.includes("past")||s.includes("invalid_request"))return l("Επίλεξε μελλοντική ημερομηνία και ώρα.","Choose a future date and time.");
 if(s.includes("invalid_phone"))return l("Έλεγξε το τηλέφωνο ή άφησέ το κενό.","Check the phone or leave it empty.");
 if(s.includes("invalid_staff")||s.includes("preferred_staff_required")||s.includes("invalid_services"))return l("Έλεγξε τεχνίτρια και υπηρεσίες.","Check the technician and services.");
 return l("Δεν ολοκληρώθηκε. Έλεγξε και δοκίμασε ξανά.","Not completed. Check and try again.");
}
export function AdminWaitlist({initial,day,services,staff,onClose,onBooked}:{initial?:WaitlistDraft;day:string;services:Service[];staff:Staff[];onClose:()=>void;onBooked:(day:string)=>void}){
 const el=useLang()==="el",l=(g:string,e:string)=>el?g:e;
 const [draft,setDraft]=useState<WaitlistDraft|null>(initial??null),[draftId,setDraftId]=useState(()=>crypto.randomUUID());
 const [rows,setRows]=useState<WaitRow[]|null>(null),[search,setSearch]=useState(""),[query,setQuery]=useState(""),[filter,setFilter]=useState("pending"),[page,setPage]=useState(0),[revision,setRevision]=useState(0);
 const [error,setError]=useState(""),[listError,setListError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState<WaitRow|null>(null);
 const [choice,setChoice]=useState({day:"",time:"",staffId:"",ack:false});const lock=useRef(false),generation=useRef(0);
 useEffect(()=>{const n=++generation.current;setRows(null);setListError("");const c=sb();if(!c){setListError(l("Χωρίς σύνδεση.","No connection."));return;}
  void Promise.resolve(c.rpc("site_admin_waitlist_list",{p_query:query,p_status:filter,p_limit:50,p_offset:page*50})).then(({data,error})=>{if(n!==generation.current)return;if(error||!Array.isArray(data))setListError(l("Δεν φορτώθηκαν οι εκκρεμότητες.","Couldn't load pending requests."));else setRows(data as WaitRow[]);}).catch(()=>{if(n===generation.current)setListError(l("Δεν φορτώθηκαν οι εκκρεμότητες.","Couldn't load pending requests."));});
  return()=>{generation.current++};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[query,filter,page,revision,el]);
 const refresh=()=>setRevision(n=>n+1);
 function change(p:Partial<WaitlistDraft>){setDraft(d=>d&&({...d,...p}));setError("");}
 function startNew(){setDraft(blank(day));setDraftId(crypto.randomUUID());setSelected(null);setError("");setNotice("");}
 const eligible=(ids:string[])=>staff.filter(s=>canDo(s,ids));
 const label:Record<WaitStatus,string>={waiting:l("Εκκρεμεί επιβεβαίωση","Pending confirmation"),contacted:l("Έγινε επικοινωνία","Contacted"),resolved:l("Οριστικοποιήθηκε","Confirmed booking"),cancelled:l("Ακυρώθηκε το αίτημα","Request cancelled")};
 const pending=async()=>{if(!draft||lock.current)return;const start=when(draft.day,draft.time),c=sb();if(!start||!draft.name.trim()||!draft.serviceIds.length||!c)return;
  lock.current=true;setBusy(true);setError("");try{const {data,error}=await c.rpc("site_admin_waitlist_create",{p_id:draftId,p_wanted_at:start.toISOString(),p_service_ids:draft.serviceIds,p_preferred_staff:draft.staffId,p_name:draft.name.trim(),p_phone:draft.phone.trim(),p_notes:draft.notes.trim()});if(error||data!==draftId){setError(msg(error,l));return;}setDraft(null);setDraftId(crypto.randomUUID());setQuery("");setSearch("");setFilter("pending");setPage(0);setNotice(l("Αποθηκεύτηκε σε εκκρεμότητα. Δεν κρατήθηκε ώρα.","Saved as pending. No time has been reserved."));refresh();}catch(e){setError(msg(e,l));}finally{lock.current=false;setBusy(false);}};
 const state=async(r:WaitRow,status:WaitStatus)=>{if(lock.current)return;const c=sb();if(!c)return;lock.current=true;setBusy(true);setError("");try{const {error}=await c.rpc("site_admin_waitlist_status",{p_id:r.id,p_revision:r.revision,p_status:status});if(error){setError(msg(error,l));return;}setNotice(l("Η κατάσταση ενημερώθηκε.","Status updated."));refresh();}catch(e){setError(msg(e,l));}finally{lock.current=false;setBusy(false);}};
 const convert=(r:WaitRow)=>{setSelected(r);setChoice({day:isoDay(new Date(r.wanted_at)),time:fmtTime(new Date(r.wanted_at)),staffId:r.preferred_staff??"",ack:false});setError("");setNotice("");};
 const confirm=async()=>{if(!selected||!choice.ack||lock.current)return;const at=when(choice.day,choice.time),c=sb();if(!at||!c)return;
  lock.current=true;setBusy(true);setError("");try{const {data,error}=await c.rpc("site_admin_waitlist_book",{p_id:selected.id,p_revision:selected.revision,p_staff:choice.staffId||null,p_starts_at:at.toISOString()});if(error||typeof data!=="string"){setError(msg(error,l));return;}setSelected(null);setNotice(l("Το ραντεβού οριστικοποιήθηκε.","Appointment confirmed."));refresh();onBooked(choice.day);}catch(e){setError(msg(e,l));}finally{lock.current=false;setBusy(false);}};
 const dateLabel=l("Ημερομηνία που ζήτησε","Requested date"),timeLabel=l("Ώρα που ζήτησε","Requested time");
 const input="input w-full min-w-0 mt-1";const button="btn-ghost min-h-11 text-sm";
 return <div role="dialog" aria-modal aria-label={l("Αιτήματα σε αναμονή","Pending appointments")} className="fixed inset-0 z-[92] flex flex-col bg-surface text-ink">
  <header className="flex items-center justify-between gap-2 border-b border-line p-3"><h2 className="text-xl font-medium">{l("Αιτήματα σε αναμονή","Pending appointments")}</h2><button className={button} disabled={busy} onClick={onClose}>{l("Κλείσιμο","Close")}</button></header>
  <main className="mx-auto min-h-0 w-full max-w-3xl flex-1 space-y-4 overflow-auto p-3 pb-12">
   <p className="rounded-xl bg-soft p-3 text-sm">{l("Δεν έχει οριστικοποιηθεί η ώρα. Τα αιτήματα δεν δεσμεύουν θέση στο ημερολόγιο και δεν στέλνουν μήνυμα στον πελάτη.","Time not confirmed. Requests reserve no calendar slot and send no message to the client.")}</p>
   {notice&&<p role="status" className="font-medium text-sm">{notice}</p>}{error&&<p role="alert" className="rounded-xl border border-accent p-2 text-sm">{error}</p>}
   {draft?<section className="card space-y-3 p-3"><h3 className="font-medium">{l("Νέο αίτημα • Εκκρεμεί επιβεβαίωση","New request • Pending confirmation")}</h3>
    <div className="grid grid-cols-2 gap-2"><label className="text-sm min-w-0">{dateLabel}<input type="date" className={input} value={draft.day} min={isoDay(new Date())} onChange={e=>change({day:e.target.value})} disabled={busy}/></label><label className="text-sm min-w-0">{timeLabel}<input type="time" className={input} value={draft.time} onChange={e=>change({time:e.target.value})} disabled={busy}/></label></div>
    <fieldset className="grid gap-1"><legend className="mb-1 text-sm font-medium">{l("Υπηρεσίες","Services")}</legend><div className="max-h-44 overflow-y-auto rounded-xl border border-line p-2">{services.map(s=><label key={s.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.serviceIds.includes(s.id)} disabled={busy} onChange={()=>{const ids=draft.serviceIds.includes(s.id)?draft.serviceIds.filter(x=>x!==s.id):[...draft.serviceIds,s.id];change({serviceIds:ids,staffId:draft.staffId&&eligible(ids).some(x=>x.id===draft.staffId)?draft.staffId:null});}}/>{el?s.name:s.name_en??s.name}</label>)}</div></fieldset>
    <label className="block text-sm">{l("Προτίμηση τεχνίτριας (προαιρετικό)","Preferred technician (optional)")}<select aria-label={l("Προτίμηση τεχνίτριας (προαιρετικό)","Preferred technician (optional)")} className={input} value={draft.staffId??""} onChange={e=>change({staffId:e.target.value||null})} disabled={busy}><option value="">{l("Οποιαδήποτε","Anyone")}</option>{eligible(draft.serviceIds).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="block text-sm">{l("Όνομα πελάτη","Client name")}<input className={input} autoComplete="off" value={draft.name} maxLength={120} onChange={e=>change({name:e.target.value})} disabled={busy}/></label>
    <label className="block text-sm">{l("Τηλέφωνο (αν υπάρχει)","Phone (if available)")}<input className={input} type="tel" inputMode="tel" autoComplete="off" value={draft.phone} maxLength={30} onChange={e=>change({phone:e.target.value})} disabled={busy}/></label>
    <label className="block text-sm">{l("Σημείωση αιτήματος","Request note")}<textarea className={input} autoComplete="off" value={draft.notes} maxLength={2000} onChange={e=>change({notes:e.target.value})} disabled={busy}/></label>
    <button className="btn-primary w-full min-h-12" disabled={busy||!when(draft.day,draft.time)||!draft.name.trim()||!draft.serviceIds.length} onClick={()=>void pending()}>{busy?l("Αποθήκευση…","Saving…"):l("Αποθήκευση ως εκκρεμότητα","Save pending request")}</button><button className={button} disabled={busy} onClick={()=>{setDraft(null);setError("");}}>{l("Πίσω στη λίστα","Back to list")}</button>
   </section>:selected?<section className="card space-y-3 p-3"><h3 className="font-medium">{l("Οριστικοποίηση ραντεβού","Confirm appointment")} · {selected.customer_name}</h3><p className="text-sm">{selected.service_names} · {l("Η διαθεσιμότητα ελέγχεται ξανά πριν κλειστεί.","Availability is checked again before booking.")}</p>
    <div className="grid grid-cols-2 gap-2"><label className="text-sm min-w-0">{l("Ημερομηνία","Date")}<input type="date" className={input} min={isoDay(new Date())} value={choice.day} disabled={busy} onChange={e=>setChoice({...choice,day:e.target.value,ack:false})}/></label><label className="text-sm min-w-0">{l("Ώρα","Time")}<input type="time" className={input} value={choice.time} disabled={busy} onChange={e=>setChoice({...choice,time:e.target.value,ack:false})}/></label></div>
    <label className="block text-sm">{l("Τεχνίτρια","Technician")}<select aria-label={l("Τεχνίτρια","Technician")} className={input} value={choice.staffId} disabled={busy||!!selected.preferred_staff} onChange={e=>setChoice({...choice,staffId:e.target.value,ack:false})}><option value="">{l("Οποιαδήποτε διαθέσιμη","Anyone available")}</option>{selected.preferred_staff?<option value={selected.preferred_staff}>{selected.preferred_name??selected.preferred_staff}</option>:eligible(selected.service_ids).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={choice.ack} disabled={busy} onChange={e=>setChoice({...choice,ack:e.target.checked})}/>{l("Ο πελάτης επιβεβαίωσε αυτή την ημερομηνία και ώρα.","The client confirmed this date and time.")}</label>
    <button className="btn-primary min-h-12 w-full" disabled={busy||!choice.ack||!when(choice.day,choice.time)} onClick={()=>void confirm()}>{l("Κλείσιμο πραγματικού ραντεβού","Confirm real booking")}</button><button className={button} disabled={busy} onClick={()=>{setSelected(null);setError("");}}>{l("Πίσω στη λίστα","Back to list")}</button>
   </section>:<><button className="btn-primary w-full min-h-12" disabled={busy} onClick={startNew}>{l("+ Νέα εκκρεμότητα","+ New pending request")}</button>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setQuery(search);setPage(0);refresh();}}><input aria-label={l("Αναζήτηση ονόματος ή τηλεφώνου","Search name or phone")} placeholder={l("Όνομα ή τηλέφωνο","Name or phone")} value={search} maxLength={160} onChange={e=>setSearch(e.target.value)} className="input min-w-0 flex-1" autoComplete="off"/><button className={button} type="submit">{l("Αναζήτηση","Search")}</button></form>
    <label className="block text-sm">{l("Κατάσταση","Status")}<select aria-label={l("Κατάσταση","Status")} className={input} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}><option value="pending">{l("Όλες οι εκκρεμότητες","All pending")}</option>{Object.entries(label).map(([v,s])=><option key={v} value={v}>{s}</option>)}<option value="all">{l("Όλα τα αιτήματα","All requests")}</option></select></label>
    {listError?<p role="alert">{listError} <button className={button} onClick={refresh}>{l("Επαναφόρτωση","Reload")}</button></p>:rows===null?<LoadingRows label={l("Φόρτωση…","Loading…")} />:rows.length===0?<p className="text-sm text-muted">{l("Δεν βρέθηκαν αιτήματα.","No matching requests.")}</p>:rows.map(r=><article key={r.id} className="card space-y-2 p-3"><div className="font-medium break-words">{r.customer_name}</div><span className="inline-block rounded-full bg-soft px-3 py-1 text-sm">{label[r.status]}</span><p className="text-sm">{isoDay(new Date(r.wanted_at))} · {fmtTime(new Date(r.wanted_at))} · {r.service_names}</p>{r.preferred_name&&<p className="text-sm">{l("Προτίμηση","Preference")}: {r.preferred_name}</p>}
      {r.customer_phone?<a className="block text-accent text-sm underline min-h-8" href={"tel:"+r.customer_phone}>{r.customer_phone}</a>:<p className="text-sm text-muted">{l("Δεν υπάρχει καταχωρημένο τηλέφωνο","No phone on record")}</p>}{r.notes&&<p className="whitespace-pre-wrap break-words text-sm">{r.notes}</p>}
      {(r.status==="waiting"||r.status==="contacted")&&<div className="flex flex-wrap gap-1"><button className={button} disabled={busy} onClick={()=>void state(r,r.status==="waiting"?"contacted":"waiting")}>{r.status==="waiting"?l("Έγινε επικοινωνία","Mark contacted"):l("Ξανά σε εκκρεμότητα","Back to pending")}</button><button className="btn-primary min-h-11 text-sm" disabled={busy} onClick={()=>convert(r)}>{l("Οριστικοποίηση","Confirm appointment")}</button><button className={button} disabled={busy} onClick={()=>{if(window.confirm(l("Ακύρωση μόνο του αιτήματος;","Cancel just this request?")))void state(r,"cancelled");}}>{l("Ακύρωση αιτήματος","Cancel request")}</button></div>}</article>)}
    <div className="flex justify-between"><button className={button} disabled={!page||busy} onClick={()=>setPage(n=>n-1)}>{l("Προηγούμενα","Previous")}</button><button className={button} disabled={rows?.length!==50||busy} onClick={()=>setPage(n=>n+1)}>{l("Επόμενα","Next")}</button></div>
   </>}
  </main>
 </div>;
}
