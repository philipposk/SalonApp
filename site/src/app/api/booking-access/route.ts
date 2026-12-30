import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sb } from "@/lib/supabase";
import { cancelBooking, rescheduleBooking } from "@/lib/data";
import { teamMarker, type DeviceVisit } from "@/lib/deviceBookings";
import { validDay } from "@/lib/availability";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const prefix="__Host-emily-visit-";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i, secret=/^[0-9a-f]{32}$/;
const linkKey=/^[0-9a-f]{32}$/, mail=/^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$/i;
const max=12;
const opts={secure:true,httpOnly:true,sameSite:"strict" as const,path:"/"};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{
 "Cache-Control":"private, no-store","Vary":"Cookie, Origin","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff"}});
const missing=()=>reply({ok:false,error:"notFound"},404);
const failed=()=>reply({ok:false,error:"unavailable"},503);
async function visit(id:string,token:string):Promise<DeviceVisit|null>{
 const c=sb();if(!c)throw Error();
 const {data,error}=await c.rpc("site_customer_visit",{p_id:id,p_token:token});
 if(error)throw Error();
 const v=Array.isArray(data)?data[0]:data;
 if(!v||v.id!==id||v.status!=="confirmed"||Date.parse(v.starts_at)<=Date.now())return null;
 return {id:v.id,starts_at:v.starts_at,ends_at:v.ends_at,status:v.status,staff_id:v.staff_id,staff_name:v.staff_name,services:v.services,service_ids:v.service_ids};
}
function give(r:NextResponse,id:string,token:string,until:string){
 const age=Math.ceil((Date.parse(until)-Date.now())/1000);
 if(!Number.isFinite(age)||age<=0)return;
 r.cookies.set(prefix+id,token,{...opts,maxAge:Math.min(age,100*86400)});
}
// Is this the code that was emailed to this address? Asked with a client of its own: the shared one would
// keep the visitor's sign-in and use it for everybody. The sign-in itself is not needed, so it ends here.
async function codeOk(email:string,token:string){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)throw Error();
 const own=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data,error}=await own.auth.verifyOtp({email,token,type:"email"});
 if(error){if((error.status??500)>=500||error.status===0)throw Error();return false;}
 if(data.session)await own.auth.signOut({scope:"local"}).catch(()=>{});
 return data.user?.email?.toLowerCase()===email;
}
type Row=DeviceVisit&{manage_token:string};
type Found={upcoming:Row[];past:{starts_at:string;staff_name:string;services:string}[]};
/** The device gets the same key per appointment as when booking on it. The keys stay in HTTP-only cookies. */
function found(f:Found,saved:{name:string}[]){
 const items=f.upcoming.filter(v=>uuid.test(v.id)&&secret.test(v.manage_token)).slice(0,max);
 const r=reply({ok:true,past:f.past,items:items.map(v=>({id:v.id,starts_at:v.starts_at,ends_at:v.ends_at,status:v.status,staff_id:v.staff_id,staff_name:v.staff_name,services:v.services,service_ids:v.service_ids}))});
 const others=saved.filter(c=>!items.some(v=>prefix+v.id===c.name));
 others.slice(0,Math.max(0,others.length+items.length-max)).forEach(c=>expire(r,c.name));
 items.forEach(v=>give(r,v.id,v.manage_token,v.starts_at));
 return r;
}
function expire(r:NextResponse,k:string){r.cookies.set(k,"",{...opts,maxAge:0});}
export async function POST(req:NextRequest){
 if(process.env.NEXT_PUBLIC_DEVICE_BOOKINGS==="0")return failed();
 if(req.headers.get("origin")!==req.nextUrl.origin||req.headers.get("sec-fetch-site")==="cross-site"||
   req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({ok:false},403);
 if(Number(req.headers.get("content-length"))>2048)return reply({ok:false},413);
 let b;try{const raw=await req.text();if(raw.length>2048)return reply({ok:false},413);b=JSON.parse(raw);}catch{return reply({ok:false},400);}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({ok:false},400);
 const saved=req.cookies.getAll().filter(c=>c.name.startsWith(prefix)&&uuid.test(c.name.slice(prefix.length))&&secret.test(c.value)).slice(0,max+1);
 if(b.action==="forget"||b.action==="team"||req.cookies.has(teamMarker)){
  const allowed=["forget","team","list"].includes(b.action);
  const r=allowed?reply({ok:true,shared:b.action==="team"||req.cookies.has(teamMarker),items:[]}):missing();
  saved.forEach(c=>expire(r,c.name));
  if(b.action==="team")r.cookies.set(teamMarker,"1",{...opts,maxAge:365*86400});return r;
 }
 try{
  if(b.action==="list"){
   const results=await Promise.all(saved.map(c=>visit(c.name.slice(prefix.length),c.value)));
   const items=results.filter((v):v is DeviceVisit=>!!v).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
   const r=reply({ok:true,items});results.forEach((v,i)=>{if(!v)expire(r,saved[i].name);});return r;
  }
  const p_secret=process.env.TRYON_SECRET||"";
  if(b.action==="open"){
   if(typeof b.key!=="string"||!linkKey.test(b.key))return reply({ok:false,error:"expired"},404);
   const c=sb();if(!c||!p_secret)return failed();
   const {data,error}=await c.rpc("site_find_open",{p_secret,p_key:b.key});if(error)return failed();
   return data?found(data as Found,saved):reply({ok:false,error:"expired"},404);
  }
  if(b.action==="code"){
   const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
   if(!mail.test(email)||email.length>200||typeof b.code!=="string"||!/^\d{6,10}$/.test(b.code))return reply({ok:false,error:"bad_code"},400);
   const c=sb();if(!c||!p_secret)return failed();
   const p_ip=req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0].trim()||"";
   const may=await c.rpc("site_find_try",{p_secret,p_email:email,p_ip});if(may.error)return failed();
   if(may.data!==true)return reply({ok:false,error:"too_many"},429);
   if(!(await codeOk(email,b.code)))return reply({ok:false,error:"bad_code"},403);
   const {data,error}=await c.rpc("site_find_email",{p_secret,p_email:email});
   return error||!data?failed():found(data as Found,saved);
  }
  if(b.action==="sms"){ // the answer never says whether this phone has a booking
   const phone=typeof b.phone==="string"?b.phone.trim():"";
   if(!/^[0-9+(). -]{10,20}$/.test(phone))return reply({ok:false,error:"bad_phone"},400);
   const c=sb();if(!c||!p_secret)return failed();
   const p_ip=req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0].trim()||"";
   const {data,error}=await c.rpc("site_find_sms",{p_secret,p_phone:phone,p_ip});
   if(error||data==="off")return failed();
   return data==="ok"?reply({ok:true}):reply({ok:false,error:data},data==="too_many"?429:400);
  }
  if(typeof b.id!=="string"||!uuid.test(b.id))return missing();
  const id=b.id;
  if(b.action==="remember"){
   if(typeof b.token!=="string"||!secret.test(b.token))return missing();
   const v=await visit(id,b.token);if(!v)return missing();
   const r=reply({ok:true});give(r,id,b.token,v.starts_at);
   if(saved.length>=max&&!saved.some(c=>c.name===prefix+id))expire(r,saved[0].name);
   return r;
  }
  const token=req.cookies.get(prefix+id)?.value;
  if(!token||!secret.test(token))return missing();
  const v=await visit(id,token);if(!v)return missing();
  if(b.action==="detail")return reply({ok:true,booking:v});
  if(b.action==="times"){
   const d=b.from,days=b.days,artist=b.artist;
   if(typeof d!=="string"||!validDay(d)||!Number.isInteger(days)||days<1||days>14||
     (artist!==null&&(typeof artist!=="string"||artist.length>100)))return reply({ok:false},400);
   const c=sb();if(!c)return failed();
   const params={p_from:d,p_days:days,p_artist:artist,p_service_ids:v.service_ids,p_id:id,p_token:token};
   const v2=await c.rpc("site_date_available_starts_v2",params);
   const {data,error}=v2.error?.code==="PGRST202"?await c.rpc("site_date_available_starts",params):v2;
   return error?failed():reply({ok:true,times:data});
  }
  if(b.action==="cancel"){
   const result=await cancelBooking(id,token);if(!result.ok)return reply(result,409);
   // Legacy SQL returns void even if the status guard did not match.
   const c=sb();const check=c&&await c.rpc("site_lookup_full",{p_id:id,p_token:token});
   if(!check||check.error||check.data?.[0]?.status!=="cancelled")return failed();
   const r=reply({ok:true});expire(r,prefix+id);return r;
  }
  if(b.action==="move"){
   if(typeof b.start!=="string"||!Number.isFinite(Date.parse(b.start))||
      (b.artist!==null&&(typeof b.artist!=="string"||b.artist.length>100)))return reply({ok:false},400);
   const n=await rescheduleBooking(id,token,b.artist,b.start);
   if(!n.ok)return reply(n,409);
   if(!n.token||!uuid.test(n.id)||!secret.test(n.token))return failed();
   // Only the existing atomic booking RPC changes data. The replacement key stays HTTP-only.
   const r=reply({ok:true,replacement:{...v,id:n.id,staff_id:n.staff_id,staff_name:n.staff_name,starts_at:n.starts_at,ends_at:n.ends_at}});
   if(n.id!==id)expire(r,prefix+id);give(r,n.id,n.token,n.starts_at);return r;
  }
  return reply({ok:false},400);
 }catch{return failed();}
}
