// Pure, offline hair-colour renderer. Use the actual hair class probability (not a binary/copper mask).
// No imports, DOM, GPU, WASM, or model bundled. Inputs must show the exact same, unmirrored frame.
const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
const luma=(r,g,b)=>(54*r+183*g+19*b+128)>>8;
function blur(a,w,h,r){
  const row=new Float32Array(w*h),out=new Float32Array(w*h);
  for(let y=0;y<h;y++){let sum=0,k=y*w;for(let i=0;i<Math.min(w,r+1);i++)sum+=a[k+i];
    for(let x=0;x<w;x++){row[k+x]=sum/(Math.min(w-1,x+r)-Math.max(0,x-r)+1);
      if(x>=r)sum-=a[k+x-r];if(x+r+1<w)sum+=a[k+x+r+1];}}
  for(let x=0;x<w;x++){let sum=0;for(let i=0;i<Math.min(h,r+1);i++)sum+=row[i*w+x];
    for(let y=0;y<h;y++){out[y*w+x]=sum/(Math.min(h-1,y+r)-Math.max(0,y-r)+1);
      if(y>=r)sum-=row[(y-r)*w+x];if(y+r+1<h)sum+=row[(y+r+1)*w+x];}}
  return out;
}
function axis(n,m){
  const base=new Int32Array(n),frac=new Float32Array(n);
  for(let i=0;i<n;i++){const f=limit((i+.5)*m/n-.5,0,m-1);base[i]=Math.min(m-2,f|0);frac[i]=f-base[i];}
  return [base,frac];
}
function sample(a,i,w,fx,fy){return (a[i]+fx*(a[i+1]-a[i]))*(1-fy)+(a[i+w]+fx*(a[i+w+1]-a[i+w]))*fy;}
function quantile(hist,n,q){let t=0;for(let i=0;i<256;i++){t+=hist[i];if(t>=n*q)return i;}return 255;}
export function prepareHairStrands(rgba,W,H,probability,mw,mh,{guideMax=192}={}){
  if(!Number.isInteger(W)||!Number.isInteger(H)||!Number.isInteger(mw)||!Number.isInteger(mh)||Math.min(W,H,mw,mh)<2||rgba.length!==4*W*H||probability.length!==mw*mh)throw TypeError('Expected aligned RGBA frame and hair confidence map');
  const scale=Math.min(1,limit(guideMax,32,384)/Math.max(mw,mh),W/mw,H/mh);
  const w=Math.max(2,Math.round(mw*scale)),h=Math.max(2,Math.round(mh*scale)),N=w*h;
  const [mx,mu]=axis(w,mw),[my,mv]=axis(h,mh),M=Array.from({length:8},()=>new Float32Array(N));
  let left=w,top=h,right=-1,bottom=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=y*w+x;
    const i=4*(Math.min(H-1,((y+.5)*H/h)|0)*W+Math.min(W-1,((x+.5)*W/w)|0));
    const a=sample(probability,my[y]*mw+mx[x],mw,mu[x],mv[y]),L=luma(rgba[i],rgba[i+1],rgba[i+2])/255,C=(rgba[i]-rgba[i+2])/255;
    if(a>.045){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    M[0][j]=L;M[1][j]=C;M[2][j]=a;M[3][j]=L*L;M[4][j]=C*C;M[5][j]=L*C;M[6][j]=L*a;M[7][j]=C*a;
  }
  if(right<left)return {W,H,x:0,y:0,w:0,h:0,alpha:new Uint8Array(0),tone:[0,85,220]};
  // Fit alpha to local structure in two original-photo channels. The regularizer prevents noise halos.
  const R=3,E=.0009,[L,C,P,LL,CC,LC,LP,CP]=M.map(a=>blur(a,w,h,R));
  for(let j=0;j<N;j++){let vL=Math.max(0,LL[j]-L[j]*L[j])+E,vC=Math.max(0,CC[j]-C[j]*C[j])+E,cLC=LC[j]-L[j]*C[j];
    let bL=LP[j]-L[j]*P[j],bC=CP[j]-C[j]*P[j],inv=1/Math.max(E*E,vL*vC-cLC*cLC);
    M[3][j]=(bL*vC-bC*cLC)*inv;M[4][j]=(bC*vL-bL*cLC)*inv;M[5][j]=P[j]-M[3][j]*L[j]-M[4][j]*C[j];}
  const [A,B,D]=[3,4,5].map(k=>blur(M[k],w,h,R));const pad=R*2+2;
  // Learn local sure-foreground and sure-background colour. At a mixed edge a
  // semantic probability alone often covers a strip of ceiling or forehead.
  const Q=Array.from({length:6},()=>new Float32Array(N));
  for(let j=0;j<N;j++){const f=limit((M[2][j]-.94)/.06,0,1),b=limit((.06-M[2][j])/.06,0,1);
    Q[0][j]=f;Q[1][j]=f*M[0][j];Q[2][j]=f*M[1][j];Q[3][j]=b;Q[4][j]=b*M[0][j];Q[5][j]=b*M[1][j];}
  const [fw,fl,fc,bw,bl,bc]=Q.map(a=>blur(a,w,h,Math.max(6,Math.round(Math.max(w,h)/13))));
  const bgL=Q[0],bgC=Q[1],dl=Q[2],dc=Q[3],invD=Q[4],ease=Q[5];
  for(let j=0;j<N;j++){const f=Math.max(.001,fw[j]),b=Math.max(.001,bw[j]),F=fl[j]/f,G=fc[j]/f;
    bgL[j]=bl[j]/b;bgC[j]=bc[j]/b;dl[j]=F-bgL[j];dc[j]=G-bgC[j];
    const dist=dl[j]*dl[j]+.46*dc[j]*dc[j];invD[j]=1/Math.max(.0005,dist);
    ease[j]=limit((b-.012)/.08,0,1)*limit((f-.012)/.10,0,1)*limit((dist-.002)/.020,0,1);}
  const sx=Math.max(0,Math.floor((left-pad)*W/w)),sy=Math.max(0,Math.floor((top-pad)*H/h));
  const ex=Math.min(W,Math.ceil((right+1+pad)*W/w)),ey=Math.min(H,Math.ceil((bottom+1+pad)*H/h));
  const rw=ex-sx,rh=ey-sy,alpha=new Uint8Array(rw*rh),strandLuma=new Uint8Array(rw*rh),hist=new Uint32Array(256);let count=0;
  const [gx,fx]=axis(W,w),[gy,fy]=axis(H,h);
  for(let y=sy;y<ey;y++){let k=(y-sy)*rw,i=(y*W+sx)*4,gyw=gy[y]*w,Y=fy[y];
    for(let x=sx;x<ex;x++,i+=4,k++){const j=gyw+gx[x],X=fx[x],lum=luma(rgba[i],rgba[i+1],rgba[i+2]),chr=rgba[i]-rgba[i+2];
      const p=sample(M[2],j,w,X,Y);
      let a=sample(A,j,w,X,Y)*lum/255+sample(B,j,w,X,Y)*chr/255+sample(D,j,w,X,Y);
      // Trust high-confidence interior. Never erode a fixed-width band along the forehead.
      if(p>.96)a=Math.max(a,(p-.96)*10+.60);
      let strand=lum;const mix=ease[j];if(mix>.005){
        const component=((lum/255-bgL[j])*dl[j]+.46*(chr/255-bgC[j])*dc[j])*invD[j];
        const support=limit((component-.13)/.72,0,1);
        a-=mix*Math.max(0,a-support);
        // Pixel light at a partly covered hairline is a mix of skin/background
        // and fibres. Do not treat that borrowed light as a white hair highlight.
        const fg=(bgL[j]+dl[j])*255;
        const edgeWeight=limit((1.05-component)/.78,0,1)*mix;
        strand+=(fg-lum)*edgeWeight;
      }
      a=limit((a-.035)/.93,0,1);a=a*a*(3-2*a);
      strandLuma[k]=strand;alpha[k]=Math.round(255*a);if(a>.80){hist[lum]++;count++;}}}
  return {W,H,x:sx,y:sy,w:rw,h:rh,alpha,strandLuma,tone:count>16?[quantile(hist,count,.04),quantile(hist,count,.5),quantile(hist,count,.975)]:[0,85,220]};
}
export function paintHairStrands(src,matte,hex,{strength=1,output}={}){
  if(!/^#[\da-f]{6}$/i.test(hex)||!Number.isFinite(strength))throw TypeError('Expected CSS hex colour and finite strength');
  const {W,H,x,y,w,h,alpha,strandLuma,tone}=matte;
  if(src.length!==4*W*H||output?.length!==undefined&&output.length!==src.length||output?.buffer===src.buffer)throw TypeError('Use a separate full-size destination');
  const target=output||new Uint8ClampedArray(src.length);target.set(src);if(!w||!h)return target;
  const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),t=luma(...c),white=t>190;
  const lo=t*(white?.48:.35),mid=t*(white?.77:.79),high=Math.min(248,t+(255-t)*(white?.50:.36));
  const [p0,p1,p2]=tone,b=Math.max(p0+3,p1),d=Math.max(b+6,p2),lut=new Uint8ClampedArray(768);
  for(let l=0;l<256;l++){let v=l<b?mid+Math.min((mid-lo)/(b-p0),2.1)*(l-b):mid+Math.min((high-mid)/(d-b),1.85)*(l-b);
    v=limit(v,0,255);const sat=Math.min(1,v/Math.max(t,1))*(1-.82*limit((v-mid)/Math.max(1,255-mid),0,1));
    for(let n=0;n<3;n++)lut[l*3+n]=v+(c[n]-t)*sat;}
  const weight=limit(strength,0,1)/255;
  for(let r=0,k=0;r<h;r++){let i=((y+r)*W+x)*4;for(let s=0;s<w;s++,i+=4,k++){const a=alpha[k]*weight;if(!a)continue;
    const z=strandLuma[k]*3;
    target[i]=src[i]+a*(lut[z]-src[i]);target[i+1]=src[i+1]+a*(lut[z+1]-src[i+1]);target[i+2]=src[i+2]+a*(lut[z+2]-src[i+2]);}}
  return target;
}
