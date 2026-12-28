const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Client}=require('pg');
const [port,dir,user,repo]=process.argv.slice(2);
if(!/^\/tmp\/emily-extra-test\.[\w]+\/db$/.test(dir))throw Error('fresh loopback fixture required');
(async()=>{
 const db=new Client({host:'127.0.0.1',port:Number(port),database:'postgres',user,password:fs.readFileSync(path.join(path.dirname(dir),'password'),'utf8').trim()});await db.connect();try{
 assert.equal((await db.query("select current_setting('data_directory') as dir")).rows[0].dir,dir);
 const stubs=fs.readFileSync(path.join(__dirname,'platform-stubs.sql'),'utf8');await db.query(stubs);
 const migrations=path.join(repo,'supabase/migrations');
 for(const f of fs.readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()){
  await db.query(fs.readFileSync(path.join(migrations,f),'utf8'));console.log('PASS',f);
 }
 if(process.env.EMILY_REVIEW_CHECKS)await db.query(fs.readFileSync(process.env.EMILY_REVIEW_CHECKS,'utf8'));
 console.log('PASS full staged replay');
 }finally{await db.end()}
})().catch(e=>{console.error(e.message,e.code,e.where);process.exitCode=1});
