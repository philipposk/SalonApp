"use client";
import {useEffect,useRef,useState} from "react";
import {sb} from "@/lib/supabase";
import {useLang} from "./Lang";
type Opt={id:string;name:string;duration?:number;price?:number;category?:string};
type Edit={id:string;revision:string;editable:boolean;staff_id:string;service_ids:string[];service_names:string;day:string;time:string;minutes:number;price:number|null;discount:number|null;customer_name:string;customer_phone:string;customer_email:string|null;notes:string|null;staff_options:Opt[];service_options:Opt[]};
type Draft={staff:string;services:string[];day:string;time:string;name:string;phone:string;email:string;notes:string;notify:boolean};
const draftOf=(r:Edit):Draft=>({staff:r.staff_id,services:r.service_ids,day:r.day,time:r.time,name:r.customer_name,phone:r.customer_phone==="-"?"":r.customer_phone,email:r.customer_email??"",notes:r.notes??"",notify:false});
export default function EditBooking({id,onClose,onSaved}:{id:string;onClose:()=>void;onSaved:(day:string)=>void}){
 const el=useLang()==="el",l=(g:string,e:string)=>el?g:e;
 const [data,D]=useState<Edit|null>(null),[draft,F]=useState<Draft|null>(null),[error,E]=useState(""),[busy,B]=useState(false),[review,R]=useState(false),[again,A]=useState(0),[stale,S]=useState(false);
 const pending=useRef(false),version=useRef(0);
 useEffect(()=>{const n=++version.current;D(null);F(null);R(false);S(false);E("");const c=sb();
  if(!c){E(l("Χωρίς σύνδεση.","Not connected."));return;}
  void Promise.resolve(c.rpc("site_admin_booking_edit_load",{p_id:id})).then(({data:r,error})=>{if(n!==version.current)return;if(error||!r||!Array.isArray(r.staff_options)||!Array.isArray(r.service_options)){E(l("Δεν φορτώθηκε το ραντεβού.","Could not load appointment."));return;}D(r);F(draftOf(r));}).catch(()=>{if(n===version.current)E(l("Δεν φορτώθηκε το ραντεβού.","Could not load appointment."));});
  return()=>{version.current++};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[id,again,el]);
 const set=(p:Partial<Draft>)=>{F(x=>x&&({...x,...p}));R(false);E("");};
 const serviceChange=!!data&&!!draft&&(draft.services.length!==data.service_ids.length||draft.services.some(x=>!data.service_ids.includes(x)));
 const chosen=data?.service_options.filter(x=>draft?.services.includes(x.id))??[];
 const minutes=serviceChange?chosen.reduce((n,x)=>n+Number(x.duration),0):data?.minutes;
 const price=serviceChange?chosen.reduce((n,x)=>n+Number(x.price),0):data?.price;
 const discountBlocked=!!data?.discount&&serviceChange;
 const valid=!!data?.editable&&!!draft&&!!draft.name.trim()&&!!draft.day&&!!draft.time&&!!draft.staff&&!!draft.services.length&&(!serviceChange||chosen.length===draft.services.length&&!!minutes)&&!discountBlocked;
 async function save(){
  if(!draft||!data||!valid||!review||pending.current)return;
  pending.current=true;B(true);E("");
  try{const c=sb();if(!c)throw Error();const {data:r,error}=await c.rpc("site_admin_edit_booking",{p_id:id,p_revision:data.revision,p_staff:draft.staff,p_day:draft.day,p_time:draft.time,p_services:draft.services,p_name:draft.name,p_phone:draft.phone,p_notes:draft.notes,p_email:draft.email,p_notify:draft.notify,p_expected_price:price,p_expected_minutes:minutes});
   if(error||!r){const code=error?.message??"";
    if(code==="stale_booking"||code==="not_editable"||code==="price_changed")S(true);
    E(({stale_booking:l("Το ραντεβού άλλαξε. Φόρτωσε ξανά.","Appointment changed. Reload first."),not_editable:l("Δεν μπορεί πλέον να τροποποιηθεί.","Appointment can no longer be edited."),price_changed:l("Η τιμή ή διάρκεια άλλαξε. Φόρτωσε ξανά.","Price or duration changed. Reload first."),slot_taken:l("Η ώρα έχει ήδη κλειστεί. Το αρχικό ραντεβού παραμένει.","Time is booked. The original appointment is unchanged."),outside_hours:l("Εκτός ωραρίου. Το αρχικό ραντεβού παραμένει.","Outside working hours. Original appointment is unchanged."),staff_not_qualified:l("Η τεχνίτρια δεν εκτελεί όλες τις υπηρεσίες.","Selected technician cannot perform all services."),discount_review:l("Υπάρχει έκπτωση. Απαιτείται έλεγχος πριν αλλάξεις υπηρεσίες.","Existing discount needs review before changing services.")} as Record<string,string>)[code]??l("Δεν αποθηκεύτηκε. Έλεγξε τα στοιχεία.","Not saved. Check the details."));R(false);return;
   }
   onSaved(r.day);
  }catch{S(true);R(false);E(l("Η αποθήκευση δεν επιβεβαιώθηκε. Φόρτωσε ξανά για έλεγχο.","Save not confirmed. Reload to check."));}finally{pending.current=false;B(false);}
 }
 function close(){if(busy)return;if(draft&&data&&JSON.stringify(draft)!==JSON.stringify(draftOf(data))&&!window.confirm(l("Να απορριφθούν οι αλλαγές;","Discard changes?")))return;onClose();}
 return <div role="dialog" aria-modal aria-label={l("Επεξεργασία ραντεβού","Edit appointment")} className="fixed inset-0 z-[100] flex flex-col bg-bg text-ink">
 <header className="flex items-center justify-between border-b border-line p-4"><h2 className="font-display text-xl">{l("Επεξεργασία ραντεβού","Edit appointment")}</h2><button className="btn-ghost" disabled={busy} onClick={close}>{l("Κλείσιμο","Close")}</button></header>
 <main className="overflow-y-auto p-4"><div className="mx-auto max-w-3xl space-y-4">
 {data&&draft?<fieldset disabled={busy||stale||!data.editable} className="space-y-4"><p>{l("Το ίδιο ραντεβού και ο σύνδεσμος διαχείρισης διατηρούνται. Διόρθωσε μόνο στοιχεία του ίδιου πελάτη.","This keeps the same appointment and manage link. Correct details only for the same client.")}</p>
 <div className="grid gap-3 sm:grid-cols-2"><label>{l("Όνομα","Name")}<input className="input" value={draft.name} maxLength={120} onChange={e=>set({name:e.target.value})}/></label>
 <label>{l("Τηλέφωνο","Phone")}<input className="input" type="tel" value={draft.phone} maxLength={30} onChange={e=>set({phone:e.target.value})}/></label>
 <label>{l("Ημερομηνία","Date")}<input className="input" type="date" value={draft.day} onChange={e=>set({day:e.target.value})}/></label>
 <label>{l("Ώρα Αθήνας","Athens time")}<input className="input" type="time" value={draft.time} onChange={e=>set({time:e.target.value})}/></label>
 <label>{l("Τεχνίτρια","Technician")}<select aria-label={l("Τεχνίτρια","Technician")} className="input" value={draft.staff} onChange={e=>set({staff:e.target.value})}>{!data.staff_options.some(x=>x.id===data.staff_id)&&<option value={data.staff_id}>{l("Αρχική ανάθεση","Original assignment")}</option>}{data.staff_options.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>{l("Email (προαιρετικό)","Email (optional)")}<input type="email" className="input" value={draft.email} maxLength={200} onChange={e=>set({email:e.target.value})}/></label></div>
 <label className="block">{l("Σημειώσεις","Notes")}<textarea aria-label={l("Σημειώσεις","Notes")} className="input" rows={3} maxLength={2000} value={draft.notes} onChange={e=>set({notes:e.target.value})}/></label>
 <section className="card p-3 space-y-2"><h3 className="font-medium">{l("Υπηρεσίες","Services")}</h3>
 <p className="text-sm">{l("Αρχικά: ","Originally: ")}{data.service_names}</p>
 {data.service_ids.filter(id=>!data.service_options.some(x=>x.id===id)).map(id=><label key={id} className="flex items-center gap-2"><input type="checkbox" checked={draft.services.includes(id)} onChange={e=>set({services:e.target.checked?[...draft.services,id]:draft.services.filter(x=>x!==id)})}/>{l("Παλαιά υπηρεσία","Retired service")}</label>)}
 <div className="grid gap-2 sm:grid-cols-2">{data.service_options.map(s=><label key={s.id} className="flex gap-2 items-start"><input type="checkbox" checked={draft.services.includes(s.id)} onChange={e=>set({services:e.target.checked?[...draft.services,s.id]:draft.services.filter(x=>x!==s.id)})}/><span>{s.name}{s.duration?` · ${s.duration}′`:""} · €{s.price}</span></label>)}</div>
 <p className="font-semibold">{l("Σύνολο","Total")}: {minutes}′{price!=null&&" · €"+price}{!!data.discount&&" − €"+data.discount}</p>
 {serviceChange&&chosen.length>0&&!minutes&&<p role="alert">{l("Χρειάζεται και μανικιούρ ή πεντικιούρ.","Add a manicure or pedicure too.")}</p>}
 {serviceChange&&<p>{l("Η αλλαγή υπηρεσιών χρησιμοποιεί τις τρέχουσες τιμές και διάρκειες.","Changing services uses current prices and durations.")}</p>}{discountBlocked&&<p role="alert">{l("Υπάρχει έκπτωση που απαιτεί έλεγχο.","Existing discount requires review.")}</p>}</section>
 <label className="flex items-start gap-2"><input type="checkbox" checked={draft.notify} onChange={e=>set({notify:e.target.checked})}/>{l("Αποστολή ενημέρωσης για την αλλαγή (αν οι ειδοποιήσεις email είναι ενεργές).","Send an update notification (if email notifications are enabled).")}</label>
 {review?<div className="rounded-xl border border-accent p-3 space-y-3"><p>{l("Να αποθηκευτούν οι αλλαγές στο ίδιο ραντεβού;","Save changes to this same appointment?")}</p><p>{draft.day} {draft.time} · {data.staff_options.find(x=>x.id===draft.staff)?.name??draft.staff} · {chosen.length?chosen.map(x=>x.name).join(" + "):data.service_names} · {minutes}′</p><div className="flex gap-2"><button className="btn-primary" type="button" disabled={!valid} onClick={()=>void save()}>{l("Ναι, αποθήκευση","Yes, save")}</button><button className="btn-ghost" onClick={()=>R(false)}>{l("Πίσω","Back")}</button></div></div>:<button className="btn-primary" disabled={!valid} onClick={()=>R(true)}>{l("Έλεγχος αλλαγών","Review changes")}</button>}</fieldset>:(!error&&<p>{l("Φόρτωση…","Loading…")}</p>)}
 {data&&!data.editable&&<p>{l("Μόνο επιβεβαιωμένα μελλοντικά ραντεβού επεξεργάζονται.","Only future confirmed appointments can be edited.")}</p>}
 {error&&<p role="alert">{error}</p>}{(stale||!data&&error)&&<button className="btn-ghost" disabled={busy} onClick={()=>A(x=>x+1)}>{l("Επαναφόρτωση","Reload")}</button>}
 </div></main></div>;
}
