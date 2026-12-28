import type { BookingInfo } from "./data";
export const deviceBookingsEnabled = process.env.NEXT_PUBLIC_DEVICE_BOOKINGS !== "0";
export const accessPath = "/api/booking-access";
export const teamMarker = "__Host-emily-salon-device";
export type DeviceVisit=BookingInfo & {ends_at:string};
export type AccessResponse={ok:boolean;error?:string;items?:DeviceVisit[];booking?:DeviceVisit;times?:unknown[];replacement?:DeviceVisit;remembered?:boolean;shared?:boolean};
export async function deviceAction(action:string, fields:Record<string,unknown>={}):Promise<AccessResponse>{
 try{
  const r=await fetch(accessPath,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(12000)});
  return await r.json() as AccessResponse;
 }catch{return {ok:false,error:"unavailable"};}
}
export const myLabel=(lang:string)=>lang==="el"?"Τα ραντεβού μου":"My appointments";
