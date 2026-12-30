// Lost requests, resized photos and the offline page: what a client on a weak connection meets.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),test=require('node:test'),ts=require('typescript'),vm=require('node:vm');
const root=path.join(__dirname,'..');
function load(f,deps={}){const m={exports:{}};new Function('exports','require',ts.transpileModule(fs.readFileSync(path.join(root,'src/lib',f),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports,n=>deps[n]||require(n));return m.exports;}

test('a lost booking request is sent once more, unchanged; every other answer is final',async()=>{
 const {bookSafely}=load('bookSafely.ts',{'./data':{}});
 const run=async(...answers)=>{const seen=[];const req={name:'x'};const r=await bookSafely(req,0,async q=>{A.equal(q,req);seen.push(1);return answers[seen.length-1];});return [r,seen.length];};
 const ok={ok:true,id:'1'},lost={ok:false,error:'unsure'},taken={ok:false,error:'slot'};
 A.deepEqual(await run(ok),[ok,1]);A.deepEqual(await run(taken),[taken,1]);A.deepEqual(await run(lost,ok),[ok,2]);A.deepEqual(await run(lost,lost),[lost,2]);
});
test('no signal and no answer count as lost; an answer from the database does not',()=>{
 const {lostConnection}=load('network.ts');
 for(const m of ['TypeError: Failed to fetch','TypeError: Load failed','TimeoutError: signal timed out','AbortError: The operation was aborted'])A.equal(lostConnection({message:m}),true,m);
 for(const m of ['slot_taken','booking_rate_limited','permission denied for function site_book'])A.equal(lostConnection({message:m}),false,m);
 A.equal(lostConnection(null),false);
});
test('only the salon\'s own photos are resized, and the original can be read back',()=>{
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://db.example';
 const {smallPhoto,fullPhoto}=load('smallPhoto.ts');const own='https://db.example/storage/v1/object/public/salon-media/a/b.jpg';
 for(const src of ['/salon/a.jpg',own]){A.match(smallPhoto(src),/^\/_next\/image\?url=.+&w=640&q=75$/);A.equal(fullPhoto(smallPhoto(src)),src);}
 for(const src of ['https://other.example/a.jpg','/salon/a.gif','data:image/png;base64,x',own.replace('.jpg','.mp4')])A.equal(smallPhoto(src),src);
 A.equal(fullPhoto(own),'');
});
test('the offline page appears only when a page cannot be reached',async()=>{
 const on={};const kept={match:async()=>'offline page',add:async()=>{}};let net;
 vm.runInNewContext(fs.readFileSync(path.join(root,'public/push-sw.js'),'utf8'),{self:{addEventListener:(k,f)=>on[k]=f},caches:{open:async()=>kept},fetch:()=>net(),Request:class{}});
 const go=request=>{let answer;on.fetch({request,preloadResponse:Promise.resolve(undefined),respondWith:p=>answer=p});return answer;};
 net=async()=>'live page';A.equal(await go({mode:'navigate',method:'GET'}),'live page');
 net=async()=>{throw new TypeError('Failed to fetch');};A.equal(await go({mode:'navigate',method:'GET'}),'offline page');
 A.equal(go({mode:'cors',method:'GET'}),undefined);A.equal(go({mode:'navigate',method:'POST'}),undefined);
});
