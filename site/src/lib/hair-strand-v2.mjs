// Local photo-only V2. Same prepare/paint signature as V1 plus optional user-guided mask edits.
import {prepareHairStrands as prepareV1} from './hair-strand-render.mjs';
export const prepareHairStrands=prepareV1;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const luma=(r,g,b)=>(54*r+183*g+19*b+128)>>8;
const linear=q=>q<=.04045?q/12.92:((q+.055)/1.055)**2.4;
const gamma=q=>q<=.0031308?q*12.92:1.055*q**(1/2.4)-.055;
const linear8=Float32Array.from({length:256},(_,i)=>linear(i/255));
const y=(a)=>.2126*a[0]+.7152*a[1]+.0722*a[2];

/** Shoulder curve for changing reflectance without replacing the photo's lighting.
 *  Lerp toward achromatic light as highlights approach the exposure shoulder; retain shadows.
 *  This is a look simulation, not a dye result or calibrated inverse lighting estimate. */
export function buildLookTable(tone,hex,{natural=.72}={}){
  if(!/^#[\da-f]{6}$/i.test(hex)||!Number.isFinite(natural))throw TypeError('Expected CSS hex colour and finite naturalness');
  const rgb=[1,3,5].map(i=>linear8[parseInt(hex.slice(i,i+2),16)]),Y=y(rgb),median=clamp(linear8[tone[1]],.009,.72);
  const mid=Y>.48?(.16+.51*Y):(.015+.68*Y);
  const gain=clamp(mid*(1-median)/Math.max(.0005,median*(1-mid)),.26,26);
  const saturation=rgb.map(a=>(a/Math.max(.008,Y)-1));
  const table=new Uint8ClampedArray(768);
  for(let i=0;i<256;i++){
    const L=linear8[i];
    const mapped=gain*L/(1+(gain-1)*L);
    // Compression through the shoulder leaves local strand reflections, not chalky clipped pixels.
    let top=smooth((i-Math.max(75,tone[2]-16))/Math.max(28,255-Math.max(75,tone[2]-16)));
    const softTop=smooth((mapped-.32)/.64);
    const diffuse=mapped*(1-clamp(natural)*top*.34)+L*clamp(natural)*top*.34;
    const colourStrength=(1-Math.max(top,softTop*.85))*(.91+.09*smooth((i-12)/32));
    for(let k=0;k<3;k++){
      const channel=clamp(diffuse*(1+saturation[k]*colourStrength));
      table[i*3+k]=255*gamma(channel);
    }
  }
  return table;
}
export function paintHairStrands(src,matte,hex,{strength=1,natural=.72,output}={}){
  const {W,H,x,y,w,h,alpha,strandLuma,tone}=matte;
  if(!Number.isFinite(strength)||src.length!==4*W*H||output?.length!==undefined&&output.length!==src.length||output?.buffer===src.buffer)throw TypeError('Expected a separate output buffer of the same size');
  const lut=buildLookTable(tone,hex,{natural}),target=output||new Uint8ClampedArray(src.length);
  target.set(src);if(!w||!h||strength<=0)return target;
  const weight=clamp(strength)/255;
  for(let r=0,k=0;r<h;r++){let i=((y+r)*W+x)*4;for(let s=0;s<w;s++,i+=4,k++){
    const a=alpha[k]*weight;if(!a)continue;
    const z=(strandLuma?.[k]??luma(src[i],src[i+1],src[i+2]))*3;
    target[i]=src[i]+a*(lut[z]-src[i]);target[i+1]=src[i+1]+a*(lut[z+1]-src[i+1]);target[i+2]=src[i+2]+a*(lut[z+2]-src[i+2]);}}
  return target;
}

// User-directed brush, not an automatic claim to identify missed hair. Repeat a
// short positive stroke inside a missed ponytail / bright highlight, or erase colour
// from skin with a negative stroke. Points are in the photo's original pixel coordinates.
export function refineHairStrands(src,matte,points,{radius=18,mode='add',softness=.54,opacity=1}={}){
  if(!Array.isArray(points)||!points.length||!['add','erase'].includes(mode)||!Number.isFinite(radius+softness+opacity)||src.length!==4*matte.W*matte.H)throw TypeError('Expected aligned image, finite brush settings, and pixel-coordinate stroke');
  if(points.some(p=>!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1])))throw TypeError('Invalid brush point');
  const {W,H,tone}=matte,r=Math.ceil(clamp(radius,1,160));
  let x=matte.w?matte.x:W,y=matte.h?matte.y:H,R=matte.w?matte.x+matte.w:0,B=matte.h?matte.y+matte.h:0;
  if(mode==='add'){for(const [px,py] of points){x=Math.min(x,clamp(Math.floor(px-r),0,W));y=Math.min(y,clamp(Math.floor(py-r),0,H));R=Math.max(R,clamp(Math.ceil(px+r+1),0,W));B=Math.max(B,clamp(Math.ceil(py+r+1),0,H));}}
  if(R<=x||B<=y)return matte;
  const w=R-x,h=B-y,alpha=new Uint8Array(w*h),strandLuma=new Uint8Array(w*h);
  for(let j=0;j<matte.h;j++){const a=j*matte.w,b=(j+matte.y-y)*w+matte.x-x;alpha.set(matte.alpha.subarray(a,a+matte.w),b);if(matte.strandLuma)strandLuma.set(matte.strandLuma.subarray(a,a+matte.w),b);}
  const blur=Math.max(.08,clamp(softness)),amp=clamp(opacity);
  function stroke(px,py,qx,qy){
    let dx=qx-px,dy=qy-py,n=dx*dx+dy*dy;
    const loX=Math.max(x,Math.floor(Math.min(px,qx)-r)),hiX=Math.min(R,Math.ceil(Math.max(px,qx)+r+1)),loY=Math.max(y,Math.floor(Math.min(py,qy)-r)),hiY=Math.min(B,Math.ceil(Math.max(py,qy)+r+1));
    for(let iy=loY;iy<hiY;iy++){let k=(iy-y)*w+loX-x,i=(iy*W+loX)*4;
      for(let ix=loX;ix<hiX;ix++,k++,i+=4){
        const t=n?clamp(((ix-px)*dx+(iy-py)*dy)/n):0;
        const d2=(ix-px-dx*t)**2+(iy-py-dy*t)**2;
        if(d2>=r*r)continue;
        const a=amp*smooth((1-Math.sqrt(d2)/r)/blur);
        if(mode==='erase'){alpha[k]=Math.min(alpha[k],Math.round(255*(1-a)));continue;}
        if(a*255<=alpha[k])continue;
        alpha[k]=Math.round(255*a);strandLuma[k]=luma(src[i],src[i+1],src[i+2]);
      }
    }
  }
  if(points.length===1){const [x0,y0]=points[0];stroke(x0,y0,x0,y0);}else for(let i=1;i<points.length;i++){const [x0,y0]=points[i-1],[x1,y1]=points[i];stroke(x0,y0,x1,y1);}
  return {W,H,x,y,w,h,alpha,strandLuma,tone};
}
