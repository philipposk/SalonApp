"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import { sb } from "@/lib/supabase";
import { emptyFollowup,FOLLOWUP_TAGS,followupSuggestion,isFollowup,type Followup,type FollowupFilter,type FollowupTag } from "@/lib/bookingFollowups";
import { useLang } from "./Lang";

const text={
 en:{title:"Booking follow-up",confirmation:"Confirmation pending",reschedule:"Needs rescheduling",call:"Contact customer",all:"All appointments",open:"Needs follow-up",resolved:"Resolved follow-ups",edit:"Follow-up",note:"Internal note (staff only)",save:"Save",cancel:"Cancel",resolve:"Mark follow-up resolved",reopen:"Reopen follow-up",clear:"Clear selected tags",refresh:"Retry loading follow-ups",loading:"Loading follow-ups…",error:"Could not load follow-ups.",changed:"This follow-up changed. Reload before saving.",saveError:"Could not save this follow-up.",suggestion:"Suggestion from existing client note:",notice:"This only changes the salon’s internal follow-up. It does not change or cancel the appointment or contact the client.",resolvedBadge:"Follow-up resolved",onlyNote:"Internal note",none:"No tags selected"},
 el:{title:"Παρακολούθηση ραντεβού",confirmation:"Εκκρεμεί επιβεβαίωση",reschedule:"Χρειάζεται αλλαγή",call:"Να επικοινωνήσουμε",all:"Όλα τα ραντεβού",open:"Ραντεβού προς ενέργεια",resolved:"Ολοκληρωμένες εκκρεμότητες",edit:"Εκκρεμότητα",note:"Εσωτερική σημείωση (μόνο για την ομάδα)",save:"Αποθήκευση",cancel:"Ακύρωση",resolve:"Ολοκλήρωση εκκρεμότητας",reopen:"Επανάνοιγμα εκκρεμότητας",clear:"Καθαρισμός ετικετών",refresh:"Επανάληψη φόρτωσης",loading:"Φόρτωση εκκρεμοτήτων…",error:"Δεν φορτώθηκαν οι εκκρεμότητες.",changed:"Η εκκρεμότητα άλλαξε. Φόρτωσε ξανά πριν την αποθήκευση.",saveError:"Δεν αποθηκεύτηκε η εκκρεμότητα.",suggestion:"Πρόταση από υπάρχουσα σημείωση πελάτη:",notice:"Αλλάζει μόνο την εσωτερική εκκρεμότητα. Δεν αλλάζει ή ακυρώνει το ραντεβού και δεν στέλνει μήνυμα.",resolvedBadge:"Η εκκρεμότητα ολοκληρώθηκε",onlyNote:"Εσωτερική σημείωση",none:"Χωρίς ετικέτες"}
};
export function useBookingFollowups(ids:string[],scope:string=""){
 const key=JSON.stringify([...new Set(ids)].sort()), identity=scope+"|"+key;
 const [result,setResult]=useState<{identity:string;data:Record<string,Followup>|null}|null>(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;const wanted=JSON.parse(key) as string[];
  async function load(){
   const c=sb();if(!c){if(active)setResult({identity,data:{}});return}
   const data:Record<string,Followup>=Object.create(null);
   for(let i=0;i<wanted.length;i+=100){
    const group=wanted.slice(i,i+100),r=await c.rpc("site_booking_followups",{p_ids:group});
    if(r.error||!Array.isArray(r.data)||!r.data.every(isFollowup)||r.data.some(x=>!group.includes(x.booking_id)))throw new Error("followups");
    for(const x of r.data)data[x.booking_id]=x;
   }
   if(active)setResult({identity,data});
  }
  load().catch(()=>{if(active)setResult({identity,data:null})});
  return()=>{active=false};
 },[identity,key,revision]);
 const update=useCallback((f:Followup)=>setResult(r=>r?.identity===identity&&r.data?{identity,data:{...r.data,[f.booking_id]:f}}:r),[identity]);
 return {data:result?.identity===identity?result.data:undefined,update,reload:()=>setRevision(i=>i+1)};
}

export function FollowupFilters({value,onChange}:{value:FollowupFilter;onChange:(v:FollowupFilter)=>void}){
 const t=text[useLang()];
 const options:FollowupFilter[]=["all","open",...FOLLOWUP_TAGS,"resolved"];
 return <label className="flex flex-col gap-1 text-sm font-medium">{t.title}<select aria-label={t.title} className="input" value={value} onChange={e=>onChange(e.target.value as FollowupFilter)}>{options.map(x=><option key={x} value={x}>{t[x]}</option>)}</select></label>;
}
export function FollowupLoad({failed,reload}:{failed:boolean;reload:()=>void}){
 const t=text[useLang()];return <div role="status" className="text-sm text-muted">{failed?<>{t.error} <button type="button" className="underline" onClick={reload}>{t.refresh}</button></>:t.loading}</div>;
}

export function BookingFollowup({id,value,clientNote,onSaved,onReload}:{id:string;value:Followup|undefined;clientNote?:string|null;onSaved:(f:Followup)=>void;onReload:()=>void}){
 const t=text[useLang()];
 const [draft,setDraft]=useState<Followup|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);const current=value??emptyFollowup(id),suggest=followupSuggestion(clientNote);
 function open(){setError("");setDraft({...current,tags:[...current.tags]})}
 function toggle(tag:FollowupTag){setDraft(d=>d?{...d,resolved:false,tags:d.tags.includes(tag)?d.tags.filter(x=>x!==tag):[...d.tags,tag]}:d)}
 async function save(){
  if(!draft||lock.current)return;const c=sb();if(!c)return;
  lock.current=true;setSaving(true);setError("");
  try{
   const r=await c.rpc("site_save_booking_followup",{p_id:id,p_tags:draft.tags,p_note:draft.note,p_resolved:draft.resolved,p_revision:draft.revision});
   if(r.error){setError(r.error.message.includes("followup_changed")?t.changed:t.saveError);return}
   const f=Array.isArray(r.data)?r.data[0]:null;
   if(!isFollowup(f)||f.booking_id!==id){setError(t.saveError);return}
   onSaved(f);setDraft(null)
  }catch{setError(t.saveError)}finally{lock.current=false;setSaving(false)}
 }
 return <div className="mt-2 text-sm" data-booking-followup>
  <div className="flex flex-wrap gap-1.5 items-center">
   {current.resolved&&(current.tags.length>0||!!current.note.trim())?<span className="chip">{t.resolvedBadge}</span>:current.tags.map(tag=><span className="chip !border-accent !text-accent" key={tag}>{t[tag]}</span>)}
   {current.note.trim()&&!current.resolved&&<span className="chip">{t.onlyNote}</span>}
   {current.note.trim()&&<span className="basis-full whitespace-pre-wrap break-words text-muted">{current.note}</span>}
   {!draft&&<button type="button" onClick={open} className="btn-ghost min-h-11 !px-3 !py-1">{t.edit}</button>}
  </div>
  {draft&&<div className="card mt-2 grid gap-2 p-3" aria-label={t.title}>
    <p className="text-xs text-muted">{t.notice}</p>
    <div className="flex flex-wrap gap-2">{FOLLOWUP_TAGS.map(tag=><button type="button" key={tag} disabled={saving} aria-pressed={draft.tags.includes(tag)} onClick={()=>toggle(tag)} className={draft.tags.includes(tag)?"btn-primary min-h-11 !px-3 !py-1 text-xs":"btn-ghost min-h-11 !px-3 !py-1 text-xs"}>{t[tag]}</button>)}</div>
    {suggest&&!draft.tags.includes(suggest)&&!value?.tags.length&&<button type="button" onClick={()=>toggle(suggest)} disabled={saving} className="text-left text-xs underline">{t.suggestion} {t[suggest]}</button>}
    <label className="grid gap-1">{t.note}<textarea rows={3} className="input" maxLength={1000} value={draft.note} disabled={saving} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={saving} onClick={()=>setDraft({...draft,resolved:!draft.resolved})} aria-pressed={draft.resolved} className="btn-ghost min-h-11 !px-3 !py-1">{draft.resolved?t.reopen:t.resolve}</button>
      <button type="button" disabled={saving||!draft.tags.length} onClick={()=>setDraft({...draft,tags:[],resolved:false})} className="btn-ghost min-h-11 !px-3 !py-1">{t.clear}</button>
    </div>
    {error&&<p role="alert" className="text-accent">{error} {error===t.changed&&<button type="button" onClick={()=>{setDraft(null);onReload()}} className="underline">{t.refresh}</button>}</p>}
    <div className="flex gap-2"><button type="button" disabled={saving} onClick={save} className="btn-primary min-h-11 !px-4 !py-1">{t.save}</button><button type="button" disabled={saving} onClick={()=>setDraft(null)} className="btn-ghost min-h-11 !px-4 !py-1">{t.cancel}</button></div>
  </div>}
 </div>
}
export function BookingFollowupDetail({id,clientNote}:{id:string;clientNote?:string|null}){
 const f=useBookingFollowups([id],id);
 return f.data===undefined||f.data===null?<FollowupLoad failed={f.data===null} reload={f.reload}/>:<BookingFollowup id={id} value={f.data[id]} clientNote={clientNote} onSaved={f.update} onReload={f.reload}/>;
}
