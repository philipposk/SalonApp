// Isolated PostgreSQL-WASM test; no credentials, hosted database or network.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.EMILY_TEST_PGLITE || '@electric-sql/pglite');
const db=new PGlite(), sql=(text,args=[])=>db.query(text,args);
const one=async(...args)=>(await sql(...args)).rows[0];
const uuid=n=>`ddea3c50-7c5a-453c-af2e-${String(n).padStart(12,'0')}`;
const claim=async id=>(await one('select salon.site_claim_gallery_work($1) as id',[id])).id;
const review=async(id,approve)=>(await one('select salon.site_review_gallery_claim($1,$2) as state',[id,approve])).state;
async function role(name,actor='') {
 await db.exec('reset role'); if(name) await db.exec('set role '+name);
 await sql("select set_config('fixture.actor',$1,false)",[actor]);
}
try {
 await db.exec(`create role anon; create role authenticated;
   create schema salon; grant usage on schema salon to anon,authenticated;
   create table salon.site_staff(id text primary key, admin boolean, active boolean, listed boolean);
   insert into salon.site_staff values ('a',false,true,true),('b',false,true,true),('owner',true,true,true),('hidden',false,true,false),('past',false,false,true);
   create view salon.site_staff_public as select id from salon.site_staff where active and listed;
   create function salon.site_me() returns salon.site_staff language sql stable security definer set search_path=pg_catalog,salon as $$
      select * from salon.site_staff where id=coalesce(current_setting('fixture.actor',true),'') and active limit 1$$;
   create function salon.site_is_admin() returns boolean language sql stable as $$ select coalesce((salon.site_me()).admin,false) $$;
   create table salon.site_settings(id integer primary key,data jsonb,updated_at timestamptz not null default now());
   alter table salon.site_settings enable row level security;
   create policy public_read on salon.site_settings for select using(true);
   create policy admins_set on salon.site_settings for update using(salon.site_is_admin()) with check(salon.site_is_admin());
   grant select on salon.site_settings to anon,authenticated;grant update on salon.site_settings to authenticated;`);
 await db.exec(await readFile(new URL('../migrations/20261204030000_site_gallery_claims.sql',import.meta.url),'utf8'));
 await sql('insert into salon.site_settings values(1,$1,now())',[{salon:'fixture',gallery_media:{revision:7,items:[{id:uuid(1),title:'Haircut',technicianId:null},{id:uuid(2),title:'Nails',technicianId:null}]}}]);
 await role('anon');await assert.rejects(()=>claim(uuid(1)),/permission denied/); await assert.rejects(()=>sql('select * from salon.site_gallery_claims'),/permission denied/);
 for(const actor of ['hidden','past','']) {await role('authenticated',actor);await assert.rejects(()=>claim(uuid(1)),/not_authorized/);}
 await role('authenticated','a');const a=await claim(uuid(1));assert.equal(await claim(uuid(1)),a);
 await assert.rejects(()=>claim(uuid(99)),/not_available/);
 await assert.rejects(()=>review(a,true),/not_authorized/);
 await assert.rejects(()=>sql("update salon.site_gallery_claims set state='approved'"),/permission denied/);
 assert.equal((await sql("update salon.site_settings set data='{}' where id=1 returning id")).rows.length,0);
 await role('authenticated','b');const b=await claim(uuid(1));assert.notEqual(a,b);assert.equal((await sql('select id from salon.site_gallery_claims')).rows[0].id,b);
 const second=await claim(uuid(2));
 await role('authenticated','owner');assert.equal((await sql('select id from salon.site_gallery_claims')).rows.length,3);
 assert.equal(await review(a,true),'approved');assert.equal(await review(second,false),'declined');
 await assert.rejects(()=>review(b,true),/not_pending/);
 const {data}=await one('select data from salon.site_settings where id=1');
 assert.equal(data.salon,'fixture');assert.equal(data.gallery_media.revision,8);assert.equal(data.gallery_media.items[0].technicianId,'a');
 assert.equal(data.gallery_media.items[1].technicianId,null);
 await role('authenticated','b');await assert.rejects(()=>claim(uuid(1)),/not_available/);
 assert.deepEqual((await sql('select state from salon.site_gallery_claims order by id')).rows,[{state:'declined'},{state:'declined'}]);
 console.log('PASS: technician own-claims only; anonymous/no role denied; admin review atomically updates attribution and rejects competing claims.');
} finally {await db.close();}
