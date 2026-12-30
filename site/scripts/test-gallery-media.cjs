// Exercises the exact catalog/browser upload logic offline; no service or credentials.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
function load(file, deps = {}) {
  const src=readFileSync(path.resolve(__dirname,'..','src',file),'utf8');
  const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const out={};new Function('exports','require','process',code)(out,n=>{if (!(n in deps)) throw new Error('unexpected '+n);return deps[n];},{env:{NEXT_PUBLIC_SUPABASE_URL:'https://test.invalid'}});
  return out;
}
const media=load('components/immersive/workMedia.ts');
const id=n=>`ddea3c50-7c5a-453c-af2e-${String(n).padStart(12,'0')}`;
const item=(n,kind='image',serviceGroup='nails',extra={})=>({id:id(n),src:`/salon/media/work-${n}.${kind==='video'?'mp4':'jpg'}`,kind,serviceGroup,title:'Item '+n,showHome:true,showAbout:true,showService:true,technicianId:null,...extra});
const data=(value)=>({getSettings:async()=>value,getStaff:async()=>[{id:'emily',slug:'emily',name:'Emily'}]});
const sdk=(value={},seed=[])=>load('lib/galleryMedia.ts',{'@/components/immersive/workMedia':media,'./data':data(value),'./galleryMediaSeed.json':{items:seed}});

test('safe distinct photo and video types retain first-party paths only',()=>{
  assert.equal(media.allowedWorkMedia('/salon/media/full.mov','video'),true);
  assert.equal(media.allowedWorkMedia('/salon/media/full.mov'),false);
  assert.equal(media.allowedWorkMedia('https://test.invalid/storage/v1/object/public/salon-media/a/b.mp4','video'),true);
  for(const src of ['/salon/media/../x.mp4','/salon/media//x.mp4','/salon/media/%2e%2e/x.mp4','https://unrelated.invalid/x.mp4',
    'https://test.invalid/storage/v1/object/public/other/x.mp4','https://test.invalid/storage/v1/object/public/salon-media/a/x.mp4?token=other','https://test.invalid:80/storage/v1/object/public/salon-media/x.mp4'])
    assert.equal(media.allowedWorkMedia(src,'video'),false,src);
  assert.deepEqual(['/salon/img.jpg','/salon/video.mp4'].filter(media.allowedWorkMedia),['/salon/img.jpg']);
});
test('preserve exact catalog order and only allow approved extension media on home',()=>{
  const g=sdk();
  const rows=[item(1,'video','hair',{technicianId:'emily',poster:'/salon/poster.webp'}),item(2,'image','nails'),item(3,'video','brows'),item(4,'image','lashes'),item(5,'image','other',{showService:false}),item(6,'image','nails',{technicianId:'missing'})];
  const catalog=g.readGalleryMedia({gallery_media:{items:[...rows,rows[0],item(7,'video','hair',{src:'https://unrelated.invalid/x.mp4'})],revision:4}});
  assert.equal(catalog.revision,4);assert.deepEqual(catalog.items.map(x=>x.id),rows.map(x=>x.id));
  const image=g.publicGalleryMedia(catalog,[{id:'emily',slug:'emily',name:'Emily'}]);
  assert.deepEqual(image.home.map(x=>x.id),[id(1),id(2),id(3),id(6)]);
  assert.deepEqual(image.about.map(x=>x.id),rows.map(x=>x.id));
  assert.equal(image.services.brows[0].kind,'video');assert.equal(image.services.lashes[0].kind,'image');assert.deepEqual(image.services.other,[]);
  assert.equal(image.staff.emily.length,1);assert.equal(image.staff.emily[0].by,'Emily');assert.equal(image.home[3].by,null);
});
test('first import video-first; later additions first; settings remove and hide seed persist',async()=>{
  const rows=[item(1,'image'),item(2,'video'),item(3,'video'),item(4,'image')];
  assert.deepEqual(sdk().prependGalleryBatch([],rows).map(x=>x.id),[id(2),id(3),id(1),id(4)]);
  assert.deepEqual(sdk().prependGalleryBatch([rows[0]],[rows[3],rows[2]]).map(x=>x.id),[id(4),id(3),id(1)]);
  assert.deepEqual((await sdk({},rows).getGalleryMedia()).home.map(x=>x.id),rows.map(x=>x.id));
  assert.deepEqual((await sdk({gallery_media:{revision:1,items:[]}},rows).getGalleryMedia()).home,[]);
  const published=[{...rows[2],showHome:false}, rows[1],rows[0]];
  assert.deepEqual((await sdk({gallery_media:{revision:2,items:published}},rows).getGalleryMedia()).home.map(x=>x.id),[id(2),id(1)]);
});
test('upload uses the exact File object and passes all bytes without transformation',async()=>{
  const g=sdk();const original=new File([Buffer.from([1,4,7,231]),Buffer.alloc(7_000_000,197)],'original.mp4',{type:'video/mp4'});
  let calls=0;
  const client={upload:async(name,file,options)=>{calls++;assert.equal(name,`${id(1)}/work/${id(2)}.mp4`);assert.equal(file,original);
    assert.equal(file.size,7_000_004);assert.deepEqual(options,{contentType:'video/mp4',upsert:false,cacheControl:'31536000'});return {error:null};},
    getPublicUrl:name=>({data:{publicUrl:`https://test.invalid/storage/v1/object/public/salon-media/${name}`}})};
  assert.equal((await g.uploadGalleryOriginal(client,id(1),id(2),original)).kind,'video');assert.equal(calls,1);
  await assert.rejects(()=>g.uploadGalleryOriginal(client,id(1),id(2),new File(['fixture'],'fake.mp4',{type:'text/html'})),/Invalid/);assert.equal(calls,1);
});

test('put supplemental videos after nails; preserve opt-outs and keep legacy photos off home',()=>{
  const g=sdk();
  const items=[
    item(1,'video','brows',{showHome:false}),
    item(2,'image','other'),
    item(3,'video','hair'),
    item(4,'image','nails'),
    item(5,'video','nails'),
    item(6,'video','lashes',{showAbout:false,showHome:false}),
    item(7,'video','other',{showHome:false}),
    item(8,'video','other'),
    item(9,'video','nails'),
    item(10,'video','hair'),
  ];
  const pending=g.readGalleryMedia({gallery_media:{items}});
  const before=g.homeReelOrder(g.publicGalleryMedia(pending,[]).home);
  assert.deepEqual(before.hair.map(x=>x.id),[id(3),id(10)]);
  assert.deepEqual(before.nails.map(x=>x.id),[id(5),id(9),id(1),id(8),id(4)]);
  const saved=g.readGalleryMedia({gallery_media:{...pending,items:pending.items.map(x=>x.id===id(1)?{...x,showHome:false}:x)}});
  assert.equal(saved.homePlacementVersion,1);
  assert.deepEqual(g.homeReelOrder(g.publicGalleryMedia(saved,[]).home).nails.map(x=>x.id),[id(5),id(9),id(8),id(4)]);
});
