"use client";
import {useLang} from "./Lang";
export function VisitCalendar({id,title,starts,ends,address}:{id:string;title:string;starts:string;ends:string;address:string}){
 const el=useLang()==="el", start=new Date(starts),end=new Date(ends);
 const z=(d:Date)=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
 const desc=el?"Ώρα καταστήματος: Αθήνα. Για αλλαγές, ανοίξτε τα ραντεβού σας στο site.":"Salon time: Athens. Manage this appointment on the salon website.";
 const params=new URLSearchParams({uid:id,title,start:start.toISOString(),end:end.toISOString(),loc:address,desc});
 const g=new URLSearchParams({action:"TEMPLATE",text:title,dates:z(start)+"/"+z(end),ctz:"Europe/Athens",location:address,details:desc});
 return <div className="mt-5"><div className="flex flex-wrap justify-center gap-2"><a className="btn-primary" href={"/api/ics?"+params}>{el?"Προσθήκη στο ημερολόγιο":"Add to calendar"}</a><a className="btn-ghost" href={"https://calendar.google.com/calendar/render?"+g} target="_blank" rel="noreferrer">Google Calendar</a></div>
 <p className="mt-2 text-sm text-muted">{el?"Αν αλλάξετε ή ακυρώσετε το ραντεβού, ενημερώστε και το προσωπικό σας ημερολόγιο.":"If you move or cancel the appointment, update your personal calendar too."}</p></div>;
}
