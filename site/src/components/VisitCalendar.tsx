"use client";
import {useEffect,useState} from "react";
import {inApp,native} from "@/lib/app";
import {useLang} from "./Lang";
export function VisitCalendar({id,title,starts,ends,address}:{id:string;title:string;starts:string;ends:string;address:string}){
 const el=useLang()==="el", start=new Date(starts),end=new Date(ends);
 const [app,setApp]=useState(false);useEffect(()=>setApp(inApp()),[]);
 const z=(d:Date)=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
 const desc=el?"Ώρα καταστήματος: Αθήνα. Για αλλαγές, ανοίξτε τα ραντεβού σας στο site.":"Salon time: Athens. Manage this appointment on the salon website.";
 const params=new URLSearchParams({uid:id,title,start:start.toISOString(),end:end.toISOString(),loc:address,desc});
 const g=new URLSearchParams({action:"TEMPLATE",text:title,dates:z(start)+"/"+z(end),ctz:"Europe/Athens",location:address,details:desc});
 const add=el?"Προσθήκη στο ημερολόγιο":"Add to calendar";
 const google="https://calendar.google.com/calendar/render?"+g;
 // A phone without a calendar app, or without permission, gets Google Calendar in the browser instead.
 const addInApp=async()=>{if(!await native("SalonCalendar","add",{title,start:start.getTime(),end:end.getTime(),location:address}))await native("Browser","open",{url:google});};
 return <div className="mt-5">{app?
  // In the app the phone's own calendar opens with everything filled in; nothing is read from it.
  <div className="flex justify-center"><button type="button" className="btn-primary" onClick={addInApp}>{add}</button></div>:
  <div className="flex flex-wrap justify-center gap-2"><a className="btn-primary" href={"/api/ics?"+params}>{add}</a><a className="btn-ghost" href={google} target="_blank" rel="noreferrer">Google Calendar</a></div>}
 <p className="mt-2 text-sm text-muted">{el?"Αν αλλάξετε ή ακυρώσετε το ραντεβού, ενημερώστε και το προσωπικό σας ημερολόγιο.":"If you move or cancel the appointment, update your personal calendar too."}</p></div>;
}
