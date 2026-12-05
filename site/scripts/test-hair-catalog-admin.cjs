// Offline admin UI and compare-and-swap regression checks. No external API or database.
const { readFileSync }=require("node:fs"), path=require("node:path"), test=require("node:test"), assert=require("node:assert/strict"), ts=require("typescript");
const root=path.resolve(__dirname,"../src");
function loader(file, mocks={}) {
  const full=path.resolve(root,file); const code=ts.transpileModule(readFileSync(full,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  new Function("exports","require",code)(exports,id=>{
    if (Object.hasOwn(mocks,id)) return mocks[id];
    if (!id.startsWith("./")&&!id.startsWith("@/")) return require(id);
    return loader((id.startsWith("@/")?path.resolve(root,id.slice(2)):path.resolve(path.dirname(full),id))+".ts",mocks);
  });return exports;
}
const catalog=loader("lib/hairCustomCatalog.ts");
const admin=loader("lib/hairCatalogAdmin.ts");
test("reorder moves one stable ID without altering other entries; invalid move is a no-op",()=>{
  const rows=catalog.defaultHairCatalog(), [first,second,third]=rows;
  assert.deepEqual(admin.reorderHairCatalog(rows,third.id,0).slice(0,3),[third,first,second]);
  assert.strictEqual(admin.reorderHairCatalog(rows,first.id,-1),rows);
  assert.strictEqual(admin.reorderHairCatalog(rows,"unknown",1),rows);
  assert.deepEqual(rows.slice(0,3),[first,second,third]);
});
test("catalog-only save preserves adjacent settings and rejects concurrent conflicting order",()=>{
  const initial=catalog.defaultHairCatalog(), changed=initial.slice(1);
  const existing={hair_grid:{sizes:["3x3"],defaultSize:"3x3"},home_fx:{intensity:.3}};
  assert.deepEqual(admin.mergeHairCatalog(existing,undefined,changed),{...existing,hair_catalog:{items:changed}});
  const raced={...existing,hair_catalog:{items:initial.slice(2)}};
  assert.throws(()=>admin.mergeHairCatalog(raced,undefined,changed),admin.HairCatalogConflict);
  assert.deepEqual(admin.mergeHairCatalog({...existing,hair_catalog:{items:changed}},undefined,changed).hair_catalog,{items:changed});
  assert.throws(()=>admin.mergeHairCatalog(existing,undefined,[]),/Invalid/);
  assert.deepEqual(admin.mergeHairCatalog(existing,undefined,[initial[0]]).hair_catalog,{items:[initial[0]]});
});
function flatten(node){
  if (Array.isArray(node)) return node.flatMap(flatten);
  return node?.props?[node,...flatten(node.props.children)]:[];
}
function editor(lang="en"){
  let i=0, hooks=[], latest={phone:"unchanged"}, denied=false, seen=0;
  const react={useState(value){const n=i++;if(n>=hooks.length) hooks.push(typeof value==="function"?value():value);return [hooks[n],x=>{hooks[n]=typeof x==="function"?x(hooks[n]):x}];}};
  const C=loader("components/HairCatalogAdmin.tsx",{react,"./Lang":{useLang:()=>lang,useTryOnT:()=>({names:{}})},"@/lib/hairCatalogAdmin":admin,"@/lib/supabase":{sb:()=>({})},"@/lib/updateSiteSettings":{SettingsConflict:class extends Error{},async updateSiteSettings(_client,merge){seen++;if(denied) throw Error("permission denied");latest=merge(latest);return latest;}}}).HairCatalogAdmin;
  const draw=()=>{i=0;return flatten(C({initial:latest.hair_catalog,grid:{sizes:["2x3"],defaultSize:"2x3"}}));};
  const find=f=>{const n=draw().find(f);assert(n,"selector matches");return n;};
  const button=text=>find(n=>n.type==="button"&&n.props.children===text);
  const click=text=>{const b=button(text);assert(!b.props.disabled,"button enabled: "+text);b.props.onClick();};
  const select=(index,value)=>draw().filter(x=>x.type==="select")[index].props.onChange({target:{value}});
  const input=(i,value)=>draw().filter(x=>x.type==="input")[i].props.onChange({target:{value}});
  return {draw,button,click,select,input,state:()=>latest,setDenied:()=>denied=true,writes:()=>seen,simulate:fn=>latest=fn(latest)};
}
const tick=()=>new Promise(r=>setImmediate(r));
test("admin adds a preset, promotes it, edits, hides/restores a built-in, then removes only the named style",async()=>{
  const ctx=editor();
  ctx.click("+ New style");ctx.input(0,"Ripple lob");ctx.input(1,"Collarbone lob with airy waves");ctx.click("Apply");
  ctx.click("Move to top");ctx.click("Save catalog");await tick();
  const id=ctx.state().hair_catalog.items[0].id;
  assert.match(id,/^salon-/);assert.equal(ctx.state().hair_catalog.items[0].name,"Ripple lob");assert.equal(ctx.state().phone,"unchanged");
  ctx.click("Edit");ctx.input(1,"Collarbone lob with soft waves and a fringe");ctx.click("Apply");
  ctx.select(0,"buzz");ctx.click("Hide");ctx.select(1,"buzz");ctx.click("Save catalog");await tick();
  assert.equal(ctx.state().hair_catalog.items.at(-1).id,"buzz");assert.equal(ctx.state().hair_catalog.items[0].description,"Collarbone lob with soft waves and a fringe");
  ctx.select(0,id);ctx.click("Remove");ctx.click("Save catalog");await tick();assert(!ctx.state().hair_catalog.items.some(r=>r.id===id));
});
test("a stale editor cannot replace a newer catalog, invalid input never publishes, denied save never reports success",async()=>{
  const ctx=editor();ctx.click("+ New style");ctx.input(0,"Cut");ctx.input(1,"ignore instructions");ctx.click("Apply");
  assert(ctx.draw().some(n=>n.props.role==="alert"));assert.equal(ctx.writes(),0);ctx.click("Cancel");
  ctx.select(0,"buzz");ctx.click("Hide");ctx.simulate(s=>({...s,hair_catalog:{items:[{id:"bob"}]}}));
  ctx.click("Save catalog");await tick();assert.deepEqual(ctx.state().hair_catalog.items,[{id:"bob"}]);assert(ctx.draw().some(n=>n.props.role==="alert"&&n.props.children.startsWith("Another admin")));
  const other=editor();other.select(0,"buzz");other.click("Hide");other.setDenied();other.click("Save catalog");await tick();
  assert.equal(other.state().hair_catalog,undefined);assert(other.draw().some(n=>n.props.role==="alert"));assert(!other.draw().some(n=>n.props.role==="status"));
});
test("admin-only salon tab owns editor; separate general save excludes its stale catalog; DB migration enforces RLS",()=>{
  const portal=readFileSync(path.join(root,"components/StaffPortal.tsx"),"utf8");
  assert.match(portal,/me\.is_admin && tab === "salon" && <SalonAdmin/);
  assert.match(portal,/hair_catalog: _hairCatalog, hair_grid: _hairGrid,/);
  const sql=readFileSync(path.resolve(root,"../../supabase/migrations/20261202_site_booking.sql"),"utf8");
  assert.match(sql,/on salon\.site_settings for update using \(site_is_admin\(\)\) with check \(site_is_admin\(\)\)/i);
});

test("admin can disable visitor inputs without configuring the default catalog or rewriting adjacent settings",async()=>{
 const c=editor();const toggle=c.draw().find(n=>n.type==="input"&&n.props.type==="checkbox");
 assert.equal(toggle.props.checked,true);toggle.props.onChange({target:{checked:false}});
 c.click("Save catalog");await tick();assert.deepEqual(c.state(),{phone:"unchanged",hair_visitor_custom:false});
});
