// Device-only, aesthetic suggestions, not a skin-tone classifier. Never persist or send
// landmarks, sampled pixels or numerical features. The image API sees only the chosen dye.
export type SuggestedShade = "chestnut"|"espresso"|"honey"|"copper"|"burgundy";
export type ShadeIdeas = {shades:[SuggestedShade,SuggestedShade,SuggestedShade]; matched:boolean};
type RGB=[number,number,number];
type Point={x:number;y:number};
export const neutralIdeas=():ShadeIdeas=>({shades:["chestnut","honey","espresso"],matched:false});
const med=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]};
const lum=([r,g,b]:RGB)=>r*.2126+g*.7152+b*.0722;
export function suggestFromCheeks(left:RGB[],right:RGB[]):ShadeIdeas {
  const valid=(pixel:RGB)=>pixel.every(v=>Number.isFinite(v)&&v>5&&v<250);
  if([left,right].some(side=>side.length<9 || side.filter(valid).length/side.length<.8))return neutralIdeas();
  const typical=(v:RGB[])=>[0,1,2].map(k=>med(v.filter(valid).map(p=>p[k]))) as RGB;
  const a=typical(left),b=typical(right),maxY=Math.max(lum(a),lum(b));
  if(maxY<22 || Math.abs(lum(a)-lum(b))>maxY*.4 || maxY>238)return neutralIdeas();
  const norm=(x:RGB)=>x.map(v=>v/x.reduce((s,n)=>s+n,0));
  const A=norm(a),B=norm(b);
  if(A.some((v,i)=>Math.abs(v-B[i])>.047))return neutralIdeas(); // unequal lighting / colourful reflection
  const p=a.map((v,i)=>(v+b[i])/2) as RGB;
  const [r,g,bl]=p;
  if(r<g*.96 || g<bl*.87 || r>g*1.95 || g>bl*1.9 || Math.max(...p)/Math.min(...p)>2.8)return neutralIdeas();
  const spread=(side:RGB[])=>{const l=side.filter(valid).map(lum).sort((a,b)=>a-b);return l[Math.floor(.85*l.length)]-l[Math.floor(.15*l.length)]};
  if([left,right].some(side=>spread(side)>maxY*.45))return neutralIdeas();
  // These are creative palette choices, never labels assigned to people.
  const balance=(g-bl)/g-(r-g)/r;
  const shades:ShadeIdeas["shades"]=balance>.035?["honey","chestnut","copper"]:
    balance<-.08?["espresso","burgundy","chestnut"]:["chestnut","copper","espresso"];
  return {shades,matched:true};
}
export function paletteAtFace(data:Uint8ClampedArray,w:number,h:number,faces:Point[][]):ShadeIdeas{
  if(faces.length!==1||faces[0].length<426)return neutralIdeas();
  const face=faces[0], a=face[205],b=face[425];
  if([a,b].some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<=0||p.x>=1||p.y<=0||p.y>=1))return neutralIdeas();
  const separation=Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
  if(separation<15||Math.abs((a.y-b.y)*h)>separation*.48)return neutralIdeas();
  const rad=Math.max(2,Math.min(14,Math.round(separation*.055)));
  const sample=(p:Point)=>{
    const x=Math.round(p.x*w),y=Math.round(p.y*h),values:RGB[]=[];
    if(x-rad<0||x+rad>=w||y-rad<0||y+rad>=h)return values;
    for(let i=-rad;i<=rad;i++)for(let j=-rad;j<=rad;j++)if(i*i+j*j<=rad*rad){
      const o=((y+j)*w+x+i)*4;values.push([data[o],data[o+1],data[o+2]]);
    }return values;
  };return suggestFromCheeks(sample(a),sample(b));
}
export async function suggestOnDevice(canvas:HTMLCanvasElement):Promise<ShadeIdeas> {
  const fail=neutralIdeas();let timer:ReturnType<typeof setTimeout>|undefined, expired=false;
  async function inspect(){
    const vision=await import("@mediapipe/tasks-vision");if(expired)return fail;
    const tracker=await vision.FaceLandmarker.createFromOptions({wasmLoaderPath:"/mediapipe/vision_wasm_internal.js",wasmBinaryPath:"/mediapipe/vision_wasm_internal.wasm"},{
      baseOptions:{modelAssetPath:"/models/face-landmarker-v1.task",delegate:"CPU"},runningMode:"IMAGE",numFaces:2,minFaceDetectionConfidence:.65,minFacePresenceConfidence:.65
    });
    try{if(expired)return fail;
      const ctx=canvas.getContext("2d");if(!ctx)return fail;
      const {width:w,height:h}=canvas;
      const faces=tracker.detect(canvas).faceLandmarks;
      if(faces.length!==1)return fail;
      return paletteAtFace(ctx.getImageData(0,0,w,h).data,w,h,faces);
    }finally{tracker.close();}
  }
  try{return await Promise.race([inspect(),new Promise<ShadeIdeas>(resolve=>{timer=setTimeout(()=>{expired=true;resolve(fail)},6500)})]);}
  catch{return fail;}finally{clearTimeout(timer);}
}
