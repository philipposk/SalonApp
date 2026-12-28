const assert=require("node:assert/strict"), fs=require("node:fs");
const {PGlite}=require("@electric-sql/pglite"), ICAL=require("ical.js");
let count=0;function test(c,msg){assert(c,msg);count++;console.log("PASS",msg);}
(async()=>{
const db=new PGlite();
await db.exec(`create schema salon;create role anon;create role authenticated;create role outsider;grant usage on schema salon to anon,authenticated,outsider;
create table salon.site_staff(id text primary key,name text);
create table salon.site_bookings(id uuid primary key,starts_at timestamptz,ends_at timestamptz,status text,staff_id text,service_names text,service_ids text[],manage_token text,kind text,customer_phone text);
insert into salon.site_staff values('s','Fixture');
insert into salon.site_bookings select ('00000000-0000-0000-0000-00000000000'||i)::uuid,now()+(case when i=3 then -1 else 1 end)*interval '2 days',now()+interval '2 days 30 mins',case when i=4 then 'cancelled' else 'confirmed' end,'s','Service',array['sku'],repeat(i::text,32),case when i=5 then 'block' else 'booking' end,'not exposed' from generate_series(1,5)i;`);
await db.exec(fs.readFileSync("supabase/migrations/20261228035016_site_customer_visit.sql","utf8"));
const read=async(i,t)=>(await db.query("select * from salon.site_customer_visit($1::uuid,$2)",["00000000-0000-0000-0000-00000000000"+i,t])).rows;
await db.exec("set role anon");
const v=await read(1,"1".repeat(32));test(v.length===1 && !!v[0].ends_at,"paired capability reads authoritative upcoming start and end");
test(!Object.keys(v[0]).some(k=>/token|phone|customer|email|notes/.test(k)),"SQL projection contains no credential or contact details");
for(const [i,t,label] of [[1,"2".repeat(32),"other reservation key"],[1,"1","partial key"],[3,"3".repeat(32),"expired"],[4,"4".repeat(32),"cancelled"],[5,"5".repeat(32),"staff block"]]) test((await read(i,t)).length===0,label+" has no result");
await db.exec("reset role;set role outsider");let forbidden=false;try{await read(1,"1".repeat(32))}catch(e){forbidden=e.code==="42501"}test(forbidden,"ungranted role cannot invoke");
await db.exec("reset role;set role authenticated");test((await read(2,"2".repeat(32))).length===1,"authenticated only with that appointment credential");await db.close();
for(const [date,instant,wall] of [["winter","2027-01-13T08:00:00Z","10:00"],["summer","2027-06-13T07:00:00Z","10:00"],["DST before","2027-03-28T00:30:00Z","02:30"],["DST after","2027-03-28T01:30:00Z","04:30"]]){
 const start=new Date(instant),end=new Date(+start+30*60000),uid="627a7ca2-99bb-4724-9217-4bb4895a15ed";
 const url=(process.env.EMILY_LOCAL_TEST_ORIGIN||"http://localhost:45222")+"/api/ics?"+new URLSearchParams({uid,title:"Emily Nail Bar · Δοκιμή",start:start.toISOString(),end:end.toISOString(),loc:"Κύπρου 6",desc:"Ώρα Αθήνας"});
 const r=await fetch(url);test(r.ok&&r.headers.get("content-type").includes("text/calendar"),date+" real downloadable ICS");
 const doc=new ICAL.Component(ICAL.parse(await r.text())),event=new ICAL.Event(doc.getFirstSubcomponent("vevent"));
 test(+event.startDate.toJSDate()===+start&&+event.endDate.toJSDate()===+end,date+" parser reconstructed exact instants");
 test(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Athens",hour:"2-digit",minute:"2-digit"}).format(event.startDate.toJSDate())===wall,date+" Athens wall clock");
 test(event.component.getAllSubcomponents("valarm").length===1 && event.uid.includes(uid),date+" stable calendar ID and alarm");
}
console.log("PASSED",count);
})().catch(e=>{console.error(e);process.exit(1)});
