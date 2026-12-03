// Isolated PostgreSQL/WASM semantics; no provider, credentials or hosted DB.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.EMILY_TEST_PGLITE || '@electric-sql/pglite');
const db = new PGlite();
const sql = (text, args = []) => db.query(text, args);
const one = async (text, args) => (await sql(text, args)).rows[0];
const profile = 'openai:gpt-image-2.6-sunburst:edit:medium:low:1024x1024:n1:jpeg768:v1';
const bucket = n => n.toString(16).padStart(64,'0');
const req = n => 'fb73b9b8-d85c-49cc-a563-' + String(n).padStart(12,'0');
const gate = async (id,browser=1,account=null,key='fixture-only',shape=profile) => (await one(
  'SELECT salon.site_tryon_lifetime_gate($1,$2,$3,$4,$5) AS data',[key,shape,id===null?null:req(id),bucket(browser),account===null?null:bucket(account+1000)])).data;
const observe = async (id,output=200,key='fixture-only') => (await one('SELECT salon.site_tryon_lifetime_observe($1,$2,100,100,$3) AS recorded',[key,req(id),output])).recorded;
const count = async name => Number((await one(`SELECT count(*) AS n FROM salon.site_tryon_lifetime_${name}`)).n);
const status = async () => (await one('SELECT salon.site_tryon_lifetime_admin_status() AS data')).data;
const settings = async (...args) => (await one('SELECT salon.site_tryon_lifetime_admin_settings($1,$2,$3,$4,$5) AS data',args)).data;
const role = async (name,admin=false) => {await db.exec('RESET ROLE');if(name)await db.exec('SET ROLE '+name);await sql("SELECT set_config('emily.test_is_admin',$1,false)",[admin?'1':'0']);};
try {
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA salon; GRANT USAGE ON SCHEMA salon TO anon,authenticated,service_role;
  CREATE FUNCTION salon.site_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $sql$
    SELECT coalesce(current_setting('emily.test_is_admin',true)='1',false) $sql$;`);
 for(const name of ['20261203_site_tryon.sql','20261203162000_site_tryon_paid_quota.sql','20261203185000_site_tryon_lifetime_budget.sql'])
  await db.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
 await sql("INSERT INTO salon.site_tryon_config VALUES(1,encode(sha256(convert_to('fixture-only','UTF8')),'hex'))");
 await role('anon');assert.equal((await gate(null)).reason,'unavailable');
 await assert.rejects(status,/permission denied/); await assert.rejects(()=>settings(59,2,2,599,4999),/permission denied/);
 await assert.rejects(()=>count('usage'),/permission denied/);await assert.rejects(()=>count('six_alerts'),/permission denied/);
 await role('service_role');await assert.rejects(()=>count('account_days'),/permission denied/);
 await role('authenticated');await assert.rejects(status,/Not authorized/);await assert.rejects(()=>settings(60,3,3,600,5000),/Not authorized/);
 await role('authenticated',true);assert.equal((await status()).armed,false);
 for(const values of [[61,3,3,600,5000],[60,4,3,600,5000],[60,3,4,600,5000],[60,3,3,601,5000],[60,3,3,600,5001],[60,3,null,600,5000]])
   await assert.rejects(()=>settings(...values),/Outside approved/);
 await role(null);
 // Fixture-only unit: $0.20 × 1.24 all-in → €0.248 rounded up to 25 cents.
 await assert.rejects(()=>sql('UPDATE salon.site_tryon_lifetime_policy SET enabled = true'),/check constraint/);
 await sql(`UPDATE salon.site_tryon_lifetime_policy SET enabled=true, opening_cents=1975,
   opening_day_utc=(now() AT TIME ZONE 'UTC')::date, opening_day_cents=550, opening_day_attempts=12,
   unit_max_usd_micros=200000,eur_per_usd_max_ppm=1000000,all_in_markup_max_ppm=1240000,
   profile=$1,pricing_expires_at=now()+interval '1 day'`,[profile]);
 await role('anon');
 assert.equal((await gate(1,1,null,'bad')).reason,'unavailable');assert.equal((await gate(1,1,null,'fixture-only','wrong-profile')).reason,'unavailable');
 const prior=await gate(null);assert.equal(prior.left,2);assert.equal(prior.alert_threshold_crossed,false);assert.equal(new Date(prior.reset_at).getUTCHours(),0);
 await role(null);assert.equal(await count('reservations'),0);assert.equal(await count('browser_days'),0);
 await role('anon');
 assert.equal((await gate(1)).ok,true);assert.equal((await gate(1,2,1)).reason,'duplicate');
 assert.equal((await gate(null)).alert_threshold_crossed,true);
 assert.equal((await gate(2)).ok,true);assert.equal((await gate(3,2)).reason,'daily_budget');
 assert.equal((await gate(null,2)).alert_threshold_crossed,true);
 assert.equal(await observe(1,200,'wrong'),false);assert.equal(await observe(1),true);assert.equal(await observe(1),true);
 await role('authenticated',true);
 const t=await status();assert.equal(t.reserved_cents,2025);assert.equal(t.daily_reserved_cents,600);assert.equal(t.daily_remaining_cents,0);
 assert.equal(t.daily_attempts,14);assert.equal(t.daily_attempts_remaining,46);assert.equal(t.daily_anonymous_attempts,2);
 assert.equal(t.metered_estimate_cents,1);assert.equal(t.metered_attempts,1);assert.equal(t.unmetered_attempts,1);assert.ok(t.threshold_reached_at);
 await role(null);
 assert.equal(await count('reservations'),2);assert.equal(await count('alert'),1);
 await assert.rejects(()=>sql('UPDATE salon.site_tryon_lifetime_policy SET opening_cents=1960'),/Cannot decrease/);
 // Simulate older checked invoices/runtime holds without changing the system clock.
 await db.exec(`ALTER TABLE salon.site_tryon_lifetime_policy DISABLE TRIGGER site_tryon_lifetime_policy_update;
  UPDATE salon.site_tryon_lifetime_policy SET opening_day_utc=opening_day_utc-1;
  ALTER TABLE salon.site_tryon_lifetime_policy ENABLE TRIGGER site_tryon_lifetime_policy_update;
  UPDATE salon.site_tryon_lifetime_reservations SET day_utc=day_utc-1,reserved_at=reserved_at-interval '1 day';
  UPDATE salon.site_tryon_lifetime_browser_days SET day_utc=day_utc-1; SET TIME ZONE 'Pacific/Kiritimati';`);
 await role('authenticated',true);
 assert.equal((await status()).daily_reserved_cents,0); assert.equal((await status()).reserved_cents,2025);
 assert.equal(Date.parse((await status()).threshold_reached_at),Date.parse(t.threshold_reached_at));
 assert.equal(new Date((await status()).reset_at).getUTCHours(),0);
 await role('anon');
 assert.equal((await gate(3)).ok,true);assert.equal((await gate(4)).ok,true);
 const third=await gate(5);assert.equal(third.ok,true);assert.equal(third.left,0);assert.equal(third.reason,'email_needed');
 assert.equal((await gate(null)).reason,'email_needed');assert.equal((await gate(6)).reason,'email_needed');
 assert.equal((await gate(null,1,1)).left,3);assert.equal((await gate(6,1,1)).left,2);
 assert.equal((await gate(7,1,2)).reason,'daily_user_cap'); // one browser cannot switch accounts
 assert.equal((await gate(7,2,1)).reason,'daily_user_cap'); // same account cannot switch browsers
 assert.equal((await gate(7,1,1)).left,1);
 const sixth=await gate(8,1,1);assert.equal(sixth.ok,true);assert.equal(sixth.reason,'daily_user_cap');
 assert.equal((await gate(8,2,2)).reason,'duplicate');
 assert.equal((await gate(9,1,1)).reason,'daily_user_cap');
 assert.equal((await gate(null)).reason,'daily_user_cap'); // signing out does not reopen a spent browser's second tier
 const notice=await gate(null,2);assert.equal(notice.quota_six_events.length,1);assert.match(notice.quota_six_events[0],/^[a-f0-9-]{36}$/);
 assert.deepEqual((await gate(null,3)).quota_six_events,notice.quota_six_events);
 await role('authenticated');const ordinary=await gate(null,1,1);assert.equal(ordinary.reason,'daily_user_cap');assert.equal(ordinary.admin_mode,undefined);
 await role('authenticated',true);
 assert.equal((await gate(null)).reason,'daily_user_cap'); // even admin Auth requires a verified account bucket
 const extra=await gate(null,1,1);assert.equal(extra.admin_mode,true);assert.equal(extra.estimated_attempt_cents,25);assert.equal(extra.left,18);
 assert.equal((await gate(null,2,2)).admin_mode,true);
 assert.equal((await gate(101,2,2)).ok,true); // deliberate admin request doesn't persist personal identities
 assert.equal((await gate(101,3,2)).reason,'duplicate');
 const afterAdmin=await status();assert.equal(afterAdmin.daily_attempts,7);assert.equal(afterAdmin.daily_anonymous_attempts,3);assert.equal(afterAdmin.daily_verified_attempts,3);
 await role(null);
 assert.equal(Number((await one("SELECT count(*) AS n FROM salon.site_tryon_lifetime_browser_days WHERE browser_bucket=$1",[bucket(2)])).n),0);
 assert.equal(Number((await one("SELECT count(*) AS n FROM salon.site_tryon_lifetime_account_days WHERE account_bucket=$1",[bucket(1002)])).n),0);
 await role('authenticated',true);
 await settings(60,3,3,175,5000);
 assert.equal((await gate(102,2,2)).reason,'daily_budget'); // same € daily ceiling for administrators
 await settings(60,3,3,600,5000);

 await role('authenticated',true);
 const admin=await settings(5,2,2,550,4500);assert.equal(admin.daily_attempt_limit,5);assert.equal(admin.anonymous_limit,2);assert.equal(admin.verified_extra_limit,2);
 assert.equal(admin.daily_reserved_cents,175);assert.equal(admin.daily_anonymous_attempts,3);assert.equal(admin.daily_verified_attempts,3);assert.equal(admin.quota_six_events_today,1);
 await role('anon');assert.equal((await gate(9,2,2)).reason,'daily_attempts');
 await role('authenticated',true);assert.equal((await gate(102,2,2)).reason,'daily_attempts');
 const paused=await settings(0,0,0,0,0);
 assert.deepEqual([paused.daily_attempt_limit,paused.anonymous_limit,paused.verified_extra_limit,paused.daily_budget_cents,paused.budget_cents],[0,0,0,0,0]);
 await role('anon');assert.equal((await gate(9,2,2)).reason,'lifetime_cap');
 await role('authenticated',true);assert.equal((await settings(60,3,3,600,5000)).daily_attempt_limit,60);
 await role(null);
 const used=(await one('SELECT sum(cost_cents)::integer AS sum FROM salon.site_tryon_lifetime_reservations')).sum;
 await db.exec(`BEGIN; INSERT INTO salon.site_tryon_lifetime_reservations(request_id,cost_cents,day_utc,eur_per_usd_max_ppm,all_in_markup_max_ppm)
   SELECT gen_random_uuid(),1,(now() AT TIME ZONE 'UTC')::date,1000000,1000000 FROM generate_series(1,53);`);
 await role('anon');assert.equal((await gate(9,2,2)).reason,'daily_attempts');await db.exec('ROLLBACK');
 await role(null);await sql('UPDATE salon.site_tryon_lifetime_policy SET opening_cents=$1',[5000-used]);
 await role('authenticated',true);assert.equal((await gate(102,2,2)).reason,'lifetime_cap');
 await role('anon');assert.equal((await gate(9,2,2)).reason,'lifetime_cap');
 assert.equal(await observe(3,500000),false); // unusably high usage disables subsequent dispatches
 await role('authenticated',true);const outlier=await status();assert.equal(outlier.armed,false);assert.equal(outlier.outlier_count,1);assert.equal(outlier.reserved_cents,5000);
 const unknown=await gate(null,2,2);assert.equal(unknown.admin_mode,true);assert.equal(unknown.estimated_attempt_cents,null);assert.equal(unknown.reason,'unavailable');
 await role('anon');assert.equal((await gate(null)).alert_threshold_crossed,true);
 assert.equal((await gate(9,3)).reason,'unavailable');
 console.log('PASS PostgreSQL: verified/anonymous 3+3; two-way binding; single opaque alert; duplicate and no-charge GET; UTC €6/60 daily + €50 lifetime; admin-only personal bypass and cost; admin bounds; metering no refunds.');
} finally { await db.close(); }
