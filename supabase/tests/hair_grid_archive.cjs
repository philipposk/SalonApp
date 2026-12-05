// Local Postgres permission and retention checks. No Supabase project needed.
// npm install --prefix /tmp/hair-grid-db-test @electric-sql/pglite@0.3.14
// NODE_PATH=/tmp/hair-grid-db-test/node_modules node --test supabase/tests/hair_grid_archive.cjs
// Cron is represented by its catalog: this checks SQL behavior, not a live background worker.
const {PGlite}=require("@electric-sql/pglite");
const {readFileSync}=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const migration=readFileSync(path.join(__dirname,"../migrations/20261211000100_site_hair_grid_archive.sql"),"utf8");
const secret="offline-archive-test-secret";
const hash=(token)=>createHash("sha256").update(token).digest("hex");
const token=Buffer.alloc(32,34).toString("base64url");
const ref="1d73d548-a40f-4d38-a889-1a0bd2c8a9e3";
const other="3c3b0f07-55ed-4ae3-bd94-8a4133eceb9f";
const jpg=Buffer.from("ffd8ff"+ "00".repeat(750)+"ffd9","hex").toString("base64");
const policy="salon-grid-archive-v1";

async function setup(t) {
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA salon; CREATE SCHEMA salon_private; CREATE SCHEMA auth; CREATE SCHEMA cron;
    GRANT USAGE ON SCHEMA salon, salon_private TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA salon_private GRANT ALL ON TABLES TO anon, authenticated, service_role;
    CREATE TABLE salon.site_tryon_config (secret_hash text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$
      SELECT nullif(current_setting('request.jwt.sub',true),'')::uuid
    $$;
    CREATE FUNCTION salon.site_is_admin() RETURNS boolean LANGUAGE SQL STABLE AS $$
      SELECT coalesce(current_setting('request.jwt.role_test',true) = 'admin',false)
    $$;
    CREATE TABLE cron.job (jobid bigint GENERATED ALWAYS AS IDENTITY, jobname text, schedule text, command text,
      username text DEFAULT current_user, database text DEFAULT current_database(), active boolean DEFAULT true);
    CREATE TABLE cron.job_run_details (jobid bigint, runid bigint GENERATED ALWAYS AS IDENTITY, status text, end_time timestamptz);
    CREATE FUNCTION cron.schedule(n text,s text,c text) RETURNS bigint LANGUAGE SQL AS $$
      INSERT INTO cron.job(jobname,schedule,command) VALUES (n,s,c) RETURNING jobid
    $$;
    SET cron.launch_active_jobs = 'on';
    SET cron.log_run = 'on';
  `);
  await db.query("INSERT INTO salon.site_tryon_config(secret_hash) VALUES ($1)",[hash(secret)]);
  return db;
}

async function assume(db, role, identity="", asSalon="staff") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.sub',$1,false),set_config('request.jwt.role_test',$2,false)",[identity,asSalon]);
  await db.exec("SET ROLE "+role);
}
const val=async (db,q,args=[]) => (await db.query(q,args)).rows[0]?.value;
const ready=(db,s=secret)=>val(db,"SELECT salon.hair_grid_archive_ready($1) value",[s]);
const save=(db,{s=secret,id=ref,key=hash(token),p=policy,image=jpg}={})=>
  val(db,"SELECT salon.hair_grid_archive_save($1,$2,$3,$4,$5) value",[s,id,key,p,image]);
const list=async (db)=>(await db.query("SELECT * FROM salon.hair_grid_archive_list()")).rows;
const download=(db,id=ref)=>val(db,"SELECT salon.hair_grid_archive_download($1) value",[id]);
const del=(db,k=null,id=ref)=>val(db,"SELECT salon.hair_grid_archive_delete($1,$2) value",[id,k]);

test("migration fails atomically if scheduled deletion cannot run",async (t)=>{
  const db=await setup(t);
  await db.exec("SET cron.launch_active_jobs = 'off'");
  await assert.rejects(db.exec(migration),/Hair archive safety checks did not pass/);
  await db.exec("ROLLBACK");
  assert.equal(await val(db,"SELECT to_regclass('salon_private.hair_grid_archive') value"),null);
  assert.equal(await val(db,"SELECT count(*)::integer value FROM cron.job"),0);
});

test("consented JPEGs are secret-proofed, reachable only by active salon admins and deletable by capability",async (t)=>{
  const db=await setup(t); await db.exec(migration);
  await assume(db,"anon");
  assert.equal(await ready(db),false,"a job row is not proof of execution");
  assert.equal(await save(db),null);
  await db.exec("RESET ROLE; INSERT INTO cron.job_run_details(jobid,status,end_time) SELECT jobid,'succeeded',now() FROM cron.job;");
  await assume(db,"anon");
  assert.equal(await ready(db),true);
  assert.equal(await ready(db,"wrong-secret"),false);
  for(const payload of [{s:"wrong-secret"},{p:"stale"},{key:"bad"},{image:"%^^+"},{image:"YQ=="},{image:"Z".repeat(4000001)}])
    assert.equal(await save(db,payload),null);
  assert.ok(await save(db));
  assert.equal(await save(db),null,"a reference is not overwriteable");
  await assert.rejects(list(db),/permission denied/);
  await assert.rejects(download(db),/permission denied/);
  await assert.rejects(db.exec("SELECT * FROM salon_private.hair_grid_archive"),/permission denied/);
  assert.equal(await del(db,"A".repeat(43)),false);
  assert.equal(await del(db,token,other),false);
  await assume(db,"authenticated",other,"staff");
  assert.deepEqual(await list(db),[]); assert.equal(await download(db),null); assert.equal(await del(db),false);
  await assert.rejects(db.exec("SELECT * FROM salon_private.hair_grid_archive"),/permission denied/);
  await assume(db,"authenticated",other,"admin");
  const [record]=await list(db);
  assert.deepEqual(Object.keys(record).sort(),["bytes","created_at","expires_at","ref"]);
  assert.equal(record.ref,ref); assert.equal(record.expires_at-record.created_at,720*3600*1000);
  assert.equal(await download(db),jpg);
  await assume(db,"anon");
  assert.equal(await del(db,token),true); assert.equal(await del(db,token),false);
  await assume(db,"authenticated",other,"admin");
  assert.deepEqual(await list(db),[]); assert.equal(await download(db),null);
});

test("expired grids are hidden before purge; latest cron failure or inactive job blocks new saves",async (t)=>{
  const db=await setup(t); await db.exec(migration);
  await db.query(`INSERT INTO salon_private.hair_grid_archive(ref, created_at, expires_at, consent_version, deletion_hash, image_jpeg)
    VALUES ($1, now() - interval '721 hours', now() - interval '1 hour', $2, $3, decode($4,'base64'))`,[ref,policy,hash(token),jpg]);
  await assume(db,"authenticated",other,"admin");
  assert.deepEqual(await list(db),[]); assert.equal(await download(db),null);
  await db.exec("RESET ROLE; SELECT salon_private.hair_grid_archive_purge()");
  assert.equal(await val(db,"SELECT count(*)::integer value FROM salon_private.hair_grid_archive"),0);
  await db.exec("INSERT INTO cron.job_run_details(jobid,status,end_time) SELECT jobid,'succeeded',now()-interval '13 minutes' FROM cron.job");
  assert.equal(await ready(db),false);
  await db.exec("INSERT INTO cron.job_run_details(jobid,status,end_time) SELECT jobid,'succeeded',now() FROM cron.job");
  assert.ok(await save(db,{id:other}));
  await assume(db,"authenticated",other,"admin");
  assert.equal(await del(db,null,other),true);
  await db.exec("RESET ROLE; INSERT INTO cron.job_run_details(jobid,status,end_time) SELECT jobid,'failed',now() FROM cron.job");
  assert.equal(await ready(db),false); assert.equal(await save(db),null);
  await db.exec("INSERT INTO cron.job_run_details(jobid,status,end_time) SELECT jobid,'succeeded',now() FROM cron.job; UPDATE cron.job SET active = false");
  assert.equal(await ready(db),false); assert.equal(await save(db),null);
});
