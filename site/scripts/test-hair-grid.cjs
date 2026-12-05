// Offline integration: real route, real constraints, real multipart builder,
// fake Supabase and intercepted HTTP transport; no credentials or remote calls.
const assert=require("node:assert/strict"), test=require("node:test");
const fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),jpeg=require("jpeg-js");
function load(file,deps={},env={}) {
  const src=fs.readFileSync(path.resolve(__dirname,"..","src",file),"utf8");
  const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const e={};new Function("exports","require","process","fetch",code)(e,n=>deps[n]??require(n),{env},deps.fetch??fetch);return e;
}
const catalog=load("lib/tryon.ts"), policy=load("lib/hairGridSettings.ts");
const grid=load("lib/hairGrid.ts",{"./tryon":catalog});
const raster=load("lib/hairGridRaster.ts",{"./hairGrid":grid}),gw=load("lib/hairGateway.ts");
const provider=load("lib/hairPaidProviders.ts",{"./hairGateway":gw});
const prefix="data:image/jpeg;base64,", sheets={};
function board(size,used=grid.layout(size).count){
  const key=size+":"+used;
  if(sheets[key])return sheets[key];
  const bytes=raster.gridGuide(size),pixels=jpeg.decode(bytes);
  const {width}=grid.layout(size);for(let i=0;i<used;i++){
    const r=grid.tileRect(size,i);
    for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
      const n=(y*width+x)*4;pixels.data[n]=(x+i*23)%235;pixels.data[n+1]=(y+i*37)%201;pixels.data[n+2]=(x+y+i*11)%197;
    }
  }
  return sheets[key]=prefix+jpeg.encode(pixels,78).data.toString("base64");
}
const photo=prefix+jpeg.encode({width:96,height:96,data:Buffer.alloc(96*96*4,160)}).data.toString("base64");
function scenario(opts={}){
  const events=[],counts=new Map();let cookie="";
  let settings=Object.hasOwn(opts,"settings")?opts.settings:{sizes:policy.HAIR_GRID_SIZES,defaultSize:"3x4"};
  const env={NODE_ENV:"test",TRYON_SECRET:"offline-test-only",TRYON_HAIR_GRID_LOCAL_ENABLED:"1",TRYON_HAIR_PROVIDER:"openai",
    TRYON_HAIR_PUBLIC_ENABLED:"1",TRYON_HAIR_PAID_CONFIG_VERIFIED:"1",TRYON_HAIR_OPENAI_ENABLED:"1",TRYON_HAIR_OPENAI_RETENTION:"standard",TRYON_HAIR_OPENAI_API_KEY:"fake-key",NEXT_PUBLIC_SUPABASE_URL:"https://db.test",NEXT_PUBLIC_SUPABASE_ANON_KEY:"mock",...opts.env};
  const getSettings=async()=>settings;
  const gridProvider={...provider, viaOpenAi:(key,img,prompt,_fetch,format)=>provider.viaOpenAi(key,img,prompt,async(url,init)=>{
    assert.equal(url,"https://api.openai.com/v1/images/edits");
    const form=init.body;
    events.push({call:true,n:form.get("n"),size:form.get("size"),files:form.getAll("image[]").map(f=>f.name),prompt});
    if(opts.failure)return new Response("",{status:opts.failure});
    return Response.json({data:[{b64_json:(opts.image??board(opts.size??"3x4")).slice(prefix.length)}]});
  },format)};
  const dispatch=load("lib/hairGridDispatch.ts",{"./hairGrid":grid,"./hairGridSettings":policy,"./hairGridRaster":raster,"./hairGridSettingsServer":{getHairGridSettingsForGeneration:getSettings},"./hairGateway":gw,"./hairPaidProviders":gridProvider,"./tryon":catalog},env);
  const adminHeader=opts.auth?"Bearer test-supabase-token-00":"";
  const adminFetch=opts.auth ? async (url,init)=>{
    assert.match(url,/\/rest\/v1\/rpc\/site_is_admin$/);
    assert.equal(init.headers.authorization,adminHeader);
    return opts.auth==="admin"?Response.json(true):opts.auth==="staff"?Response.json(false):new Response("",{status:401});
  }:fetch;
  const archiveModule=load("lib/hairGridArchiveServer.ts",{"./supabase":{sb:()=>({rpc:(name,args)=>({
    abortSignal:async()=>{
      events.push({archiveRpc:name,args});
      return name==="hair_grid_archive_ready"
        ? {data:opts.archiveReady??false}
        : opts.archiveError ? {error:{message:"timeout"}} : {data:"2026-01-31T12:34:56.235+00:00"};
    }
  })})}},env);
  const route=load("app/api/try-on/route.ts",{"@/lib/hairGridArchiveServer":archiveModule,fetch:adminFetch,"next/server":{NextResponse:Response},"@vercel/functions/oidc":{},
    "@/lib/tryon":catalog,"@/lib/hairPaidProviders":provider,"@/lib/hairGateway":gw,"@/lib/hairGridDispatch":dispatch,"@/lib/hairGridSettingsServer":{getHairGridSettingsForGeneration:getSettings},
    "@/lib/supabase":{sb:()=>({rpc:(name,args)=>({abortSignal:async()=>{
      events.push({name,consume:args.p_consume??args.p_delta,perDay:args.p_per_day});
      const n=counts.get(args.p_visitor)??0, ok=!opts.capped && n<args.p_per_day;
      if(ok && args.p_delta===1)counts.set(args.p_visitor,n+1);
      return opts.dbFailure ? {error:true}:{data:{ok,left:ok?args.p_per_day-n-args.p_delta:0}};
    }})})}},env);
  const url="https://test.local/api/try-on?view=grid";
  const headers={"x-forwarded-for":"192.0.2.1",...(adminHeader?{authorization:adminHeader}:{})};
  const get=async (fresh=false)=>{
    if(fresh)cookie="";
    const response=await route.GET(new Request(url,{headers:{...headers,cookie}}));
    cookie=response.headers.get("set-cookie")?.split(";")[0]??cookie;
    return response;
  };
  return {events,get,settings:(v)=>{settings=v},post:(params={},extra={})=>route.POST(Object.assign(new Request(url,{method:"POST",
    headers:{...headers,cookie,"content-type":"application/json","origin":"https://test.local",...extra},body:JSON.stringify({kind:"hair-grid",size:opts.size??"3x4",looks:grid.defaultLooks(opts.size??"3x4"),colour:"silver",image:photo,consent:true,policy:"openai-standard-grid-v1",...params})
  }),{nextUrl:new URL(url)}))};
}
for(const size of policy.HAIR_GRID_SIZES)test(size+": one provider call, two input files and one JPEG output sheet",async()=>{
  const f=scenario({size}); const info=await(await f.get()).json();assert.deepEqual(info.settings.sizes,policy.HAIR_GRID_SIZES);assert.equal(info.policy,"openai-standard-grid-v1");
  f.events.length=0;const r=await f.post({colour:"#C0C0C0"});assert.equal(r.status,200);const b=await r.json();assert.equal(b.size,size);assert.deepEqual(b.looks,grid.defaultLooks(size));
  assert.deepEqual(f.events.filter(e=>e.name).map(e=>[e.consume,e.perDay]),[[0,1],[1,12],[1,1]]);
  const calls=f.events.filter(e=>e.call);assert.equal(calls.length,1);assert.equal(calls[0].n,"1");assert.equal(calls[0].size,grid.layout(size).providerSize);
  assert.deepEqual(calls[0].files,["selfie.jpg","grid-guide.jpg"]);assert.match(calls[0].prompt,/sRGB dye shade #C0C0C0/);
  assert.ok(calls[0].prompt.includes("row "+grid.layout(size).rows+", column "+grid.layout(size).cols));
});
test("reject disabled format, stale consent, duplicate or untrusted cuts and malformed settings before spending",async()=>{
  for(const [opts,data,status] of [
    [{settings:{sizes:["2x3"],defaultSize:"2x3"}},{},409],[{},{consent:false},400],[{},{policy:"openai-standard-v1"},400],
    [{},{looks:new Array(12).fill("bob")},400],[{},{looks:[...grid.defaultLooks("3x4").slice(1),"hello"]},400],[{},{colour:"#fff"},400],[{},{size:"1x1"},400],
    [{},{image:"data:image/png;base64,xxx"},400]
  ]){const f=scenario(opts);await f.get();f.events.length=0;assert.equal((await f.post(data)).status,status);assert.equal(f.events.length,0);}
  const f=scenario();await f.get();f.settings(null);f.events.length=0;assert.equal((await f.post()).status,503);assert.equal(f.events.length,0);
});
test("deployment, production and inactive staging cannot dispatch, even with a configured API key",async()=>{
  for(const env of [{NODE_ENV:"production"},{VERCEL:"1"},{TRYON_HAIR_GRID_LOCAL_ENABLED:"0"}]){
    const f=scenario({env});assert.equal((await(await f.get()).json()).enabled,false);assert.equal((await f.post()).status,503);assert.equal(f.events.length,0);
  }
  const capped=scenario({capped:true});await capped.get();assert.equal((await capped.post()).status,429);assert.ok(!capped.events.some(e=>e.call));
});
test("reject wrong size, wrong seams, a blank template, truncated JPEG and a failed provider; no second dispatch",async()=>{
  const gradient=jpeg.decode(raster.gridGuide("3x4"));
  for(let i=0;i<gradient.data.length;i+=4){gradient.data[i]=(i/4)%153;gradient.data[i+1]=80;gradient.data[i+2]=72;}
  for(const opts of [{image:board("3x3")},{image:prefix+jpeg.encode(gradient).data.toString("base64")},{image:prefix+raster.gridGuide("3x4").toString("base64")},{image:board("3x4").slice(0,-12)},{failure:503}]){
    const f=scenario(opts);await f.get();const r=await f.post();assert.equal(r.status,opts.failure?502:422);assert.equal(f.events.filter(e=>e.call).length,1);
  }
});

const live={NODE_ENV:"production",VERCEL:"1",VERCEL_ENV:"production",TRYON_HAIR_GRID_PUBLIC_ENABLED:"1"};
test("production visitor gets one and races or a tampered cookie do not dispatch again", async()=>{
  const f=scenario({env:live});const initial=await f.get();
  assert.match(initial.headers.get("set-cookie"),/HttpOnly; SameSite=Strict; Secure/);
  assert.equal((await initial.json()).left,1);
  assert.equal((await f.post({}, {cookie:"emily-hair-visitor=fake"})).status,409);
  assert.equal((await f.post({}, {origin:"https://elsewhere.test"})).status,403);
  const a=await Promise.all([f.post(),f.post()]);assert.deepEqual(a.map(r=>r.status).sort(),[200,429]);
  assert.equal((await(await f.get()).json()).left,0);assert.equal((await f.post({kind:"hair"})).status,410);
  assert.equal(f.events.filter(e=>e.call).length,1);
});
test("shared network can serve separate browsers but rotating browser tokens is throttled",async()=>{
  const f=scenario({env:live,failure:503});
  for(let n=0;n<12;n++){const q=await(await f.get(true)).json();assert.equal(q.left,1);assert.equal((await f.post()).status,502);}
  assert.equal((await(await f.get(true)).json()).left,0);
  assert.equal((await f.post()).status,429);assert.equal(f.events.filter(e=>e.call).length,12);
});
test("verified admins bypass visitor counters; staff and forged tokens do not",async()=>{
  for(const auth of ["admin","staff","forged"]){
    const f=scenario({env:live,auth,capped:auth==="admin"});
    assert.equal((await(await f.get()).json()).left,1);
    assert.equal((await f.post({admin:true})).status,200);
    assert.equal((await f.post({admin:true})).status,auth==="admin"?200:429);
    assert.equal(f.events.filter(e=>e.name).length===0,auth==="admin");
  }
});

test("4×5 maps the unchanged original and 19 unique, equally applicable cuts in reading order",()=>{
  const sizes=policy.HAIR_GRID_SIZES, full=grid.defaultLooks("4x5");
  assert.deepEqual(full,grid.GRID_LOOK_IDS);assert.equal(new Set(full).size,19);
  assert.deepEqual(grid.layout("4x5"),{cols:4,rows:5,width:1024,height:1536,count:20,lookCount:19,originalOffset:1,providerSize:"1024x1536"});
  for(const size of sizes.filter(s=>s!=="4x5")){assert.equal(grid.layout(size).originalOffset,0);assert.equal(grid.validLooks(size,["low-fade"]),false);}
  const prompt=grid.gridPrompt("4x5",full,catalog.resolveHaircutColour("espresso"));
  assert.match(prompt,/row 1, column 1: the ORIGINAL, unchanged/);
  assert.match(prompt,/requested restyle only, colour the resulting hair a deep espresso brown/);
  assert.equal(prompt.match(/^row [1-5], column [1-4]:/gm).length,20);
  full.forEach((id,i)=>assert.ok(prompt.includes("row "+(1+Math.floor((i+1)/4))+", column "+(1+(i+1)%4)+": "+grid.gridLook(id).prompt)));
});
test("4×5 partial selection validates the original plus exactly the requested portraits, with no second dispatch",async()=>{
  const size="4x5", looks=["bridal-half-up","low-fade"];
  const f=scenario({size,image:board(size,3)});
  await f.get();f.events.length=0;
  const r=await f.post({looks,colour:"espresso"}),body=await r.json();
  assert.equal(r.status,200);assert.deepEqual(body.looks,looks);
  const c=f.events.filter(e=>e.call);assert.equal(c.length,1);assert.equal(c[0].n,"1");
  assert.match(c[0].prompt,/remaining 17 cells \(starting at row 1, column 4/);
  assert.equal(raster.validGridRaster(board(size,2),size,2),false,"a missing selected portrait is not a result");
  assert.equal(raster.validGridRaster(board(size,3),size),false,"blank trailing cells cannot pass as a complete board");
  assert.equal(raster.validGridRaster(board(size,2),size,1),true);
  assert.equal(raster.validGridRaster(board(size,2),size,0),false);
});
test("4×5 rejects missing, duplicate or untrusted IDs and nonexistent original IDs before reserving quota",async()=>{
  const f=scenario({size:"4x5"});await f.get();f.events.length=0;
  for(const looks of [[],["original"],["bob","bob"],["not-a-style"],["bob",{}],null,[...grid.defaultLooks("4x5"),"updo"]]){
    assert.equal((await f.post({looks})).status,400);
  }
  assert.equal(f.events.length,0);
});


// Optional archive is an independent, explicit permission. These tests invoke
// the real route/server module with fake Supabase, never an external account.
const archiveEnv={...live,TRYON_SECRET:"offline-test-archive-secret",TRYON_HAIR_ARCHIVE_ENABLED:"1"};
const consent={archiveConsent:true,archivePolicy:"salon-grid-archive-v1"};
test("archive policy is advertised only with the flag and a positive migration/cron readiness check",async()=>{
  for(const [env,archiveReady,attempts,expectPolicy] of [
    [live,true,0,undefined],[archiveEnv,false,1,undefined],[archiveEnv,true,1,consent.archivePolicy],
  ]){
    const f=scenario({env,archiveReady});const r=await f.get();
    assert.equal(r.headers.get("cache-control"),"private, no-store");
    assert.equal((await r.json()).archivePolicy,expectPolicy);
    assert.equal(f.events.filter(e=>e.archiveRpc==="hair_grid_archive_ready").length,attempts);
  }
});
test("no archive write without current explicit consent, enabled archive, successful generation and valid JPEG",async()=>{
  for(const [params,env,status,reply,options] of [
    [{},archiveEnv,200,undefined,{}],
    [{...consent,archiveConsent:"true"},archiveEnv,200,undefined,{}],
    [{...consent,archivePolicy:"missing-or-stale"},archiveEnv,200,{saved:false},{}],
    [consent,live,200,{saved:false},{}],
    [consent,archiveEnv,502,undefined,{failure:503}],
    [consent,archiveEnv,422,undefined,{image:board("3x3")}],
    [consent,archiveEnv,429,undefined,{capped:true}],
  ]){
    const f=scenario({env,archiveReady:true,...options});await f.get();
    const r=await f.post(params);assert.equal(r.status,status);
    assert.deepEqual((await r.json()).archive,reply);
    assert.equal(f.events.some(e=>e.archiveRpc==="hair_grid_archive_save"),false);
  }
});
test("opt-in archives the validated JPEG, never the source; storage errors preserve the result and capability",async()=>{
  const {createHash}=require("node:crypto");
  for(const archiveError of [false,true]) {
    const f=scenario({env:archiveEnv,archiveReady:true,archiveError,size:"4x5"});await f.get();
    const r=await f.post(consent); assert.equal(r.status,200);
    const b=await r.json();assert.equal(b.archive.saved,!archiveError);
    assert.match(b.archive.deletionToken,/^[A-Za-z0-9_-]{43}$/);
    if(!archiveError)assert.equal(b.archive.expiresAt,"2026-01-31T12:34:56.235Z");
    const writes=f.events.filter(e=>e.archiveRpc==="hair_grid_archive_save");
    assert.equal(writes.length,1);assert.equal(f.events.filter(e=>e.call).length,1);
    const args=writes[0].args;
    assert.deepEqual(args,{p_secret:archiveEnv.TRYON_SECRET,p_ref:b.archive.ref,p_policy:consent.archivePolicy,
      p_token_hash:createHash("sha256").update(b.archive.deletionToken).digest("hex"),p_jpeg_b64:b.image.slice(prefix.length)});
    assert.notEqual(args.p_jpeg_b64,photo.slice(prefix.length));
  }
});
