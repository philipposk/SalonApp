const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),test=require('node:test'),ts=require('typescript');
function load(f,deps={}){const m={exports:{}};new Function('exports','require',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/lib',f),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports,n=>deps[n]||require(n));return m.exports;}
const slots=load('slots.ts'),cal=load('bookingWindow.ts',{'./slots':slots}),reader=load('dateAvailability.ts',{'./supabase':{},'./availability':{},'./bookingWindow':cal,'./data':{}});
const days=slots.salonDays(22,slots.athens(2027,1,1,10));
test('dated range uses 14-day batches, no individual working intervals; exact local January 13 only',async()=>{
 const calls=[];const rows=await reader.readDateStarts({settings:{},services:[],staff:[],ids:['fixture'],artist:'test',days},async p=>{calls.push(p);return Array.from({length:p.p_days},(_,i)=>{
 const d=cal.fromIsoDay(p.p_from),t=slots.tzParts(d),day=cal.isoDay(slots.athens(t.y,t.m,t.d+i,12));return {day,starts_at:day==='2027-01-13'?['2027-01-13T07:00:00Z','2027-01-13T18:00:00Z']:[]};
 })});
 A.equal(calls.length,2);A.deepEqual(calls.map(x=>x.p_days),[14,8]);A.equal(rows.filter(r=>r.slots.length).length,1);A.equal(rows[12].date,'2027-01-13');A.deepEqual(rows[12].slots.map(s=>slots.fmtTime(s.start)),['09:00','20:00']);A.equal(rows[19].slots.length,0);
});
test('incomplete or raw-shift response fails closed',async()=>{
 const q={ids:['fixture'],days:days.slice(0,1),artist:null};A.equal(await reader.readDateStarts(q,async()=>[]),null);A.equal(await reader.readDateStarts(q,async()=>[{day:'2027-01-01',starts_at:[],hours:{open:'09:00',close:'21:00'}}]),null);
});

test('v2 statuses are explicit, legacy empty is unavailable, mismatch and private fields fail closed',async()=>{
 const q={ids:['fixture'],days:days.slice(0,1),artist:null};let day=cal.isoDay(q.days[0]);
 for(const status of ['full','closed','unavailable']) {let rows=await reader.readDateStarts(q,async()=>[{day,status,starts_at:[]}]);A.equal(rows[0].status,status);}
 A.equal((await reader.readDateStarts(q,async()=>[{day,starts_at:[]}]))[0].status,'unavailable');
 A.equal(await reader.readDateStarts(q,async()=>[{day,status:'free',starts_at:[]}]),null);
 A.equal(await reader.readDateStarts(q,async()=>[{day,status:'closed',starts_at:['2027-01-01T07:00:00Z']}]),null);
 A.equal(await reader.readDateStarts(q,async()=>[{day,starts_at:[],hours:[]}]),null);
});
