const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const render = require('react-dom/server').renderToStaticMarkup;

function load(file, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true}}).outputText;
  const m = {exports:{}};
  const resolve = k => k in mocks ? mocks[k] : k === 'react/jsx-runtime' ? require(k) : (()=>{throw Error('Missing fixture: ' + k)})();
  vm.runInThisContext('(function(require,module,exports){'+js+'\n})')(resolve, m, m.exports);
  return m.exports;
}
const day = (close) => ({open:'09:00',close});
const roster = Array(7).fill(day('17:00')), opening = Array(7).fill(day('21:00'));
const person={id:'fixture-artist',slug:'fixture-artist',name:'Fixture Artist',title:'Technician',bio:'Fixture biography',specialties:[],service_ids:['fixture-service'],gallery:[],photo_url:null,hours:roster};
const service={id:'fixture-service',name:'Fixture Manicure',duration:60,price:20};
const settings={name:'Fixture Salon',address:'Fixture St',hours:opening};
const data={getStaffBySlug:async()=>person,getStaff:async()=>[person],getServices:async()=>[service],getSettings:async()=>settings};
const realDict=load('lib/i18n.ts',{});
const no=()=>null;
function routes(lang) {
 const texts=realDict.dicts[lang];
 const table=load('components/HoursTable.tsx',{'./Lang':{useT:()=>texts}});
 const mocks={'next/link':({href,children})=>React.createElement('a',{href},children),'next/navigation':{notFound(){throw new Error('not found')}},'@/lib/data':data,'@/components/HoursTable':table,'@/lib/galleryMedia':{getGalleryMedia:async()=>null},'@/components/Avatar':{Avatar:no},'@/components/immersive/WorkGallery':{WorkGallery:no},'@/components/Icons':{ArrowLeftIcon:no,WhatsAppIcon:no},'@/lib/waLink':{waHref:()=>null},'@/lib/lang':{getLang:()=>lang},'@/lib/photos':{salonInspirationByStaff:()=>({})},'@/lib/staffSocials':{getPublicStaffSocials:()=>[]},'@/lib/staff-title':{staffTitle:(x)=>x,staffText:(x)=>x},'@/lib/i18n':realDict,'@/lib/i18n-local':load('lib/i18n-local.ts',{})};
 return [load('app/team/[slug]/page.tsx',mocks).default,load('app/visit/page.tsx',mocks).default];
}
for(const lang of ['el','en']){
 test(lang+' public artist profile shows booking and services, not staff working days/shift ranges',async()=>{
  const [profile]=routes(lang); const html=render(await profile({params:{slug:person.slug}}));
  assert.doesNotMatch(html,/09:00|17:00|Works on|Ημέρες εργασίας/);
  assert.match(html,/Fixture biography/); assert.match(html,/Fixture Manicure/);
  assert.match(html,/href="\/book\?staff=fixture-artist"/);
 });
 test(lang+' shop visit page still shows public opening times',async()=>{
  const [,visit]=routes(lang); const html=render(await visit()); assert.match(html,/09:00 – 21:00/);
 });
}
test('real slot calculator: selected person 09–17, salon 09–21; last start is service-specific',()=>{
 const s=load('lib/slots.ts',{});const date=s.athens(2027,1,11,12);
 const calc=(duration,staff,busy=[])=>s.slotsForDay({day:date,duration,step:15,salonHours:opening,staff,busy,now:s.athens(2027,1,10,9)}).map(x=>s.fmtTime(x.start));
 assert.equal(calc(60,[person]).at(-1),'16:00');assert.equal(calc(90,[person]).at(-1),'15:30');
 assert.equal(calc(60,[{...person,hours:opening}]).at(-1),'20:00');assert.equal(calc(60,[{...person,hours:Array(7).fill(null)}]).length,0);
 const busy=[{staff_id:person.id,starts_at:s.athens(2027,1,11,15,30).toISOString(),ends_at:s.athens(2027,1,11,17,0).toISOString()}];
 assert.equal(calc(60,[person],busy).at(-1),'14:30');
});
