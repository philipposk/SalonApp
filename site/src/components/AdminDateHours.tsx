"use client";
import {useEffect,useRef,useState} from "react";
import {sb} from "@/lib/supabase";
import {isoDay} from "@/lib/bookingWindow";
import {dateHoursPayload,draftFromHours,isHours,parseDateHours,validDate,type DateHours,type DateHoursDraft,type ExceptionMode} from "@/lib/dateHours";
import type {WeekHours} from "@/lib/types";
import {useLang} from "./Lang";

type Person={id:string;name:string};
// Deliberately separate from global booking window and weekly roster. Only a deliberate Save writes.
export function AdminDateHours({weekHours,fullyBooked,openDays,bookingWindowDays}:{weekHours:WeekHours|null;fullyBooked:boolean;openDays:string[];bookingWindowDays:number}) {
 const el=useLang()==="el", l=(g:string,e:string)=>el?g:e;
 const [people,setPeople]=useState<Person[]|null>(null),[peopleError,setPeopleError]=useState(false),[reloadPeople,setReloadPeople]=useState(0);
 const [staff,setStaff]=useState(""),[day,setDay]=useState(()=>isoDay(new Date()));
 const [loaded,setLoaded]=useState<{key:string;value:DateHours}|null>(null),[draft,setDraft]=useState<DateHoursDraft|null>(null);
 const [error,setError]=useState(""),[saved,setSaved]=useState(""),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[reload,setReload]=useState(0);
 const busy=useRef(false), generation=useRef(0);
 const today=isoDay(new Date()),lastDate=new Date(Date.parse(today+"T12:00:00Z")+365*86400000).toISOString().slice(0,10);
 const key=JSON.stringify([staff,day]),dateOK=validDate(day)&&day>=today&&day<=lastDate;
 const beyondWindow=validDate(day)&&day>=new Date(Date.parse(today+"T12:00:00Z")+bookingWindowDays*86400000).toISOString().slice(0,10);
 const salonHours=validDate(day)?weekHours?.[new Date(day+"T12:00:00Z").getUTCDay()]??null:null;
 const matches=loaded?.key===key, enabled=matches&&draft&&!saving&&!loading;
 const title=people?.find(p=>p.id===staff)?.name??staff;
 useEffect(()=>{
  let alive=true;const c=sb();setPeopleError(false);setPeople(null);
  if(!c){setPeopleError(true);return;}
  void Promise.resolve(c.from("site_staff").select("id,name").eq("active",true).eq("listed",true).order("sort")).then(({data,error})=>{
   if(!alive)return;
   if(error||!Array.isArray(data)||data.some(x=>typeof x.id!=="string"||typeof x.name!=="string")){setPeopleError(true);return;}
   setPeople(data as Person[]);setStaff(old=>data.some(x=>x.id===old)?old:"");
  }).catch(()=>{if(alive)setPeopleError(true);});
  return()=>{alive=false;};
 },[reloadPeople]);
 useEffect(()=>{
  const g=++generation.current;setLoaded(null);setDraft(null);setError("");setSaved("");setLoading(false);
  if(!staff||!dateOK)return;
  const c=sb();if(!c){setError(l("Χωρίς σύνδεση.","Not connected."));return;}
  setLoading(true);
  void Promise.resolve(c.rpc("site_admin_date_hours_get",{p_staff:staff,p_day:day})).then(({data,error})=>{
   if(g!==generation.current)return;setLoading(false);
   const v=parseDateHours(data);
   if(error||!v){setError(l("Δεν φορτώθηκε η διαθεσιμότητα της ημέρας. Κάνε επαναφόρτωση.","Couldn't load availability for this date. Reload."));return;}
   setLoaded({key,value:v});setDraft(draftFromHours(v,isHours(salonHours)?salonHours:undefined));
  }).catch(()=>{if(g===generation.current){setLoading(false);setError(l("Δεν φορτώθηκε η διαθεσιμότητα.","Couldn't load availability."));}});
  return()=>{generation.current++;};
 // Only refetch when identity/date/explicit reload changes. Updating global setting does not overwrite a draft.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,reload,dateOK,el]);
 const modify=(patch:Partial<DateHoursDraft>)=>{if(!enabled)return;setDraft(d=>d&&({...d,...patch}));setError("");setSaved("");};
 const mode=(m:ExceptionMode)=>modify({mode:m});
 async function save(){
  if(!enabled||busy.current||!draft||!dateOK)return;
  const payload=dateHoursPayload(staff,day,draft), c=sb();
  if(!payload||!c)return;
  busy.current=true;setSaving(true);setError("");setSaved("");
  try {
   const {data,error}=await c.rpc("site_admin_date_hours",payload);
   const v=parseDateHours(data);
   if(error||!v){
    const message=error?.message??"";
    setError(message.includes("appointment_conflict")?l("Υπάρχει ήδη ραντεβού εκτός του νέου ωραρίου. Δεν άλλαξε τίποτα.","A confirmed appointment is outside these hours. Nothing changed."):message.includes("outside_shop_hours")?l("Το ειδικό ωράριο πρέπει να είναι μέσα στο ωράριο του καταστήματος.","Special hours must be within the salon opening hours."):message.includes("invalid_date")?l("Επίλεξε ημερομηνία μέσα στο επόμενο έτος.","Choose a date within the next year."):message.includes("not_admin")?l("Απαιτείται πρόσβαση διαχειριστή.","Administrator access required."):message.includes("staff_missing")?l("Η τεχνίτρια δεν είναι πλέον διαθέσιμη. Επαναφόρτωσε.","This technician is no longer available. Reload."):message.includes("invalid_hours")?l("Μη έγκυρο ωράριο. Επίλεξε ώρα έναρξης πριν την ώρα λήξης.","Invalid hours. Choose an earlier opening time."):l("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.","Not saved. Try again."));
    return;
   }
   setLoaded({key,value:v});setDraft(draftFromHours(v,isHours(salonHours)?salonHours:undefined));setSaved(l("Αποθηκεύτηκε για τη συγκεκριμένη ημέρα.","Saved for this date."));
  }catch{setError(l("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.","Not saved. Try again."));}
  finally{busy.current=false;setSaving(false);}
 }
 const status=(v:DateHours)=>v.mode==="closed"?l("Κλειστή όλη την ημέρα","Closed all day"):v.mode==="weekly"?l("Εβδομαδιαίο πρόγραμμα","Weekly schedule"):l("Ειδικό ωράριο","Date-specific hours");
 const pill=(on:boolean)=>`min-h-12 rounded-xl border p-2 text-sm leading-tight ${on?"border-accent bg-accent text-accent-ink":"border-line bg-surface"} disabled:opacity-50`;
 return <section className="card p-3 sm:p-5 space-y-4 min-w-0" aria-label={l("Ειδικό ωράριο τεχνίτριας","Date-specific technician hours")}>
  <header><h2 className="font-semibold text-lg">{l("Ειδικό ωράριο για μία ημέρα","Special hours for one date")}</h2><p className="text-sm text-muted mt-1">{l("Άνοιξε ή κλείσε τη διαθεσιμότητα online για μία τεχνίτρια και μία ημερομηνία. Δεν αλλάζει το εβδομαδιαίο πρόγραμμα ή τα ήδη κλεισμένα ραντεβού.","Open or close online availability for one technician on one date. Does not change the weekly schedule or existing appointments.")}</p></header>
  <aside className="rounded-lg border border-line p-2 text-sm"><b>{l("Μόνο ένα ραντεβού;","Just one appointment?")}</b><p className="text-muted">{l("Η παρακάτω ρύθμιση ανοίγει online ώρες. Για μεμονωμένο ραντεβού μέσα στο υπάρχον ωράριο, χρησιμοποίησε το ταμείο ή την επεξεργασία ραντεβού. Η ιδιωτική κράτηση εκτός ωραρίου απαιτεί ξεχωριστή λειτουργία.","The controls below open online hours. For one appointment within current work hours, use the Desk or appointment editor. Booking privately outside work hours requires a separate feature.")}</p><a className="btn-ghost mt-1 text-sm" href="/staff/today">{l("Προβολή ραντεβού","Open Desk")}</a></aside>
  {peopleError?<div role="alert" className="text-sm">{l("Δεν φορτώθηκε η ομάδα.","Couldn't load staff.")} <button type="button" className="btn-ghost" onClick={()=>setReloadPeople(n=>n+1)}>{l("Ξανά","Retry")}</button></div>:<div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm min-w-0">{l("Τεχνίτρια","Technician")}<select aria-label={l("Τεχνίτρια","Technician")} className="input w-full min-w-0 mt-1" value={staff} disabled={saving||!people} onChange={e=>setStaff(e.target.value)}><option value="">{people?l("Επίλεξε","Choose"):l("Φόρτωση…","Loading…")}</option>{people?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="text-sm min-w-0">{l("Ημερομηνία","Date")}<input aria-label={l("Ημερομηνία","Date")} type="date" min={today} max={lastDate} className="input w-full min-w-0 mt-1" value={day} disabled={saving} onChange={e=>setDay(e.target.value)}/></label>
  </div>}
  {staff&&!dateOK&&<p role="alert" className="text-sm">{l("Επίλεξε ημερομηνία μέσα στο επόμενο έτος.","Choose a date within the next year.")}</p>}
  {loading&&<p role="status" className="text-sm text-muted">{l("Φόρτωση ημέρας…","Loading date…")}</p>}
  {dateOK&&staff&&fullyBooked&&!openDays.includes(day)&&<p className="text-sm rounded-lg border border-line p-2">{l("Η ημέρα είναι κλειστή για online κρατήσεις στο κατάστημα. Η ειδική ρύθμιση δεν την ανοίγει αυτόματα· αν θέλεις online κρατήσεις, άνοιξε ξεχωριστά την ημέρα στο ημερολόγιο παρακάτω.","The salon is closed for online booking on this date. Special hours do not reopen it; to take online bookings, independently open the date on the calendar below.")}</p>}
  {dateOK&&staff&&beyondWindow&&<p className="text-sm text-muted">{l("Η ημέρα είναι εκτός του τρέχοντος χρονικού ορίου online κρατήσεων.","This date is outside the current online booking window.")}</p>}
  {dateOK&&staff&&weekHours&&!salonHours&&<p className="text-sm text-muted">{l("Το κατάστημα είναι κλειστό τη συγκεκριμένη ημέρα της εβδομάδας.","The salon is closed on this weekday.")}</p>}
  {matches&&draft&&<div className="space-y-3">
    <p className="text-sm text-muted">{l("Αποθηκευμένο:","Saved:")} <b>{status(loaded.value)}</b>{loaded.value.hours&&` · ${loaded.value.hours.open}–${loaded.value.hours.close}`}</p>
    <div className="grid grid-cols-3 gap-1">
     <button type="button" disabled={!enabled} aria-pressed={draft.mode==="open"} className={pill(draft.mode==="open")} onClick={()=>mode("open")}>{l("Άνοιγμα ωρών","Open hours")}</button>
     <button type="button" disabled={!enabled} aria-pressed={draft.mode==="closed"} className={pill(draft.mode==="closed")} onClick={()=>mode("closed")}>{l("Κλείσιμο ημέρας","Close day")}</button>
     <button type="button" disabled={!enabled} aria-pressed={draft.mode==="weekly"} className={pill(draft.mode==="weekly")} onClick={()=>mode("weekly")}>{l("Εβδομαδιαίο","Weekly")}</button>
    </div>
    {draft.mode==="open"&&<>
      {isHours(salonHours)&&<button type="button" disabled={!enabled} onClick={()=>modify({mode:"open",...salonHours})} className="btn-ghost w-full text-sm">{l("Όλο το ωράριο καταστήματος","Entire salon day")} · {salonHours.open}–{salonHours.close}</button>}
      <div className="grid grid-cols-2 gap-3">
       <label className="text-sm min-w-0">{l("Από","From")}<input aria-label={l("Από","From")} type="time" value={draft.open} className="input w-full min-w-0 mt-1" disabled={!enabled} onChange={e=>modify({open:e.target.value})}/></label>
       <label className="text-sm min-w-0">{l("Έως","Until")}<input aria-label={l("Έως","Until")} type="time" value={draft.close} className="input w-full min-w-0 mt-1" disabled={!enabled} onChange={e=>modify({close:e.target.value})}/></label>
      </div>
      {!isHours(draft)&&<p role="alert" className="text-sm">{l("Η λήξη πρέπει να είναι μετά την έναρξη.","Closing must be after opening.")}</p>}
    </>}
    {draft.mode==="weekly"&&<p className="text-sm text-muted">{l("Κατάργηση της ειδικής ρύθμισης και επιστροφή στο εβδομαδιαίο πρόγραμμα για αυτή την ημερομηνία.","Remove the date override and restore the weekly schedule for this date.")}</p>}
    {draft.mode==="closed"&&<p className="text-sm text-muted">{l("Δεν θα προσφέρονται νέα ραντεβού για την τεχνίτρια αυτή τη μέρα.","No new appointments for this technician on this date.")}</p>}
    <button type="button" onClick={save} disabled={!enabled||!dateHoursPayload(staff,day,draft)} className="btn-primary w-full disabled:opacity-50">{saving?l("Αποθήκευση…","Saving…"):l("Αποθήκευση ημέρας","Save this date")}</button>
    <p className="text-xs text-muted text-center">{title} · {day}</p>
  </div>}
  {error&&<div role="alert" className="text-sm border border-line rounded-lg p-2">{error}{!matches&&<button type="button" className="btn-ghost mt-1" onClick={()=>setReload(n=>n+1)}>{l("Επαναφόρτωση","Reload")}</button>}</div>}
  {saved&&<p role="status" className="text-sm font-medium">{saved} {title} · {day}</p>}
 </section>;
}
