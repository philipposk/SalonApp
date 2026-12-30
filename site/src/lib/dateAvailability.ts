import { sb } from "./supabase";
import { freeDays, type AvailDay } from "./availability";
import { isoDay } from "./bookingWindow";
import type { Service, SalonSettings, Staff } from "./types";
import { getBusy } from "./data";
export type DateAvailabilityQuery={settings:SalonSettings;services:Service[];staff:Staff[];ids:string[];artist:string|null;days:Date[];move?:{id:string;token:string}};
type Read=(params:Record<string,unknown>)=>Promise<unknown[]|null>;
export async function readDateStarts(q:DateAvailabilityQuery,read:Read):Promise<AvailDay[]|null>{
 const result:AvailDay[]=[];
 const parts:string[][]=[];
 for(let i=0;i<q.days.length;i+=14)parts.push(q.days.slice(i,i+14).map(isoDay));
 // All parts at once: one after the other, a client on a slow phone waits for each of them.
 const answers=await Promise.all(parts.map(days=>read({p_service_ids:q.ids,p_artist:q.artist,p_from:days[0],p_days:days.length,p_id:q.move?.id??null,p_token:q.move?.token??null})));
 for(const [i,days] of parts.entries()){
  const rows=answers[i];
  if(!Array.isArray(rows)||rows.length!==days.length)return null;
  for(let n=0;n<days.length;n++){
   const r=rows[n];
   if(!r||typeof r!=="object"||!([2,3].includes(Object.keys(r).length))||!("day" in r)||r.day!==days[n]||!("starts_at" in r)||!Array.isArray(r.starts_at))return null;
   const times=r.starts_at.map(x=>typeof x==="string"?new Date(x):new Date(NaN));
   if(times.some(d=>!Number.isFinite(+d)||isoDay(d)!==days[n]))return null;
   const unique=[...new Set(times.map(Number))].sort((a,b)=>a-b);
   // Legacy v1 provided starts only. It cannot distinguish an actual closure from a full day.
   const status="status" in r?r.status:(unique.length?"free":"unavailable");
   if(Object.keys(r).some(k=>!["day","status","starts_at"].includes(k))||
      (status!=="free"&&status!=="full"&&status!=="closed"&&status!=="unavailable")||
      ((status==="free")!==Boolean(unique.length)))return null;
   result.push({date:days[n],status,slots:unique.map(t=>({start:new Date(t),staffIds:[]}))});
  }
 }
 return result;
}
export async function getDateStarts(q:DateAvailabilityQuery):Promise<AvailDay[]|null>{
 const c=sb();
 if(!c){
  if(process.env.NODE_ENV==="production")return null;
  const busy=await getBusy(new Date(+q.days[0]-86400000).toISOString(),new Date(+q.days[q.days.length-1]+86400000).toISOString());
  return busy?freeDays({settings:q.settings,services:q.services,staff:q.staff,busy,serviceIds:q.ids,staffId:q.artist}):null;
 }
 return readDateStarts(q,async params=>{
  const v2=await c.rpc("site_date_available_starts_v2",params);
  // Additive rollout/rollback only: an absent v2 must not break v1 booking availability.
  const {data,error}=v2.error?.code==="PGRST202"?await c.rpc("site_date_available_starts",params):v2;
  return error?null:data as unknown[]|null;
 });
}
