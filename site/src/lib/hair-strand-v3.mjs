// Experimental photo-only refinement reusing the existing local MediaPipe model.
// Two same-source zoom decisions must agree before the original mask can grow.
const clip=(x,l=0,h=1)=>Math.max(l,Math.min(x,h));
const smooth=x=>{x=clip(x);return x*x*(3-2*x);};
function box(q,W,H){
  const x=clip(Math.round(q.x),0,W-2),y=clip(Math.round(q.y),0,H-2);
  return {x,y,w:clip(Math.round(q.x+q.w)-x,2,W-x),h:clip(Math.round(q.y+q.h)-y,2,H-y)};
}
function hairBounds(base,W,H){
  const {w,h,data}=base;let l=w,t=h,r=-1,b=-1,count=0;
  // .5 contains the original outer silhouette without the model's stray dust.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[y*w+x]>.5){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++;}
  if(count<w*h*.007||r-l<6||b-t<6)return null;
  let sum=0,n=0,left=0,right=0;const cx=(l+r)/2,bw=r-l+1;
  for(let y=Math.ceil(t+.56*(b-t));y<=b;y++)for(let x=l;x<=r;x++){
    if(data[y*w+x]<.7)continue;sum+=x;n++;if(x<cx-.10*bw)left++;else if(x>cx+.10*bw)right++;
  }
  return {x:l/w*W,y:t/h*H,w:bw/w*W,h:(b-t+1)/h*H,centroid:n?(sum/n-l)/bw:.5,left:left/Math.max(1,n),right:right/Math.max(1,n)};
}
/** Normally leave front/long-hair portraits alone. Suggest lateral recovery on a profile only. */
export function planHairRecovery(base,W,H,{forceSide}={}){
  const hair=hairBounds(base,W,H);if(!hair)return [];
  const {x,y,w,h,centroid,left,right}=hair;
  // The target failure is a side lock or tied section near an ear, not arbitrary absent hair.
  if(!forceSide&&(w<64||h/w>1.38||w/W>.84||h/H>.65))return [];
  const side=forceSide||((centroid<.42&&left-right>.21)?'left':(centroid>.58&&right-left>.21)?'right':null);
  if(!['left','right'].includes(side))return [];
  const make=(spec)=>{const [ox,oy,sw,sh]=spec;return box({x:side==='left'?x+ox*w:x+(1-ox-sw)*w,y:y+oy*h,w:sw*w,h:sh*h},W,H);};
  return [{side,hair,wide:make([-.18,.46,1.145,1.145]),near:make([-.08,.68,.71,.897])}];
}
function sample(frame,rect,x,y){
  if(x<rect.x||y<rect.y||x>=rect.x+rect.w||y>=rect.y+rect.h)return 0;
  const {w,h,data}=frame,gx=clip((x-rect.x)/rect.w*w-.5,0,w-1),gy=clip((y-rect.y)/rect.h*h-.5,0,h-1);
  const a=Math.min(w-2,gx|0),b=Math.min(h-2,gy|0),u=gx-a,v=gy-b,i=b*w+a;
  return (data[i]+u*(data[i+1]-data[i]))*(1-v)+(data[i+w]+u*(data[i+w+1]-data[i+w]))*v;
}
/** Crop masks are still soft confidence. Never use max on raw models across the whole picture. */
export function fuseHairRecovery(base,W,H,reports){
  const data=base.data.slice(),{w,h}=base;
  let raised=0;
  for(const {side,hair,wide,near,wideOutput,nearOutput} of reports){
    if(!wideOutput||!nearOutput)continue;
    const {x,y,w:hw,h:hh}=hair;
    const y0=Math.max(0,Math.floor((y+.66*hh)*h/H)),y1=Math.min(h,Math.ceil((y+1.30*hh)*h/H));
    const lim=[Math.max(0,Math.floor((x+(side==='left' ?-.13:.56)*hw)*w/W)),Math.min(w,Math.ceil((x+(side==='left' ?.44:1.13)*hw)*w/W))];
    for(let j=y0;j<y1;j++)for(let i=lim[0];i<lim[1];i++){
      const index=j*w+i,px=(i+.5)*W/w,py=(j+.5)*H/h;
      const yy=(py-y)/hh,xx=side==='left'?(px-x)/hw:1-(px-x)/hw;
      const lat=smooth((xx+.13)/.09)*(1-smooth((xx-.32)/.12));
      const vert=smooth((yy-.66)/.12)*(1-smooth((yy-1.24)/.06));
      const p=sample(wideOutput,wide,px,py),q=sample(nearOutput,near,px,py);
      const proposal=.94*lat*vert*smooth((p-.49)/.19)*smooth((q-.63)/.18);
      if(proposal>data[index]+.02){data[index]=proposal;raised++;}
    }
  }
  return {w,h,data,raised};
}
function scan(source,rect,model,input,maxSide){
  let s=Math.min(1,maxSide/Math.max(rect.w,rect.h));
  input.width=Math.max(2,Math.round(rect.w*s));input.height=Math.max(2,Math.round(rect.h*s));
  input.getContext('2d').drawImage(source,rect.x,rect.y,rect.w,rect.h,0,0,input.width,input.height);
  let frame;
  model.segment(input,res=>{
    const hair=res.confidenceMasks?.[1];if(hair)frame={w:hair.width,h:hair.height,data:hair.getAsFloat32Array().slice()};
  });
  return frame;
}
/** Source is a Canvas with original pixel dimensions, model in IMAGE mode. */
export function detectHairForStill(source,model,{enabled=true,forceSide,maxSide=512}={}){
  const W=source.width,H=source.height,input=source.ownerDocument.createElement('canvas');
  const base=scan(source,{x:0,y:0,w:W,h:H},model,input,maxSide);
  if(!base)return null;
  const plans=enabled?planHairRecovery(base,W,H,{forceSide}):[];
  if(!plans.length)return {...base,base,crops:0,raised:0};
  const reports=plans.map(p=>({...p,wideOutput:scan(source,p.wide,model,input,maxSide),nearOutput:scan(source,p.near,model,input,maxSide)}));
  return {...fuseHairRecovery(base,W,H,reports),base,crops:reports.length*2,plans};
}
