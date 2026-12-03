// Offline request-contract coverage; no provider, secrets or network.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
function load(file, deps = {}, env = {}, logger = console) {
  const src = readFileSync(path.resolve(__dirname, '..', 'src', file), 'utf8');
  const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const out = {};
  new Function('exports', 'require', 'process', 'console', code)(out, name => deps[name] ?? require(name), { env }, logger);
  return out;
}
const gateway = load('lib/hairGateway.ts');
const models = load('lib/hairPaidProviders.ts', { './hairGateway': gateway });
const presets = load('lib/tryon.ts');
const photo = 'data:image/jpeg;base64,' + Buffer.from([255,216,255,192,0,8,8,3,0,2,0,1,255,217]).toString('base64');
const output = 'data:image/jpeg;base64,' + Buffer.from([255,216,255,222,10]).toString('base64');
const goodUsage = { imageInput: 200, textInput: 30, output: 100 };
const resetAt = '2026-12-04T00:00:00.000Z';
const readyBrowser = { ok:true,tier:'anonymous',browserBucket:'a'.repeat(64),hadValidCookie:true };
const readyVerified = {...readyBrowser,tier:'verified',verifiedBucket:'b'.repeat(64)};
class MockResponse extends Response {
  static json(data, options) {
    const response = super.json(data, options);
    response.cookies = {set: (...parts)=>response.headers.set('set-cookie',parts[0]+'='+parts[1])};
    return response;
  }
}
const using = '35c8b3e5-ec9d-4c33-aa77-aea033f4e3fd';
const origin = new URL('https://unit-test.invalid/api/try-on');
function fixture(env={}, outcome={ok:true,left:1,reset_at:resetAt}, provider={ok:true,image:output,usage:goodUsage}, identity=readyBrowser) {
  const calls = [], logs = [], validated = [], isolated = [];
  const rpc = (name,args)=>({abortSignal:async()=>{
    calls.push({name, args});
    if (name==='site_tryon_lifetime_gate')return outcome ? {data:outcome}:{error:true};
    return {data:{ok:true,left:1}};
  }});
  const api = load('app/api/try-on/route.ts',{
    'next/server':{NextResponse:MockResponse},
    '@/lib/hairTryOnIdentity':{resolveHairTryOnIdentity:async(_req, opts)=>{
      if (identity.ok && identity.tier==='verified') await opts.getUser('fixture.valid.bearer');
      return identity;
    }},
    '@vercel/functions/oidc':{getVercelOidcToken:async()=>{throw Error('must not fetch alternate provider');}},
    '@supabase/supabase-js':{createClient:(_url,_key,options)=>{isolated.push(options);return {rpc};}},
    '@/lib/supabase':{sb:()=>({rpc,auth:{getUser:async(jwt)=>{validated.push(jwt);return {data:{user:{id:'fixture'}},error:null};}}})},
    '@/lib/hairGateway':gateway, '@/lib/tryon':presets,
    '@/lib/hairPaidProviders':{...models,viaOpenAi:async()=>{calls.push({name:'one-provider-call'});return provider;},viaOpenRouter:async()=>{throw Error('alternate provider');}},
  }, {TRYON_HAIR_LIFETIME_BUDGET_REQUIRED:'1',TRYON_SECRET:'fixture-only',TRYON_HAIR_PROVIDER:'openai',TRYON_HAIR_PAID_CONFIG_VERIFIED:'1',TRYON_HAIR_PUBLIC_ENABLED:'1',TRYON_HAIR_OPENAI_ENABLED:'1',TRYON_HAIR_OPENAI_API_KEY:'fake',TRYON_HAIR_OPENAI_RETENTION:'standard',NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid',NEXT_PUBLIC_SUPABASE_ANON_KEY:'test-publishable-only',...env},
  {info:(x)=>logs.push(x),warn:()=>{}});
  const get=(query="")=>api.GET(new Request(`${origin.href}${query}`));
  const post=({key=using,body={},from=origin.origin}={})=>api.POST(Object.assign(new Request(origin,{
    method:'POST',headers:{origin:from,'content-type':'application/json',...(key!==null?{'idempotency-key':key}:{})},
    body:JSON.stringify({kind:'hair',style:'bob',image:photo,consent:true,policy:'openai-standard-v1',...body}),
  }),{nextUrl:origin}));
  return { get,post,calls,logs,validated,isolated };
}

test('budget GET only probes, emits constant production alert marker, and never exposes it',async()=>{
  const f=fixture({VERCEL_ENV:'production'},{ok:false,reason:'daily_budget',left:0,alert_threshold_crossed:true,reset_at:resetAt,quota_six_events:[using,'not-an-opaque-event']});
  assert.deepEqual(await (await f.get()).json(),{enabled:true,reason:'daily_budget',left:0,policy:'openai-standard-v1',quotaMode:'browser_email',resetAt});
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].name,'site_tryon_lifetime_gate');assert.equal(f.calls[0].args.p_request_id,null);
  assert.deepEqual(f.logs,['emily-hair-budget-alert-v1','emily-hair-quota-six-v1 '+using]);
  const stage=fixture({VERCEL_ENV:'preview'},{ok:true,left:1,alert_threshold_crossed:true});
  await stage.get();assert.deepEqual(stage.logs,[]);
  const noThreshold=fixture({VERCEL_ENV:'production'});await noThreshold.get();assert.deepEqual(noThreshold.logs,[]);
});
test('armed POST requires UUID, same-provider reservation and never calls old counters',async()=>{
  const f=fixture({},undefined,undefined,readyVerified);assert.equal((await f.post({key:null})).status,400);assert.equal((await f.post({key:'bad'})).status,400);assert.deepEqual(f.calls,[]);
  assert.deepEqual(await (await f.post()).json(),{image:output,left:1,quotaMode:'browser_email',resetAt});
  assert.deepEqual(f.calls.map(x=>x.name),['site_tryon_lifetime_gate','one-provider-call','site_tryon_lifetime_observe']);
  assert.equal(f.calls[0].args.p_request_id,using);assert.equal(f.calls[0].args.p_browser_bucket,readyBrowser.browserBucket);assert.equal(f.calls[0].args.p_account_bucket,readyVerified.verifiedBucket);
  assert.match(f.calls[0].args.p_profile,/^openai:gpt-image-2.6-sunburst:edit:medium:low:1024x1024:n1:jpeg768:v1$/);
  assert.equal(f.calls[2].args.p_request_id,using);assert.equal(f.calls[2].args.p_output,100);
});
test('duplicates, budget refusal, unverified/missing SQL and alternate providers fail closed',async()=>{
  for(const [reason,http] of [['duplicate',409],['daily_budget',429],['daily_attempts',429],['lifetime_cap',429],['email_needed',429],['daily_user_cap',429],['unavailable',503]]){
    const f=fixture({},{ok:false,left:0,reason,alert_threshold_crossed:true});
    const response = await f.post();assert.equal(response.status,http);if(http===429) assert.equal((await response.json()).reason,reason);assert.deepEqual(f.calls.map(x=>x.name),['site_tryon_lifetime_gate']);assert.deepEqual(f.logs,[]);
  }
  const absent=fixture({},null);assert.equal((await absent.post()).status,503);assert.equal((await (await absent.get()).json()).enabled,false);
  for(const s of ['gateway','openrouter']){
    const f=fixture({TRYON_HAIR_PROVIDER:s});assert.equal((await f.post()).status,503);assert.deepEqual(f.calls,[]);
  }
});
test('ambiguous outcome retains hold; unarmed temporary max does not use or bypass legacy quotas',async()=>{
  const f=fixture({}, {ok:true,left:1}, {ok:false,kind:'unavailable'});
  assert.equal((await f.post()).status,502);assert.deepEqual(f.calls.map(x=>x.name),['site_tryon_lifetime_gate','one-provider-call']);
  const legacy=fixture({TRYON_HAIR_LIFETIME_BUDGET_REQUIRED:'0',TRYON_DAILY_CAP:'60',TRYON_PAID_MONTHLY_ATTEMPTS:'12'});
  assert.equal((await legacy.post({key:null})).status,200);
  assert.deepEqual(legacy.calls.map(x=>x.name),['site_tryon_use','site_tryon_paid_use','one-provider-call']);
  assert.equal(legacy.calls[0].args.p_cap,60);assert.equal(legacy.calls[0].args.p_per_day,2);assert.equal(legacy.calls[1].args.p_month_cap,12);
});
test('provider usage remains optional and only validated numeric counts are recorded',async()=>{
  const old = { image_tokens:200,text_tokens:30 };
  const mocked = (total) => async()=>Response.json({data:[{b64_json:output.split(',')[1]}],usage:{total_tokens:total,input_tokens:230,output_tokens:100,input_tokens_details:old}});
  assert.deepEqual(await models.viaOpenAi('fake',photo,'Fixture only',mocked(330)),{ok:true,image:output,usage:goodUsage});
  assert.deepEqual(await models.viaOpenAi('fake',photo,'Fixture only',mocked(1)),{ok:true,image:output});
});

test('bootstrap cookie tracked, missing cookie cannot spend; invalid verified bearer never downgrades',async()=>{
  const bootstrap=fixture({},undefined,undefined,{...readyBrowser,hadValidCookie:false,cookie:{name:'mock-cookie',value:'signed-fixture',options:{}}});
  const initial=await bootstrap.get();assert.equal(initial.headers.get('set-cookie'),'mock-cookie=signed-fixture');
  assert.equal(bootstrap.calls.length,1);assert.equal(bootstrap.calls[0].args.p_request_id,null);
  assert.equal((await bootstrap.post()).status,428);assert.equal(bootstrap.calls.length,1);
  const csrf=fixture();assert.equal((await csrf.post({from:'https://other.invalid'})).status,403);assert.deepEqual(csrf.calls,[]);
  for(const [reason,http] of [['invalid_authorization',401],['email_unverified',403],['identity_unavailable',503]]){
    const f=fixture({},undefined,undefined,{ok:false,reason});assert.equal((await f.post()).status,http);assert.equal((await f.get()).status,http);assert.deepEqual(f.calls,[]);
  }
});
test('the third successful browser preview can immediately request email for more',async()=>{
  const f=fixture({}, {ok:true,left:0,reason:'email_needed',reset_at:resetAt});
  assert.deepEqual(await (await f.post()).json(),{image:output,left:0,reason:'email_needed',quotaMode:'browser_email',resetAt});
});


test('V2 admin estimate needs both a verified bearer and the actual DB admin result',async()=>{
  const estimate={ok:true,left:40,reset_at:resetAt,admin_mode:true,estimated_attempt_cents:25};
  const admin=fixture({},estimate,undefined,readyVerified);
  assert.deepEqual(await (await admin.get('?quota=v2')).json(),{enabled:true,left:40,quotaMode:'browser_email',policy:'openai-standard-v1',resetAt,adminMode:true,estimatedAttemptCents:25});
  assert.deepEqual(admin.validated,['fixture.valid.bearer']);
  assert.equal(admin.isolated.length,1);
  assert.equal(admin.isolated[0].global.headers.Authorization,'Bearer fixture.valid.bearer');
  assert.deepEqual(admin.isolated[0].auth,{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false});
  const old=await (await admin.get()).json();assert.equal(old.adminMode,undefined);assert.equal(old.estimatedAttemptCents,undefined);
  const dup=await (await admin.get('?quota=v2&quota=v2')).json();assert.equal(dup.adminMode,undefined);
  const staff=fixture({}, {ok:true,left:3,estimated_attempt_cents:25}, undefined, readyVerified);
  const status=await (await staff.get('?quota=v2')).json();assert.equal(status.adminMode,undefined);assert.equal(status.estimatedAttemptCents,undefined);
  const anon=fixture({}, {...estimate,left:3});const guest=await (await anon.get('?quota=v2')).json();
  assert.equal(guest.adminMode,undefined);assert.equal(guest.estimatedAttemptCents,undefined);assert.deepEqual(anon.isolated,[]);
  const impossible=fixture({}, {ok:true,left:40}, undefined, readyVerified);
  assert.equal((await (await impossible.get('?quota=v2')).json()).enabled,false);
});
test('admin estimate is null when price has not been verified; POST leaks no price or admin flag',async()=>{
  const unknown=fixture({}, {ok:false,left:0,reason:'unavailable',admin_mode:true,estimated_attempt_cents:null},undefined,readyVerified);
  assert.deepEqual(await (await unknown.get('?quota=v2')).json(),{enabled:false,left:0,quotaMode:'browser_email',policy:'openai-standard-v1',adminMode:true,estimatedAttemptCents:null});
  const admin=fixture({}, {ok:true,left:11,admin_mode:true,estimated_attempt_cents:25},undefined,readyVerified);
  assert.deepEqual(await (await admin.post()).json(),{image:output,left:11,quotaMode:'browser_email'});
  assert.equal(admin.calls.filter(x=>x.name==='one-provider-call').length,1);
  const globallyDenied=fixture({}, {ok:false,left:0,reason:'daily_attempts',admin_mode:true},undefined,readyVerified);
  assert.equal((await globallyDenied.post()).status,429);
  assert.deepEqual(globallyDenied.calls.map(x=>x.name),['site_tryon_lifetime_gate']);
  assert.equal((await admin.post({body:{consent:false,adminMode:true}})).status,400);
  assert.equal(admin.calls.filter(x=>x.name==='one-provider-call').length,1);
});
