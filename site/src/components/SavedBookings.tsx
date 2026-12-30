"use client";
import { LoadingRows } from "./Skeleton";
import Link from "next/link";
import {useEffect,useState} from "react";
import {deviceAction, type DeviceVisit,myLabel} from "@/lib/deviceBookings";
import {isTeamDevice} from "@/lib/track";
import {fmtDay,fmtTime} from "@/lib/slots";
import {locale} from "@/lib/i18n";
import {useLang} from "./Lang";
import {BookingHelp} from "./BookingHelp";
import {FindBookings} from "./FindBookings";
import {VisitCalendar} from "./VisitCalendar";
import {AppReminders} from "./AppReminders";
import {ClientWidget} from "./ClientWidget";
import {inApp} from "@/lib/app";
export function SavedBookings({phone,email,address,name,wa,sms=false,oldLink=false}:{phone:string;email:string;address:string;name:string;wa:string|null;sms?:boolean;oldLink?:boolean}){
 const lang=useLang(),el=lang==="el";
 const [shared,setShared]=useState(false);
 const [list,setList]=useState<DeviceVisit[]|null>(null),[issue,setIssue]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let seq=0,live=true;const load=async()=>{const n=++seq;setList(null);setIssue(false);
   if(isTeamDevice()){setShared(true);setList([]);void deviceAction("team");return;}
   const r=await deviceAction("list");if(!live||n!==seq)return;
   setIssue(!r.ok);setShared(!!r.shared||isTeamDevice());setList(isTeamDevice()||r.shared?[]:r.items||[]);
  };void load();const resume=()=>{if(document.visibilityState==="visible")void load();};
  window.addEventListener("pageshow",load);window.addEventListener("storage",load);document.addEventListener("visibilitychange",resume);
  return()=>{live=false;window.removeEventListener("pageshow",load);window.removeEventListener("storage",load);document.removeEventListener("visibilitychange",resume);};
 },[retry]);
 async function forget(){if(!confirm(el?"Να αφαιρεθούν τα ραντεβού από αυτή τη συσκευή; Οι κρατήσεις δεν θα ακυρωθούν.":"Forget the appointments on this device? This will not cancel them."))return;
 const r=await deviceAction("forget");if(r.ok)setRetry(x=>x+1);else setIssue(true);}
 return <main className="container-x max-w-xl py-12"><h1 className="title text-2xl">{myLabel(lang)}</h1>
 {oldLink&&<p role="status" className="card mt-4 p-5">{el?"Αυτός ο σύνδεσμος δεν ισχύει πια ή δεν αντιγράφηκε ολόκληρος. Αν έχετε επερχόμενο ραντεβού, βρείτε το εδώ ή καλέστε μας.":"This link no longer works or wasn't copied in full. If you have an upcoming appointment, find it here or call us."}</p>}
 {list===null?<LoadingRows className="mt-4" label={el?"Φόρτωση…":"Loading…"}/>:
 issue?<div role="status" className="mt-4">{el?"Δεν μπορέσαμε να φορτώσουμε τα ραντεβού.":"Could not load your appointments."} <button className="underline" onClick={()=>setRetry(x=>x+1)}>{el?"Δοκιμάστε ξανά":"Try again"}</button></div>:
 shared?<p className="mt-4">{el?"Αυτή η συσκευή χρησιμοποιείται από την ομάδα. Για την ασφάλεια των πελατών, δεν κρατά προσωπικά ραντεβού ακόμη και μετά την αποσύνδεση. Χρησιμοποιήστε το προσωπικό σας κινητό για να αποθηκεύσετε κρατήσεις.":"This device is used by the salon team. To protect clients, it does not save personal appointments even after sign-out. Use your personal phone to save bookings."}</p>:
 list.length===0?<p className="mt-4">{el?`Δεν βρέθηκε επερχόμενο ραντεβού ${inApp()?"στην εφαρμογή":"σε αυτόν τον browser"}.`:`No upcoming appointments were found in this ${inApp()?"app":"browser"}.`}</p>:
 <><ul>{list.map(b=><li key={b.id} className="card mt-4 p-5"><p className="font-medium">{b.services}</p><p>{fmtDay(new Date(b.starts_at),locale(lang))} · {fmtTime(new Date(b.starts_at))} · {b.staff_name}</p>
 <Link href={"/book/manage?id="+b.id} className="mt-3 inline-block underline">{el?"Διαχείριση ραντεβού":"Manage appointment"}</Link>
 <VisitCalendar id={b.id} title={name+" · "+b.services} starts={b.starts_at} ends={b.ends_at} address={address}/></li>)}</ul>
 <button onClick={forget} className="mt-4 text-sm underline">{el?"Διαγραφή από αυτή τη συσκευή":"Forget on this device"}</button></>}
 {list!==null&&!issue&&!shared&&<><AppReminders/><ClientWidget/></>}
 {!shared&&<FindBookings wa={wa} sms={sms} onFound={()=>setRetry(x=>x+1)}/>}
 <BookingHelp phone={phone} email={email}/></main>;
}
