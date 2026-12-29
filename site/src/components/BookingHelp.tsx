"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {inApp} from "@/lib/app";
import {useLang} from "./Lang";
export function BookingHelp({phone,email}:{phone:string;email?:string}){
 const el=useLang()==="el";const [app,setApp]=useState(false);useEffect(()=>setApp(inApp()),[]);const tel=phone.replace(/[^+0-9]/g,"");
 return <section id="faq" aria-label="FAQ" className="card mt-6 p-5 text-left">
  <details><summary className="cursor-pointer font-medium">{el?"Δεν βρίσκω το ραντεβού μου. Τι κάνω;":"I can’t find my appointment. What should I do?"}</summary>
  <p className="mt-3 text-sm text-muted">{el?`Τα ραντεβού που κλείνετε online αποθηκεύονται ${app?"στην εφαρμογή":"σε αυτόν τον browser"}. Αν κλείσατε τηλεφωνικά ή από άλλη συσκευή, ανοίξτε τον προσωπικό σύνδεσμο της επιβεβαίωσης ή βρείτε τα στη σελίδα «Τα ραντεβού μου» με το email που δώσατε. Διαφορετικά, επικοινωνήστε με το κατάστημα για επιβεβαίωση, αλλαγή ή ακύρωση.`:`Online appointments are remembered in the ${app?"app":"browser you used"}. If you booked by phone or on another device, use the link in your confirmation, or find them under “My appointments” with the email you gave. Otherwise, contact the salon to confirm, change or cancel.`}</p>
  <div className="mt-3 flex flex-wrap gap-3">{tel&&<a href={`tel:${tel}`} className="btn-ghost">{el?"Καλέστε μας":"Call us"} · {phone}</a>}{email&&<a href={`mailto:${email}`} className="btn-ghost">{el?"Στείλτε email":"Email us"}</a>}{!email && <Link href="/visit" className="btn-ghost">{el?"Επικοινωνία":"Contact the salon"}</Link>}</div>
  </details></section>;
}
