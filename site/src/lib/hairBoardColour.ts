import { paintHairStrands, prepareHairStrands, type HairMatte } from "./hair-strand-v2.mjs";
import { detectHairForStill } from "./hair-strand-v3.mjs";
import type { ImageSegmenter } from "@mediapipe/tasks-vision";

type Rect={x:number;y:number;w:number;h:number};
export type BoardCells={cols:number;rows:number;start:number;count:number;padding?:number};
export type BoardColourSession={render:(hex:string,signal:AbortSignal,onProgress?:(done:number,total:number)=>void)=>Promise<Blob|null>};
export function gridCell(W:number,H:number,{cols,rows,padding=0}:BoardCells,i:number):Rect{
 const col=i%cols,row=Math.floor(i/cols),x=Math.round(col*W/cols)+(col?padding:0),y=Math.round(row*H/rows)+(row?padding:0);
 return {x,y,w:Math.round((col+1)*W/cols)-(col<cols-1?padding:0)-x,h:Math.round((row+1)*H/rows)-(row<rows-1?padding:0)-y};
}
let loader:Promise<ImageSegmenter>|undefined;
function loadModel(){
 loader??=import("@mediapipe/tasks-vision").then(({ImageSegmenter})=>ImageSegmenter.createFromOptions(
  {wasmLoaderPath:"/mediapipe/vision_wasm_internal.js",wasmBinaryPath:"/mediapipe/vision_wasm_internal.wasm"},
  {baseOptions:{modelAssetPath:"/models/hair-segmenter-v1.tflite",delegate:"CPU"},runningMode:"IMAGE",outputCategoryMask:false,outputConfidenceMasks:true}))
  .catch(e=>{loader=undefined;throw e;});
 return loader;
}
function decode(s:unknown,length:number):Uint8Array|null{
 if(typeof s!=="string"||s.length!==4*Math.ceil(length/3))return null;
 try{const b=atob(s);return b.length===length?Uint8Array.from(b,c=>c.charCodeAt(0)):null;}catch{return null;}
}
function packed(entry:unknown,W:number,H:number):HairMatte|null{
 if(!entry||typeof entry!=="object")return null;
 const {x,y,w,h,tone,alpha,strandLuma}=entry as {x:number;y:number;w:number;h:number;tone:[number,number,number];alpha:unknown;strandLuma:unknown};
 if(![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<1||h<1||x+w>W||y+h>H||!Array.isArray(tone)
    ||tone.length!==3||!tone.every(n=>Number.isInteger(n)&&n>=0&&n<=255)||tone[0]>tone[1]||tone[1]>tone[2])return null;
 const a=decode(alpha,w*h),l=decode(strandLuma,w*h);return a&&l?{W,H,x,y,w,h,tone,alpha:a,strandLuma:l}:null;
}
function safeAsset(src:string){return /^\/studio-hair-(?:woman|greek|man|bronde)-4x5\.webp$/.test(src);}
// An opaque RGB PNG made from the public sample sheet. R: alpha, G: original
// strand lightness, B: three ordered lighting landmarks in the first row.
type SheetPack={kind:"png";pixels:ImageData}|{kind:"json";tiles:unknown[]};
function unpackPng(pixels:ImageData,rect:Rect,W:number,H:number):HairMatte|null{
 if(pixels.width!==W||pixels.height!==H||rect.w<3)return null;
 const {data}=pixels,{x,y,w,h}=rect;
 const start=4*(y*W+x);
 const tone:[number,number,number]=[data[start+2],data[start+6],data[start+10]];
 if(tone[0]>tone[1]||tone[1]>tone[2]||tone[0]===tone[2])return null;
 let l=w,t=h,r=-1,b=-1;
 for(let j=0;j<h;j++){let i=4*((y+j)*W+x);
  for(let k=0;k<w;k++,i+=4)if(data[i]){l=Math.min(l,k);t=Math.min(t,j);r=Math.max(r,k);b=Math.max(b,j);}
 }
 if(r<l||b<t)return null;
 const mw=r-l+1,mh=b-t+1,alpha=new Uint8Array(mw*mh),strandLuma=new Uint8Array(mw*mh);
 for(let j=t,n=0;j<=b;j++){let i=4*((y+j)*W+x+l);
  for(let k=l;k<=r;k++,i+=4,n++){alpha[n]=data[i];strandLuma[n]=data[i+1];}
 }
 return {W:w,H:h,x:l,y:t,w:mw,h:mh,alpha,strandLuma,tone};
}
async function loadPngPack(src:string):Promise<SheetPack|null>{
 try{
  const path="/models/"+src.slice(1).replace(/\.webp$/,"-mask.png");
  const img=new Image();img.src=path;await img.decode();
  if(img.naturalWidth<=0||img.naturalHeight<=0||img.naturalWidth*img.naturalHeight>4_200_000)return null;
  const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext("2d");if(!ctx)return null;
  try{ctx.drawImage(img,0,0);return {kind:"png",pixels:ctx.getImageData(0,0,canvas.width,canvas.height)};}
  finally{canvas.width=canvas.height=1;}
 }catch{return null;}
}

async function pack(src:string,cells:BoardCells):Promise<SheetPack|null>{
 if(!safeAsset(src))return null;
 const png=await loadPngPack(src);if(png)return png;
 try{
  const path="/models/hair-boards/"+src.slice(1).replace(/\.webp$/,".json");
  const res=await fetch(path,{credentials:"same-origin",redirect:"error",cache:"force-cache"});
  if(!res.ok||!res.headers.get("content-type")?.includes("json"))return null;
  const x:unknown=await res.json();
  if(!x||typeof x!=="object")return null;
  const p=x as {v?:number;cols?:number;rows?:number;tiles?:unknown[]};
  return p.v===1&&p.cols===cells.cols&&p.rows===cells.rows&&Array.isArray(p.tiles)&&p.tiles.length===cells.cols*cells.rows?{kind:"json",tiles:p.tiles}:null;
 }catch{return null;}
}
function yieldTile(signal:AbortSignal){return new Promise<void>(resolve=>{
 if(signal.aborted){resolve();return;}
 // Break main-thread work into tiles. No animation/idle callbacks survive a hidden page.
 setTimeout(resolve,0);
 });}

export function createBoardColourSession(src:string,cells:BoardCells):BoardColourSession{
 if(!safeAsset(src)&&!/^data:image\/(?:jpeg|png);base64,/.test(src))throw new Error("Unsupported grid");
 const {cols, rows, start, count}=cells;
 if(![cols,rows,start,count].every(Number.isInteger)||cols<1||rows<1||cols*rows>20||start<0||count<1||start+count>cols*rows)throw new Error("Invalid grid");
 const tiles = new Map<number,HairMatte|null>();
 let source:Promise<HTMLImageElement>|undefined;
 let bundled:Promise<SheetPack|null>|undefined;
 let serial:Promise<unknown>=Promise.resolve();
 async function work(hex:string,signal:AbortSignal,onProgress?:(done:number,total:number)=>void){
  if(signal.aborted)return null;
  source??=(async()=>{const img=new Image();img.src=src;await img.decode();
   if(img.naturalWidth<cols*32||img.naturalHeight<rows*32||img.naturalWidth*img.naturalHeight>4_200_000)throw new Error("Invalid source");
   return img;
  })();
  bundled??=pack(src,cells);
  const [img,bundle]=await Promise.all([source,bundled]);
  if(signal.aborted)return null;
  const W=img.naturalWidth,H=img.naturalHeight, sheet=document.createElement("canvas"),tile=document.createElement("canvas");
  sheet.width=W;sheet.height=H;
  const ctx=sheet.getContext("2d");const work=tile.getContext("2d",{willReadFrequently:true});
  if(!ctx||!work)throw new Error("Canvas unavailable");
  ctx.drawImage(img,0,0);
  let usable=0;
  try{
   for(let i=start;i<start+count;i++){
    if(signal.aborted)return null;
    const r=gridCell(W,H,cells,i);
    if(tile.width!==r.w)tile.width=r.w;if(tile.height!==r.h)tile.height=r.h;
    work.drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
    const pixels=work.getImageData(0,0,r.w,r.h);
    if(!tiles.has(i)){
     let matte=bundle?.kind==="png"?unpackPng(bundle.pixels,r,W,H):packed(bundle?.tiles[i],r.w,r.h);
     if(!matte){
      const net=await loadModel();if(signal.aborted)return null;
      const detection=detectHairForStill(tile,net);
      if(detection)matte=prepareHairStrands(pixels.data,r.w,r.h,detection.data,detection.w,detection.h);
     }
     if(matte){
      let yes=0;for(const value of matte.alpha)if(value>=180)yes++;
      if(yes<Math.max(28,r.w*r.h*.003)||yes>r.w*r.h*.79)matte=null;
     }
     tiles.set(i,matte);
    }
    const matte=tiles.get(i);
    if(matte){const data=paintHairStrands(pixels.data,matte,hex);
     pixels.data.set(data);ctx.putImageData(pixels,r.x,r.y);usable++;}
    onProgress?.(i-start+1,count);
    // Cold inference stays responsive. Cached paints need fewer yields.
    if(!bundle||i%4===0)await yieldTile(signal);
   }
   if(signal.aborted||!usable)return null;
   // PNG keeps the original cell, whitespace, and every untouched pixel exact.
   return await new Promise<Blob|null>(resolve=>sheet.toBlob(resolve,"image/png"));
  }finally{sheet.width=tile.width=1;sheet.height=tile.height=1;}
 }
 return {render(hex,signal,onProgress){
  const next=serial.then(()=>work(hex,signal,onProgress));
  serial=next.catch(()=>{});return next;
 }};
}
