"use client";
import {useEffect,useMemo,useState} from "react";
import {sb} from "./supabase";
import type {Slot} from "./slots";
export type AppointmentChoice = "fixed"|"named"|"flexible";
export function explicitChoice(enabled:boolean,staffId:string|null,consent:boolean):AppointmentChoice {
 return !enabled?"fixed":staffId&&staffId!=="any"?"named":consent?"flexible":"fixed";
}
export function usePriorityState() {
 const [enabled,setEnabled]=useState<boolean|null>(null);
 useEffect(()=>{
  let active=true; let serial=0;
  async function load(){const mine=++serial;try{const c=sb();if(!c){if(active)setEnabled(false);return;}const {data,error}=await c.rpc("site_priority_enabled").abortSignal(AbortSignal.timeout(5000));if(active&&mine===serial)setEnabled(!error&&data===true)}catch{if(active&&mine===serial)setEnabled(false)}}
  void load();window.addEventListener("focus",load);const timer=window.setInterval(load,30000);
  return()=>{active=false;window.removeEventListener("focus",load);clearInterval(timer)};
 },[]);
 return enabled;
}
export function usePriorityEnabled(){return usePriorityState()===true;}
export function useNamedPriorityStarts(enabled:boolean,staff:string|null,ids:string[],from:string,days:number,refreshKey=0){
 const key=enabled&&staff&&staff!=="any"&&ids.length&&from&&days>0?JSON.stringify([staff,ids,from,days,refreshKey]):"";
 const [answer,setAnswer]=useState<{key:string;starts:string[]}>({key:"",starts:[]});
 useEffect(()=>{
  if(!key)return;
  let active=true;
  const [who,services,first,count]=JSON.parse(key) as [string,string[],string,number,number];
  const c=sb();if(!c)return;
  c.rpc("site_named_priority_starts",{p_service_ids:services,p_staff:who,p_from:first,p_days:count}).then(({data,error})=>{
   if(active)setAnswer({key,starts:!error&&Array.isArray(data)?data.map((r:{starts_at:string})=>r.starts_at).filter(t=>Number.isFinite(Date.parse(t))):[]});
  },()=>{if(active)setAnswer({key,starts:[]})});
  return()=>{active=false};
 },[key]);
 return useMemo(()=>key&&answer.key===key?answer.starts:[],[key,answer]);
}
export function mergeNamedPriorityStarts(slots:Slot[],starts:string[],staff:string|null,accept:(d:Date)=>boolean):Slot[] {
 if(!staff||staff==="any"||!starts.length)return slots;
 const map=new Map(slots.map(s=>[s.start.getTime(),s]));
 for(const iso of starts){const d=new Date(iso);if(Number.isFinite(d.getTime())&&accept(d)&&!map.has(d.getTime()))map.set(d.getTime(),{start:d,staffIds:[staff]})}
 return [...map.values()].sort((a,b)=>a.start.getTime()-b.start.getTime());
}
export const noPreferenceLabel=(el:boolean)=>el?"Χωρίς προτίμηση τεχνίτριας":"Any qualified technician";
export const consentLabel=(el:boolean,desk=false)=>el?(desk?"Η πελάτισσα επιβεβαίωσε ότι δεν έχει προτίμηση τεχνίτριας.":"Δεν έχω προτίμηση τεχνίτριας.")+( " Η τεχνίτρια μπορεί να αλλάξει, χωρίς αλλαγή της ώρας ή της υπηρεσίας."):(desk?"The client confirmed no technician preference. ":"I have no technician preference. ")+"The technician may change, but the appointment time and services stay the same.";
export const preferenceLabel=(value:boolean|null|undefined,staff:string,el:boolean)=>value===true?noPreferenceLabel(el):value===false?staff:staff==="Any technician / Χωρίς προτίμηση"?noPreferenceLabel(el):staff;
