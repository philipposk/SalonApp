const assert=require("node:assert/strict"),test=require("node:test"),ts=require("typescript"),fs=require("fs"),path=require("path");
const source=fs.readFileSync(path.resolve(__dirname,"../src/lib/hairShadePalette.ts"),"utf8");
const mod={};new Function("exports","require",ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(mod,require);
const repeat=p=>Array.from({length:100},()=>p);
test("three different shades; a neutral fallback is visibly not a personalised reading",()=>{
 for(const rgb of [[188,145,95],[155,110,108],[86,69,55],[40,32,28]]){
  const res=mod.suggestFromCheeks(repeat(rgb),repeat(rgb));assert.equal(res.matched,true);assert.equal(new Set(res.shades).size,3);
 }
 for(const [a,b] of [[[10,10,9],[10,10,9]],[[0,70,200],[0,70,200]],[[220,90,90],[57,46,34]],[[255,245,240],[255,245,240]]])
  assert.deepEqual(mod.suggestFromCheeks(repeat(a),repeat(b)),mod.neutralIdeas());
});
test("identical cheek patches ignore different shirt and background pixels; reject tiny or multiple faces",()=>{
 const face=Array(478).fill({x:.5,y:.5});face[205]={x:.35,y:.34};face[425]={x:.65,y:.34};
 const canvas=rgb=>{const data=new Uint8ClampedArray(128*128*4);
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){let p=rgb;if(y>34&&y<55&&(x>35&&x<55||x>73&&x<93))p=[186,145,90];data.set([...p,255],(y*128+x)*4);}
 return data;};
 const a=mod.paletteAtFace(canvas([110,3,200]),128,128,[face]),b=mod.paletteAtFace(canvas([10,230,30]),128,128,[face]);
 assert.deepEqual(a,b);assert.equal(a.matched,true);
 assert.equal(mod.paletteAtFace(canvas([0,0,0]),128,128,[face,face]).matched,false);
 assert.equal(mod.paletteAtFace(canvas([0,0,0]),128,128,[]).matched,false);
});
