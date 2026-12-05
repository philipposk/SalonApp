// Live nail try-on engine (browser only).
//
// 1. MediaPipe hand landmarks give every fingertip's position, direction and size on each frame.
//    They pass through a One Euro filter: rock steady when the hand rests, immediate when it moves.
// 2. A nail segmentation model (YOLOv8-seg, in a worker) finds the real nails. It is slower than the
//    camera, so each nail is boiled down to a few numbers in its finger's own coordinate frame
//    (centre, length, width) and re-placed every frame from the newest landmarks.
// 3. A WebGL shader draws every nail analytically from those numbers, so edges are sharp at any
//    screen size, and lights it like a lacquered curved surface. It also retouches the hand's skin.

import type { HandLandmarker, HandLandmarkerResult } from "@mediapipe/tasks-vision";
import type { NailArt, NailCharm, NailDesign, NailFinish, NailLook } from "./tryon";

export type Hint = "loading" | "nohand" | "closer" | "farther" | "nonails" | "dark" | "ok";
type Source = HTMLVideoElement | HTMLCanvasElement;

const MODEL_LOCAL = "/mediapipe/hand_landmarker.task";
const MODEL_REMOTE = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const TIPS = [4, 8, 12, 16, 20], DIPS = [3, 7, 11, 15, 19], PIPS = [2, 6, 10, 14, 18];
const SEG = 640; // model input
const SLOTS = 15; // 10 tracked fingers + up to 5 untracked nails in a photo
const FINISH: Record<NailFinish, number> = { gloss: 0, matte: 1, chrome: 2, glitter: 3, french: 4, ombre: 5, cateye: 6 };
const ART: Record<NailArt, number> = { none: 0, french: 1, dots: 2, hearts: 3, lines: 4, flowers: 5, stars: 6 };
const CHARM: Record<NailCharm, number> = { none: 0, gems: 1, pearls: 2, drops: 3, bows: 4, "raised-flower": 5, "lilac-flower": 6, shell: 7 };
// a typical nail plate's width per finger (cm), thumb first: turns "cm of added length" into pixels
const NAIL_CM = [1.55, 1.3, 1.35, 1.25, 1.05];
// second moments -> half extents for the outline the shader draws (measured on that outline)
const FP = 1.9, FQ = 1.86;
const HM = 144; // hand mask, long side

type Frame = { ox: number; oy: number; ax: number; ay: number; bx: number; by: number }; // origin, along axis, across axis (px)
type Pt = { x: number; y: number; z: number };
/** A nail in its finger's frame: centre (p along, q across) and half length / half width. */
type Nail = { cp: number; cq: number; hl: number; hw: number; rot: number; tp: number }; // rot: the nail's own direction relative to the finger (rad); tp: taper, + = wider at the tip
type Finger = { frame: Frame | null; width: number; target: Nail | null; cur: Nail | null; obs: number; miss: number; strike: number; fade: number; half?: number; stale?: boolean; slot?: number; rx?: number; ry?: number; lost?: number };
/** Two points per finger (on the nail, on the last joint) carried from frame to frame by the picture's own motion. */
type Fuse = { on: boolean; far: number; nx: number; ny: number; dx: number; dy: number; lnx: number; lny: number; ldx: number; ldy: number };
type Hand = { id: number; pts: Pt[]; raw: Pt[]; euro: Euro[]; fuse: Fuse[]; seen: number; fingers: Finger[]; side: number; facing: number };
type Gray = { w: number; h: number; d: Float32Array; w2: number; h2: number; d2: Float32Array };
type Pending = { id: number; frames: (Frame | null)[]; cx: number; cy: number; size: number };
type Found = { cx: number; cy: number; r: number; px: Float32Array; py: Float32Array; w: Float32Array; cell: number };

function mk(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const bounds = (p: Pt[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return [x0, y0, x1, y1]; };
const centre = (p: Pt[]) => { let x = 0, y = 0; for (const q of p) { x += q.x; y += q.y; } return { x: x / p.length, y: y / p.length }; };
const newFuse = (): Fuse => ({ on: false, far: 0, nx: 0, ny: 0, dx: 0, dy: 0, lnx: 0, lny: 0, ldx: 0, ldy: 0 });
const NAILPT = 0.3; // tracked nail point: this far from the tip landmark towards the last joint
const newFinger = (): Finger => ({ frame: null, width: 0, target: null, cur: null, obs: 0, miss: 0, strike: 0, fade: 0 });
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/** One Euro filter (Casiez et al.): a low-pass whose cutoff rises with speed. */
class Euro {
  private x = 0; private last = 0; private dx = 0; private on = false;
  reset() { this.on = false; }
  step(v: number, dt: number, minCut: number, beta: number, unit: number) {
    if (!this.on) { this.on = true; this.x = this.last = v; this.dx = 0; return v; }
    const al = (c: number) => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += ((v - this.last) / dt - this.dx) * al(1);
    this.last = v;
    this.x += (v - this.x) * al(minCut + beta * Math.abs(this.dx) / unit);
    return this.x;
  }
}

function frameOf2(t: Pt, d: Pt, prevWidth: number, k: number): { frame: Frame; width: number } | null {
  const dx = t.x - d.x, dy = t.y - d.y, len2 = Math.hypot(dx, dy);
  if (len2 < 2) return null;
  const len3 = Math.hypot(dx, dy, t.z - d.z);
  // the bone is rigid: its true length changes slowly, so smooth it hard to keep the nail width steady
  const width = prevWidth ? prevWidth + (len3 - prevWidth) * k : len3;
  const along = Math.max(len2, width * 0.4);
  const ux = dx / len2, uy = dy / len2;
  return { frame: { ox: t.x, oy: t.y, ax: ux * along, ay: uy * along, bx: -uy * width, by: ux * width }, width };
}

/**
 * Lucas-Kanade: where did the little window around (x, y) in picture `a` go in picture `b`?
 * Starts from a guess; returns the shift and how well the two windows then agree, or null when
 * the window is flat, off the picture, or doesn't match.
 */
function lk(a: Float32Array, b: Float32Array, w: number, h: number, x: number, y: number, r: number, gx: number, gy: number): [number, number, number] | null {
  const R = Math.max(2, Math.round(r)), n = (2 * R + 1) * (2 * R + 1);
  if (x - R - 2 < 0 || y - R - 2 < 0 || x + R + 3 >= w || y + R + 3 >= h) return null;
  const at = (m: Float32Array, px: number, py: number) => {
    const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, i = y0 * w + x0;
    return (m[i] * (1 - fx) + m[i + 1] * fx) * (1 - fy) + (m[i + w] * (1 - fx) + m[i + w + 1] * fx) * fy;
  };
  const T = new Float32Array(n), Ix = new Float32Array(n), Iy = new Float32Array(n);
  let gxx = 0, gxy = 0, gyy = 0, k = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, k++) {
    const px = x + i, py = y + j;
    T[k] = at(a, px, py);
    const ix = (at(a, px + 1, py) - at(a, px - 1, py)) / 2, iy = (at(a, px, py + 1) - at(a, px, py - 1)) / 2;
    Ix[k] = ix; Iy[k] = iy; gxx += ix * ix; gxy += ix * iy; gyy += iy * iy;
  }
  if ((gxx + gyy) / n < 3) return null; // nothing to hold on to
  const lam = 0.03 * (gxx + gyy) / 2 + 1e-3; // a direction with no detail stays at the guess
  const det = (gxx + lam) * (gyy + lam) - gxy * gxy;
  let dx = gx, dy = gy, err = 0;
  for (let it = 0; it < 8; it++) {
    if (x + dx - R - 1 < 0 || y + dy - R - 1 < 0 || x + dx + R + 2 >= w || y + dy + R + 2 >= h) return null;
    let bx = 0, by = 0; err = 0; k = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, k++) {
      const e = at(b, x + i + dx, y + j + dy) - T[k];
      bx += e * Ix[k]; by += e * Iy[k]; err += Math.abs(e);
    }
    const ux = -((gyy + lam) * bx - gxy * by) / det, uy = -((gxx + lam) * by - gxy * bx) / det;
    dx += ux; dy += uy;
    if (Math.abs(ux) + Math.abs(uy) < 0.01) break;
  }
  return [dx, dy, err / n];
}

const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv; uniform float uMirror; uniform vec2 uScale;
void main(){ vec2 c = aPos*0.5; c.y = -c.y; if(uMirror>0.5) c.x = -c.x; vUv = c*uScale+0.5; gl_Position = vec4(aPos,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uVideo, uHand;
uniform vec2 uRes;
uniform vec3 uA, uB;
uniform int uFinish, uCount;
uniform float uOpacity, uBeauty, uHandOn, uHandPx, uCompare, uMirror, uPx, uTime, uAnim;
uniform vec4 uNA[${SLOTS}]; // centre (px), unit axis towards the tip
uniform vec4 uNB[${SLOTS}]; // half length, half width (px), visibility, seed
uniform vec4 uNT[${SLOTS}]; // taper, added length (px), nail art on this nail, -
uniform vec3 uShape; // chosen tip: on, width of the free edge, roundness of its corners
uniform int uArt, uCharm;
uniform vec3 uC; // nail art colour
const vec3 LUM = vec3(0.299,0.587,0.114);
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }

// Nail outline: a rounded box, rounder at the cuticle than at the free edge. x runs towards the tip.
float sdNail(vec2 p, float hl, float hw){
  float m = min(hl,hw), r = p.x > 0. ? m*0.9 : m*0.98;
  vec2 q = abs(p)-vec2(hl,hw)+r;
  return min(max(q.x,q.y),0.)+length(max(q,0.))-r;
}

float boxR(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }
// (Inigo Quilez) trapezoid along y: half width r1 at -he, r2 at +he
float sdTrap(vec2 p, float r1, float r2, float he){
  vec2 k1 = vec2(r2,he), k2 = vec2(r2-r1,2.0*he);
  p.x = abs(p.x);
  vec2 ca = vec2(p.x-min(p.x,(p.y<0.0)?r1:r2), abs(p.y)-he);
  vec2 cb = p-k1+k2*clamp(dot(k1-p,k2)/dot(k2,k2),0.0,1.0);
  float s = (cb.x<0.0 && ca.y<0.0) ? -1.0 : 1.0;
  return s*sqrt(min(dot(ca,ca),dot(cb,cb)));
}
// A filed nail: the natural nail's cuticle and side walls, then a free edge that runs on for
// 'ext' and narrows to 'tw' with corners of radius 'tr'. Everything in px, x towards the tip.
float sdFiled(vec2 p, float hl, float hw, float ext, float tw, float tr){
  float xe = hl+ext, x0 = hl*0.7, big = hw*4.0;
  float body = boxR(vec2(p.x-big, p.y), vec2(hl+big, hw), min(hl,hw)*0.98);
  float xb = -hl-hw*2.0, slope = (hw-tw)/max(xe-x0, 1e-3);
  float wb = hw+slope*(x0-xb), he = (xe-xb)*0.5;
  float tip = sdTrap(vec2(p.y, p.x-(xb+xe)*0.5), wb-tr, tw-tr, he-tr)-tr;
  return max(body, tip);
}
float sdHeart(vec2 p){
  p.x = abs(p.x);
  if (p.y+p.x > 1.0) return length(p-vec2(0.25,0.75))-0.3535534;
  vec2 a = p-vec2(0.,1.), b = p-0.5*max(p.x+p.y,0.);
  return sqrt(min(dot(a,a),dot(b,b)))*sign(p.x-p.y);
}
float daisy(vec2 q, float R, out float core){
  float d = length(q), a = atan(q.y,q.x), s = 1.2566371;
  a = mod(a+s*0.5, s)-s*0.5;
  vec2 e = (d*vec2(cos(a),sin(a))-vec2(0.56*R,0.))/vec2(0.44*R,0.25*R);
  core = d-0.2*R;
  return (length(e)-1.0)*0.25*R;
}
float spark(vec2 q, float R){ float v = sqrt(abs(q.x))+sqrt(abs(q.y)); return (v*v-R)*0.5; }
// Relief in the nail's local frame: x along the nail; y across. This is shared
// by still and live scenes; no image sprites float independently of tracking.
float gelOval(vec2 p, vec2 r){
  vec2 q=p/r;
  return sqrt(clamp(1.0-dot(q,q),0.0,1.0));
}
float gelRelief(vec2 q, int kind, float footprint){
  if (kind == 4) {
    vec2 side=vec2(q.x,abs(q.y));
    vec2 wings=side-vec2(0.17,0.45);
    wings.x+=wings.y*0.32;
    float loop=gelOval(wings,vec2(0.36,0.49));
    float inner=gelOval(wings-vec2(0.03,0.08),vec2(0.23,0.29));
    vec2 ribbon=vec2(side.x+0.40,side.y-0.27+(side.x+0.40)*0.58);
    float tail=gelOval(ribbon,vec2(0.49,0.205))*(1.0-0.68*gelOval(ribbon+vec2(0.38,0.0),vec2(0.13,0.055)));
    float knot=gelOval(q-vec2(0.045,0.0),vec2(0.28,0.25));
    return max(0.77*loop*(1.0-0.56*inner),max(0.58*tail,0.98*knot));
  }
  if (kind == 5 || kind == 6) {
    float a=atan(q.y,q.x)+0.4;
    float spoke=mod(a+0.6283185,1.2566371)-0.6283185,r=length(q);
    vec2 petal=vec2(cos(spoke)*r-0.47,sin(spoke)*r);
    return max(0.72*gelOval(petal,vec2(0.43,0.28)),0.91*gelOval(q,vec2(0.23)));
  }
  // Shell fan stops at the hinge; use wide rays with a gently scalloped lip.
  vec2 p=q-vec2(-0.62,0.0);
  if(p.x <= 0.001)return 0.0;
  float ray=atan(p.y,p.x),r=length(p);
  float broad=1.0-smoothstep(0.76,1.08,abs(ray));
  float slow=1.0-smoothstep(0.07,0.29,footprint);
  float limit=1.37+0.064*cos(ray*14.5)*slow;
  float fade=max(0.12,footprint*0.8);
  float fan=smoothstep(0.07,0.27,r)*broad*(1.0-smoothstep(limit-fade,limit,r));
  float ribs=0.5+0.5*cos(ray*14.5);
  return fan*(0.54+0.22*ribs*slow*smoothstep(0.22,0.65,r));
}
vec3 paintRelief(vec3 rgb,vec2 q,int kind,vec2 light,float sceneE,float rimAA){
  if(dot(q,q)>1.65)return rgb;
  float h=gelRelief(q,kind,rimAA);
  float ao=gelRelief(q+light*0.18,kind,rimAA);
  rgb*=1.0-min(0.22,0.38*ao)*(1.0-smoothstep(0.0,0.16,h));
  if(h<=0.0)return rgb;
  float e=max(0.018,min(0.080,rimAA*0.34));
  vec2 slope=vec2(gelRelief(q+vec2(e,0.),kind,rimAA)-gelRelief(q-vec2(e,0.),kind,rimAA),
                  gelRelief(q+vec2(0.,e),kind,rimAA)-gelRelief(q-vec2(0.,e),kind,rimAA))/(2.0*e);
  vec3 norm=normalize(vec3(-(kind==7?0.17:0.34)*slope,1.0));
  vec3 lf=normalize(vec3(light*0.54,0.84));
  float diffuse=max(0.0,dot(norm,lf));
  float highlight=pow(max(0.0,dot(reflect(-lf,norm),vec3(0.,0.,1.))),20.0);
  vec3 gel=kind==4?vec3(0.95,0.73,0.81):kind==5?vec3(0.94,0.60,0.70):
           kind==6?vec3(0.77,0.65,0.90):mix(rgb,vec3(0.96,0.88,0.74),0.61);
  if(kind==4)gel=mix(gel,vec3(0.99,0.80,0.87),0.50*gelOval(q-vec2(0.04,0.0),vec2(0.26,0.22)));
  if(kind==5 || kind==6)gel=mix(gel,vec3(0.98,0.78,0.42),1.0-smoothstep(0.13,0.23,length(q)));
  float mask=smoothstep(0.0,0.22+rimAA*0.14,h)*(kind==7?0.80:0.98);
  vec3 tint=gel*(0.45+0.55*diffuse)*sceneE + vec3(1.,0.985,0.962)*highlight*0.48*sceneE;
  return mix(rgb,tint,mask);
}


// Hand retouch: edge-keeping blur on skin, a more even tone and a touch of light.
vec3 retouch(vec3 src, out float skinK){
  float cb = dot(src, vec3(-0.169,-0.331,0.5))+0.5, cr = dot(src, vec3(0.5,-0.419,-0.081))+0.5;
  float skin = smoothstep(0.512,0.548,cr)*smoothstep(0.75,0.68,cr)*smoothstep(0.27,0.34,cb)*smoothstep(0.535,0.49,cb);
  float hm = uHandOn > 0.5 ? smoothstep(0.08,0.62,textureLod(uHand, vUv, 1.6).r) : 1.0;
  skinK = skin*hm;
  float k = skinK*min(uBeauty*1.6,1.0);
  if (k < 0.01) return src;
  float r = uHandPx*(0.010+0.026*uBeauty);
  float lod = max(0., log2(max(r,1.))-1.2);
  vec3 acc = textureLod(uVideo, vUv, lod*0.7).rgb; float ws = 1.0;
  float sig = mix(90., 22., uBeauty);
  for (int i = 0; i < 8; i++) {
    float a = float(i)*0.7853982 + 0.39;
    float rr = r*(mod(float(i),2.) < 0.5 ? 1.0 : 0.55);
    vec3 c = textureLod(uVideo, vUv + vec2(cos(a),sin(a))*rr/uRes, lod).rgb;
    vec3 d = c-src; float w = exp(-dot(d,d)*sig);
    acc += c*w; ws += w;
  }
  vec3 sm = acc/ws;
  vec3 outc = mix(src, sm, 0.42+0.5*uBeauty);
  // even out blotchy colour: pull chroma towards the wider skin tone, keep the lightness
  vec3 wide = textureLod(uVideo, vUv, lod+2.2).rgb;
  float lo = dot(outc,LUM), lw = max(dot(wide,LUM),0.02);
  outc = mix(outc, wide*(lo/lw), 0.38*uBeauty);
  // lift and glow
  outc = outc*(1.0+0.07*uBeauty) + 0.02*uBeauty;
  outc += (1.0-outc)*sm*0.10*uBeauty;
  if (uAnim > 0.5) {
    // a slow band of light travelling over the hand
    float t = fract(uTime*0.16);
    float band = exp(-pow((vUv.x*0.8+vUv.y*0.6 - (t*2.2-0.4))/0.11, 2.0));
    outc += vec3(1.0,0.96,0.92)*band*0.09*lo;
  }
  return mix(src, clamp(outc,0.,1.), k);
}

void main(){
  vec3 src = texture(uVideo, vUv).rgb;
  if (uCompare > 0.5) { o = vec4(src,1.); return; }
  float skinK = 0.;
  vec3 base = uBeauty > 0.003 ? retouch(src, skinK) : src;
  vec2 P = vUv*uRes;
  float L = dot(src, LUM);
  float side = uMirror > 0.5 ? 1.0 : -1.0;
  vec3 Ls = normalize(vec3(0.46*side, -0.58, 0.67));

  for (int i = 0; i < ${SLOTS}; i++) {
    if (i >= uCount) break;
    vec4 A = uNA[i], B = uNB[i];
    if (B.z < 0.01) continue;
    float hl = B.x, hw = B.y;
    vec2 ax = A.zw, pr = vec2(-ax.y, ax.x);
    vec2 d = P-A.xy;
    vec2 l = vec2(dot(d,ax), dot(d,pr));
    vec4 N = uNT[i];
    float ext = N.y, xe = hl+ext;
    float pad = hw*0.5+2.0*uPx;
    if (l.x < -hl-pad || l.x > xe+pad || abs(l.y) > hw+pad) continue;
    float ys = 1.0 + N.x*clamp(l.x/hl,-1.,1.);
    l.y /= ys;
    float sd;
    if (uShape.x > 0.5) {
      // a tip can only narrow as far as its length allows
      float tw = hw*mix(1.0, uShape.y, clamp((xe-hl*0.7)/(hw*1.6), 0., 1.));
      sd = sdFiled(l, hl, hw, ext, tw, tw*uShape.z)*min(ys,1.0);
    } else sd = sdNail(l, hl, hw)*min(ys,1.0);
    float u = clamp(l.y/hw,-1.,1.), v = clamp((l.x+hl)/(hl+xe),0.,1.);
    float past = smoothstep(hl*0.8, hl, l.x)*step(0.5, ext); // on the built-out part, beyond the finger
    // soft contact shadow where the lacquer meets the skin (not past the free edge)
    float sh = exp(-pow(max(sd,0.)/(hw*0.11),2.0))*0.13*B.z*smoothstep(0.95,0.55,v)*(1.0-past);
    base *= 1.0-sh*step(0.,sd);
    float cov = clamp(0.5-sd/uPx, 0., 1.);
    if (cov <= 0.) continue;

    // light already in the picture around this nail
    float Lavg = max(dot(textureLod(uVideo, vUv+(A.xy-P)/uRes*step(0.5, ext), clamp(log2(hw*2.4),1.,6.)).rgb, LUM), 0.04);
    float E = clamp(0.62+0.62*Lavg, 0.68, 1.1);
    float shade = clamp(L/Lavg, 0.72, 1.3);

    // curved lacquered surface: (across, along, out)
    float nx = u*0.84;
    float ny = (v-0.5)*0.42 + smoothstep(0.72,1.0,v)*0.34 - smoothstep(0.22,0.0,v)*0.26;
    vec3 n = normalize(vec3(nx, ny, sqrt(max(0.06, 1.0-nx*nx-ny*ny))));
    vec3 Lg = vec3(dot(Ls.xy,pr), dot(Ls.xy,ax), Ls.z);
    vec3 Ll = normalize(mix(vec3(0.40*clamp(Lg.x*3.0,-1.,1.), 0.22, 0.89), Lg, 0.5));
    if (uAnim > 0.5) Ll = normalize(Ll + vec3(0.30*sin(uTime*1.25+B.w*6.28), 0.10*cos(uTime*0.9+B.w*4.0), 0.));
    vec3 R = vec3(2.0*n.z*n.x, 2.0*n.z*n.y, 2.0*n.z*n.z-1.0);
    float ndl = max(dot(n,Ll),0.);
    float fres = 0.04+0.96*pow(1.0-n.z, 5.0);
    float rim = smoothstep(0., hw*0.30, -sd);
    float ao = mix(0.84,1.0,rim)*mix(0.9,1.0,smoothstep(0.0,0.16,v));
    float ends = smoothstep(0.03,0.2,v)*smoothstep(1.0,0.8,v);

    vec3 c = uA; float gloss = 1.0, rough = 0.05, keep = 0.07, alpha = uOpacity;
    // French smile line: the white reaches further down at the side walls
    float smile = (0.34+0.26*u*u)*hw + ext*0.55;
    vec2 g = l/hw*13.0 + B.w*37.0; // flakes stick to the nail
    if (uFinish == 1) { gloss = 0.07; rough = 0.5; keep = 0.06; }
    else if (uFinish == 2) {
      float env = 0.5+0.5*cos(R.x*3.4 + R.y*1.3 + 0.6 + (uAnim > 0.5 ? sin(uTime*0.9)*0.8 : 0.));
      env = mix(env, 1.0, smoothstep(0.75,1.0,n.z)*0.3);
      c = mix(uA*0.45, uB, clamp(env,0.,1.)); gloss = 1.3; keep = 0.06; alpha = 1.0;
    } else if (uFinish == 3) {
      float h1 = hash(floor(g)), h2 = hash(floor(g*0.47)+11.0);
      float tw = 0.5+0.5*sin(h1*40.0 + atan(ax.y,ax.x)*9.0 + A.x*0.03 + uTime*(uAnim > 0.5 ? 3.0 : 0.6));
      float sp = step(0.80,h1)*(0.35+0.65*tw) + step(0.9,h2)*0.4;
      c = mix(uA*0.86, uB, clamp(sp,0.,1.)) + vec3(1.0)*step(0.965,h1)*tw*0.55; keep = 0.06; alpha = 1.0;
    } else if (uFinish == 4) {
      float tip = smoothstep(-1.5*uPx, 1.5*uPx, smile-(xe-l.x));
      c = mix(uA, uB, tip); alpha = mix(uOpacity, 1.0, tip);
    } else if (uFinish == 5) {
      float t = smoothstep(0.28,0.9,v);
      c = mix(uA, uB, t); alpha = mix(uOpacity, 1.0, t*0.8);
    } else if (uFinish == 6) {
      float sway = uAnim > 0.5 ? sin(uTime*0.8+B.w*5.0)*0.35 : 0.;
      float band = exp(-pow((u*0.75 + (v-0.5)*1.15 + sway)/0.24, 2.0));
      c = uA*(0.78+0.22*hash(floor(g*1.7))) + uB*band*(0.7+0.3*hash(floor(g*2.3)+5.0)); gloss = 1.15; alpha = 1.0;
    }

    // nail art, painted under the top coat. p: along the nail from the cuticle, across; in half-widths
    vec2 p = vec2((l.x+hl)/hw, l.y/hw);
    float T = (hl+xe)/hw, aa = 1.2*uPx/hw, art = 0.;
    vec3 ac = uC;
    if (N.z > 0.5 && uArt > 0) {
      if (uArt == 1) art = smoothstep(-aa*hw, aa*hw, smile-(xe-l.x));
      else if (uArt == 2) {
        vec2 gq = p/0.52; gq.y += 0.5*mod(floor(gq.x),2.);
        art = smoothstep(0.15+aa, 0.15-aa, length(fract(gq)-0.5)*0.52);
      } else if (uArt == 3) {
        float s = 0.62;
        art = smoothstep(aa, -aa, sdHeart(vec2(p.y, p.x-(T*0.55-0.5*s))/s)*s);
        float s2 = 0.3;
        art = max(art, smoothstep(aa, -aa, sdHeart(vec2(p.y+0.42, p.x-(T*0.82-0.5*s2))/s2)*s2));
      } else if (uArt == 4) {
        vec2 n1 = normalize(vec2(0.55,1.0));
        float d1 = abs(dot(p-vec2(T*0.6,0.), n1))-0.045, d2 = abs(dot(p-vec2(T*0.6+0.26,0.), n1))-0.02;
        float d3 = abs(dot(p-vec2(T*0.6-0.2,0.), n1))-0.012;
        art = smoothstep(aa, -aa, min(min(d1,d2),d3));
      } else if (uArt == 5) {
        float k1, k2;
        float f1 = daisy(p-vec2(T*0.6,0.18), 0.4, k1), f2 = daisy((p-vec2(T*0.3,-0.36)).yx, 0.26, k2);
        art = smoothstep(aa, -aa, min(f1,f2));
        float core = smoothstep(aa, -aa, min(k1,k2));
        ac = mix(uC, vec3(0.93,0.72,0.2), core); art = max(art, core);
      } else {
        float s1 = spark(p-vec2(T*0.58,0.12), 0.46), s2 = spark(p-vec2(T*0.3,-0.4), 0.22), s3 = spark(p-vec2(T*0.82,-0.34), 0.17);
        art = smoothstep(aa, -aa, min(min(s1,s2),s3));
      }
      c = mix(c, ac, art); alpha = mix(alpha, 1.0, art);
    }
    alpha = mix(alpha, 1.0, past);

    vec3 rgb = c*E*mix(1.0, shade, keep*(1.0-step(0.5, ext)))*(0.87+0.13*ndl)*ao;
    // studio strip light mirrored in the top coat: a streak along the nail, plus a soft fill and edge sheen
    float sx = (R.x-Ll.x*1.5)/(0.07+rough), sy = (R.y-Ll.y*0.5)/0.7;
    float streak = exp(-sx*sx-sy*sy)*ends;
    float fill = exp(-pow((R.x+Ll.x*0.9)/0.34,2.0))*0.05*ends;
    float real = smoothstep(1.25,1.7,L/Lavg)*L*0.12*(1.0-step(0.5, ext)); // highlights already in the photo
    vec3 spec = vec3(1.0,0.985,0.96)*((streak*0.5+fill)*E + real)*gloss;
    spec += vec3(1.0)*fres*0.16*E*min(gloss,1.0)*rim;
    if (uAnim > 0.5 && uFinish != 1) {
      // a little star of light that drifts over each nail now and then
      float ph = fract(uTime*0.22+B.w);
      vec2 sp = vec2(mix(-0.5,0.7,ph)*hl, (0.25-0.5*hash(vec2(B.w,floor(uTime*0.22+B.w))))*hw);
      vec2 q = (l-sp)/hw;
      float star = exp(-dot(q,q)*90.0) + exp(-abs(q.x)*38.0-abs(q.y)*7.0)*0.5 + exp(-abs(q.y)*38.0-abs(q.x)*7.0)*0.5;
      spec += vec3(1.0)*star*sin(ph*3.14159)*0.75;
    }
    rgb = rgb*(1.0-streak*0.25*min(gloss,1.0)) + spec;
    if (N.z > 0.5 && uCharm > 0) {
      // little 3D pieces on top of the lacquer, lit from the same side
      vec2 l2 = normalize(vec2(Ll.y, Ll.x)+1e-4);
      if (uCharm >= 4) {
        float rad = min(0.76,T*0.37);
        vec2 q = (p-vec2(T*(uCharm==7?0.63:0.57),0.0))/max(0.01,rad);
        rgb = paintRelief(rgb,q,uCharm,l2,E,aa/max(rad,0.01));
      } else for (int j = 0; j < 4; j++) {
        vec3 g3; // centre (along, across), radius
        if (uCharm == 1) { if (j > 2) break; g3 = j == 0 ? vec3(0.46,0.,0.19) : vec3(0.38, j == 1 ? -0.4 : 0.4, 0.12); }
        else if (uCharm == 2) { if (j > 2) break; g3 = vec3(T*(0.28+0.22*float(j)), 0., 0.16); }
        else g3 = j == 0 ? vec3(T*0.3,0.3,0.14) : j == 1 ? vec3(T*0.52,-0.22,0.19) : j == 2 ? vec3(T*0.74,0.2,0.12) : vec3(T*0.36,-0.42,0.08);
        vec2 q = (p-g3.xy)/g3.z; float dq = length(q), ag = aa/g3.z;
        // shadow thrown on the nail
        if (uCharm != 3) rgb *= 1.0-0.3*smoothstep(1.35, 0.7, length(q+l2*0.28))*step(1.0, dq);
        if (dq > 1.0+ag) continue;
        float m = smoothstep(1.0+ag, 1.0-ag, dq);
        if (uCharm == 1) {
          float an = atan(q.y,q.x), kf = floor(an/0.7853982+0.5), fa = kf*0.7853982;
          float tw = uAnim > 0.5 ? 0.5+0.5*sin(uTime*2.3+kf*1.7+B.w*20.0) : 0.5;
          float h = hash(vec2(kf+3.0, floor(B.w*90.0)+float(j)));
          float lit = 0.5+0.5*dot(vec2(cos(fa),sin(fa)), l2);
          vec3 gc = mix(vec3(0.55,0.66,0.86), vec3(1.0), clamp(0.25+0.6*lit+0.5*(h-0.5)+0.3*(tw-0.5),0.,1.));
          if (dq < 0.5) gc = mix(vec3(0.8,0.87,0.98), vec3(1.0), 0.5+0.5*lit*h);
          gc += vec3(1.0)*exp(-dot(q-l2*0.3,q-l2*0.3)*26.0)*0.7;
          gc *= 1.0-0.35*smoothstep(0.86,1.0,dq);
          rgb = mix(rgb, gc, m);
        } else if (uCharm == 2) {
          vec3 pn = vec3(q, sqrt(max(0.,1.0-dq*dq)));
          vec3 l3 = normalize(vec3(l2*0.55, 0.8));
          float df = max(dot(pn,l3),0.);
          vec3 pc = vec3(0.97,0.94,0.9)*(0.5+0.55*df) + vec3(0.06,0.02,0.07)*(1.0-pn.z);
          pc += vec3(1.0)*pow(max(dot(reflect(-l3,pn), vec3(0.,0.,1.)),0.), 22.0)*0.85;
          rgb = mix(rgb, pc, m);
        } else {
          float t = dot(q,-l2)*0.5+0.5;
          vec3 dc = rgb*(0.74+0.62*t*t) + vec3(1.0)*exp(-dot(q-l2*0.48,q-l2*0.48)*22.0)*0.85;
          dc *= 1.0-0.22*smoothstep(0.7,1.0,dq);
          rgb = mix(rgb, dc, m);
        }
      }
    }
    base = mix(base, clamp(rgb,0.,1.), cov*B.z*alpha);
  }
  o = vec4(base, 1.);
}`;

function hex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class NailEngine {
  private gl: WebGL2RenderingContext;
  private uni: Record<string, WebGLUniformLocation | null> = {};
  private texVideo: WebGLTexture; private texHand: WebGLTexture;
  private handCv = mk(2, 2); private handCtx: CanvasRenderingContext2D;
  private segCv = mk(SEG, SEG); private segCtx: CanvasRenderingContext2D;
  private det: HandLandmarker | null = null;
  private worker: Worker | null = null; private workerReady = false;
  private pending: Pending | null = null; private segId = 0; private segRuns = 0;
  private img: Source | null = null; private grab = mk(2, 2); private grabCtx = this.grab.getContext("2d", { alpha: false })!;
  private src: Source | null = null; private mirror = false; private still = false; private stillDone = false;
  private hands: Hand[] = [];
  private free: Finger[] = []; // nails painted where the finder saw them, when no hand is being tracked
  private raf = 0; private running = false;
  private design: NailDesign | null = null;
  private beauty = 0.6; private animated = false; private compare = false;
  private hint: Hint = "loading"; private hintSince = 0; private lastHand = 0; private lastNails = 0; private handSince = 0;
  private lumCv = mk(16, 16); private lumCtx: CanvasRenderingContext2D; private lumAt = 0; private lum = 128;
  private dirCtx = mk(32, 32).getContext("2d", { willReadFrequently: true })!;
  private pad = false; private padCv = mk(2, 2); private padCtx = this.padCv.getContext("2d", { alpha: false })!; private noHand = 0; private smallFor = 0;
  private idleSeg = 0;
  private flowCtx = mk(2, 2).getContext("2d", { willReadFrequently: true })!; private gPrev: Gray | null = null; private gCur: Gray | null = null; private fs = 1;
  private memory: { side: number; fingers: Finger[]; at: number }[] = [];
  private live = false; private tick = 0; private lastTick = -1; private clock = 0;
  private lastVideoTime = -1; private lastTrack = 0; private lastDraw = 0; private t0 = performance.now();
  private backVotes = 0; // which way the knuckles wind when the back of the hand faces the camera (learned)
  private na = new Float32Array(SLOTS * 4); private nb = new Float32Array(SLOTS * 4); private nt = new Float32Array(SLOTS * 4);
  private look: NailLook = { tip: 0, round: 0, cm: 0, art: "none", charm: "none", artColour: "#fbfaf7", accent: false };
  public segMs = 0; public nailCount = 0;

  constructor(private canvas: HTMLCanvasElement, private onHint: (h: Hint) => void, private onError: (m: string) => void) {
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This browser can't show the live preview.");
    this.gl = gl;
    const sh = (type: number, text: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    gl.useProgram(p);
    for (const n of ["uVideo", "uHand", "uRes", "uScale", "uA", "uB", "uFinish", "uCount", "uOpacity", "uBeauty", "uHandOn", "uHandPx", "uCompare", "uMirror", "uPx", "uTime", "uAnim", "uNA", "uNB", "uNT", "uShape", "uArt", "uCharm", "uC"]) this.uni[n] = gl.getUniformLocation(p, n);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit: number, mip: boolean) => {
      const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.texVideo = tex(0, true); this.texHand = tex(1, true);
    gl.uniform1i(this.uni.uVideo, 0); gl.uniform1i(this.uni.uHand, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.handCtx = this.handCv.getContext("2d", { alpha: false })!;
    this.segCtx = this.segCv.getContext("2d", { willReadFrequently: true })!;
    this.lumCtx = this.lumCv.getContext("2d", { willReadFrequently: true })!;
  }

  /** Loads hand tracking and the nail model. Safe to call once; rejects if neither can start. */
  async init() {
    const tracking = (async () => {
      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      for (const [m, d] of [[MODEL_LOCAL, "GPU"], [MODEL_LOCAL, "CPU"], [MODEL_REMOTE, "CPU"]] as const) {
        try {
          this.det = await HandLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: m, delegate: d }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.35 });
          return;
        } catch { /* try next */ }
      }
      throw new Error("Hand tracking could not start on this device.");
    })();
    const model = new Promise<void>((ok, no) => {
      const w = new Worker("/nails/seg-worker.js");
      this.worker = w;
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === "ready") { this.workerReady = true; ok(); }
        else if (m.type === "error") { if (!this.workerReady) no(new Error("The nail finder could not start on this device.")); this.pending = null; }
        else if (m.type === "result") this.onSeg(m);
      };
      w.onerror = () => { if (!this.workerReady) no(new Error("The nail finder could not start on this device.")); };
      w.postMessage({ type: "init" });
    });
    // If one branch fails, wait for the other to settle so the caller can dispose both.
    const results = await Promise.allSettled([tracking, model]);
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }

  setDesign(d: NailDesign) { this.design = d; }
  /** Shape, added length, nail art and 3D pieces on top of the shade. */
  setLook(l: NailLook) { this.look = l; }
  /** Hand retouch strength, 0 (off) to 1. */
  setBeautify(level: number) { this.beauty = Math.max(0, Math.min(1, level)); }
  /** Moving light on the nails and a slow glow over the hand. */
  setAnimated(on: boolean) { this.animated = on; }
  setCompare(on: boolean) { this.compare = on; }

  /** A playing <video> (live camera) or a canvas holding a photo. */
  setSource(src: Source, mirror: boolean, live = src instanceof HTMLVideoElement) {
    this.src = src; this.img = null; this.mirror = mirror; this.still = !live; this.live = live;
    this.gPrev = this.gCur = null; this.memory = []; this.pad = false; this.noHand = 0;
    this.stillDone = false; this.hands = []; this.free = []; this.pending = null; this.segRuns = 0; this.lastVideoTime = -1;
    this.lastHand = this.lastNails = this.handSince = 0;
    this.det?.setOptions({ runningMode: this.still ? "IMAGE" : "VIDEO" }).catch(() => {});
  }

  start() { if (this.running) return; this.running = true; this.lastDraw = 0; const tick = () => { if (!this.running) return; this.raf = requestAnimationFrame(tick); try { this.step(); } catch (e) { this.running = false; this.onError(e instanceof Error ? e.message : "Something went wrong."); } }; tick(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  /** Redraw the last captured frame without restarting the camera or tracking loop. */
  redrawSnapshot() {
    if (this.img instanceof HTMLCanvasElement && this.img.width && this.img.height) {
      this.render(this.img.width, this.img.height, this.clock);
    }
  }
  destroy() { this.stop(); this.worker?.terminate(); this.worker = null; this.det?.close(); this.det = null; }

  snapshot(type = "image/jpeg", quality = 0.92): Promise<Blob | null> {
    return new Promise((ok) => this.canvas.toBlob(ok, type, quality));
  }

  /** Where every painted nail is right now, in source pixels (for tests). */
  debugNails() {
    const out: { slot: number; x: number; y: number; ang: number; hl: number; hw: number; fade: number }[] = [];
    const add = (f: Finger, slot: number) => { const g = this.geom(f); if (g) out.push({ slot, x: g[0], y: g[1], ang: Math.atan2(g[3], g[2]), hl: g[4], hw: g[5], fade: f.fade }); };
    for (const h of this.hands) h.fingers.forEach((f, i) => add(f, h.id * 5 + i));
    this.free.forEach((f) => add(f, 10 + (f.slot ?? 0) % 5));
    return out;
  }

  private setHint(h: Hint, now: number) {
    if (h === this.hint) return;
    // don't flicker between messages
    if (now - this.hintSince < 500 && this.hint !== "loading") return;
    this.hint = h; this.hintSince = now; this.onHint(h);
  }

  private size(): [number, number] {
    const s = this.src!;
    return s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : [s.width, s.height];
  }

  /** Tests: feed the next frame of a canvas "camera" at a made-up time (ms). */
  debugFeed(t: number) { this.tick++; this.step(t); }

  private step(now = performance.now()) {
    const src = this.src, det = this.det;
    if (!src || !det) return;
    const [W, H] = this.size();
    if (!W || !H) return;
    this.clock = now;
    if (src instanceof HTMLVideoElement && src.readyState < 2) return;

    // 1. landmarks
    if (!this.still) {
      const stamp = src instanceof HTMLVideoElement ? src.currentTime : this.tick;
      if (stamp !== this.lastVideoTime) {
        this.lastVideoTime = stamp;
        // Freeze this camera frame: tracking, nail outlines and the picture on screen must all come
        // from the very same frame, or the colour trails behind a moving hand.
        const g = this.grab;
        if (g.width !== W || g.height !== H) { g.width = W; g.height = H; }
        this.grabCtx.drawImage(src, 0, 0, W, H);
        this.img = g;
        this.grabGray(g, W, H);
        this.track(this.detect(g, W, H, now), W, H, now);
        this.followFree();
      }
    } else if (!this.stillDone) {
      this.img = src;
      this.track(this.detect(src, W, H, now), W, H, now);
      this.stillDone = true;
    }

    if (!this.img) return;

    // 2. ask for fresh nail outlines whenever the worker is free
    // (with no hand and no nails in sight the finder idles between looks, to spare the battery)
    const wanted = this.still ? this.stillDone && this.segRuns < 2 : this.hands.length > 0 || this.free.length > 0 || now - this.idleSeg > 450;
    if (this.workerReady && !this.pending && wanted) { this.idleSeg = now; this.requestSeg(W, H); }

    // 3. draw
    this.render(W, H, now);
    this.guide(W, H, now);
  }

  /**
   * Hand landmarks for this frame. The hand finder misses hands that fill the picture, which is
   * exactly how people hold them up, so when it finds nothing we also show it the frame shrunk
   * inside a border, and keep doing that for as long as it works better.
   */
  private detect(img: Source, W: number, H: number, now: number): HandLandmarkerResult {
    const det = this.det!;
    const run = (s: number) => {
      let input: Source = img;
      if (s < 1) {
        const c = this.padCv, x = this.padCtx;
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        x.fillStyle = "rgb(120,120,120)"; x.fillRect(0, 0, W, H);
        x.imageSmoothingQuality = "high";
        x.drawImage(img, (W * (1 - s)) / 2, (H * (1 - s)) / 2, W * s, H * s);
        input = c;
      }
      const r = this.still ? det.detect(input as HTMLCanvasElement) : det.detectForVideo(input, now);
      if (s < 1) for (const lm of r.landmarks) for (const p of lm) { p.x = (p.x - 0.5) / s + 0.5; p.y = (p.y - 0.5) / s + 0.5; p.z /= s; }
      return r;
    };
    if (this.still) {
      let r = run(1);
      for (const s of [0.6, 0.4]) { if (r.landmarks.length) break; r = run(s); }
      return r;
    }
    const r = run(this.pad ? 0.58 : 1);
    if (!r.landmarks.length) {
      this.smallFor = 0;
      if (++this.noHand >= 4) { this.noHand = 0; this.pad = !this.pad; }
    } else {
      this.noHand = 0;
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      for (const lm of r.landmarks) for (const p of lm) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      const rel = Math.max((x1 - x0) * W, (y1 - y0) * H) / Math.min(W, H);
      // back to the full-size frame once the hand is comfortably small in it
      if (this.pad && rel < 0.5) { if (++this.smallFor > 20) { this.pad = false; this.smallFor = 0; } } else this.smallFor = 0;
    }
    return r;
  }

  /** A small grey copy of the frame (and a half-size one) for following motion between frames. */
  private grabGray(img: Source, W: number, H: number) {
    const s = 480 / Math.max(W, H), w = Math.round(W * s), h = Math.round(H * s), c = this.flowCtx;
    if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; this.gPrev = this.gCur = null; }
    c.imageSmoothingQuality = "medium";
    c.drawImage(img, 0, 0, w, h);
    const px = c.getImageData(0, 0, w, h).data;
    const old = this.gPrev, w2 = w >> 1, h2 = h >> 1;
    const g: Gray = old && old.w === w && old.h === h ? old : { w, h, d: new Float32Array(w * h), w2, h2, d2: new Float32Array(w2 * h2) };
    const d = g.d, d2 = g.d2;
    for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = px[j] * 0.299 + px[j + 1] * 0.587 + px[j + 2] * 0.114;
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = y * 2 * w + x * 2; d2[y * w2 + x] = (d[i] + d[i + 1] + d[i + w] + d[i + w + 1]) / 4; }
    this.gPrev = this.gCur; this.gCur = g; this.fs = s;
  }

  /** How far the picture at (x, y) moved since the last frame, in source pixels; null when it can't be told. */
  private flow(x: number, y: number, r: number, gx: number, gy: number): [number, number] | null {
    const a = this.gPrev, b = this.gCur, s = this.fs;
    if (!a || !b) return null;
    const rr = Math.min(10, Math.max(3, r * s));
    // coarse first, from two starting points: "the landmarks are right" and "nothing moved"
    let c = lk(a.d2, b.d2, a.w2, a.h2, x * s / 2, y * s / 2, rr / 2 + 1, gx * s / 2, gy * s / 2);
    const c0 = lk(a.d2, b.d2, a.w2, a.h2, x * s / 2, y * s / 2, rr / 2 + 1, 0, 0);
    if (c0 && (!c || c0[2] < c[2])) c = c0;
    const f = lk(a.d, b.d, a.w, a.h, x * s, y * s, rr, c ? c[0] * 2 : gx * s, c ? c[1] * 2 : gy * s);
    if (!f || f[2] > 9) return null;
    return [f[0] / s, f[1] / s];
  }

  /**
   * Live, no hand tracked (a hand held so close that only fingers show): each nail the finder saw
   * is carried along by the picture's own motion until the finder's next look corrects it.
   */
  private followFree() {
    if (this.still) return;
    for (const f of this.free) {
      if (!f.frame || f.stale) continue;
      const fl = this.flow(f.frame.ox, f.frame.oy, f.half!, 0, 0);
      if (fl) { f.frame.ox += fl[0]; f.frame.oy += fl[1]; f.lost = 0; }
      else if ((f.lost = (f.lost || 0) + 1) > 4) f.stale = true; // can't tell where it went: better gone than in the wrong place
    }
  }

  private track(res: HandLandmarkerResult, W: number, H: number, now: number) {
    const found = res.landmarks || [];
    const sides = (res.handedness || (res as unknown as { handednesses?: HandLandmarkerResult["handedness"] }).handednesses || []);
    const diag = Math.hypot(W, H);
    const dt = Math.min(0.2, Math.max(1 / 120, (now - this.lastTrack) / 1000));
    this.lastTrack = now;
    const taken = new Set<Hand>();
    // The hand finder now and then reports one hand twice, read two different ways. Same place in the
    // picture = same hand: of such a pair keep the reading that agrees with where the fingers were.
    const all = found.map((lm, n) => ({ n, raw: lm.map((p) => ({ x: p.x * W, y: p.y * H, z: p.z * W })) as Pt[] }));
    const fits = (raw: Pt[]) => {
      let best = Infinity;
      for (const h of this.hands) {
        let d = 0;
        for (let f = 0; f < 5; f++) { const u = h.fuse[f], t = raw[TIPS[f]], j = raw[DIPS[f]]; d += u.on ? Math.hypot(t.x + (j.x - t.x) * NAILPT - u.nx, t.y + (j.y - t.y) * NAILPT - u.ny) : Math.hypot(t.x - h.raw[TIPS[f]].x, t.y - h.raw[TIPS[f]].y); }
        best = Math.min(best, d);
      }
      return best;
    };
    const same = (p: Pt[], o: Pt[]) => { const a = bounds(p), q = bounds(o), ix = Math.min(a[2], q[2]) - Math.max(a[0], q[0]), iy = Math.min(a[3], q[3]) - Math.max(a[1], q[1]);
      return ix > 0 && iy > 0 && ix * iy > 0.35 * Math.min((a[2] - a[0]) * (a[3] - a[1]), (q[2] - q[0]) * (q[3] - q[1])); };
    const kept: typeof all = [];
    for (const c of all) {
      const i = kept.findIndex((k) => same(k.raw, c.raw));
      if (i < 0) kept.push(c); else if (fits(c.raw) < fits(kept[i].raw)) kept[i] = c;
    }
    kept.forEach(({ raw, n }) => {
      const mid = centre(raw);
      const label = sides[n]?.[0]?.categoryName, side = label === "Left" ? 1 : label === "Right" ? -1 : 0;
      let best: Hand | null = null, bd = diag * 0.3;
      for (const h of this.hands) {
        if (taken.has(h)) continue;
        const c = centre(h.raw), d = Math.hypot(c.x - mid.x, c.y - mid.y);
        if (d < bd) { bd = d; best = h; }
      }
      if (!best) {
        const used = new Set(this.hands.map((h) => h.id));
        const id = [0, 1].find((i) => !used.has(i));
        if (id === undefined) return;
        // a hand that comes back after a blink of the tracker still has the same nails: paint them at once
        this.memory = this.memory.filter((m) => now - m.at < 4000);
        const mi = this.memory.findIndex((m) => m.side === side);
        const fingers = mi >= 0 ? this.memory.splice(mi, 1)[0].fingers.map((f) => ({ ...newFinger(), target: f.target, cur: f.cur, obs: Math.min(f.obs, 2), width: 0 })) : TIPS.map(newFinger);
        best = { id, pts: raw.map((p) => ({ ...p })), raw, euro: raw.flatMap(() => [new Euro(), new Euro()]), fuse: TIPS.map(newFuse), seen: now, fingers, side, facing: 0 };
        this.hands.push(best);
      } else if (this.still) {
        best.pts = raw.map((p) => ({ ...p }));
      } else {
        const hs = Math.hypot(raw[9].x - raw[0].x, raw[9].y - raw[0].y) || 1;
        // The tracker sometimes re-locks onto the hand in a new place: follow at once instead of gliding there.
        let jump = 0;
        for (const t of TIPS) jump = Math.max(jump, Math.hypot(raw[t].x - best.pts[t].x, raw[t].y - best.pts[t].y) / hs);
        // the tracker re-locked somewhere else and the picture agrees nothing is where it was: follow at once
        if (jump > 0.45 && best.fuse.every((u) => u.far > 0)) { best.euro.forEach((e) => e.reset()); best.fuse.forEach((u) => (u.on = false)); }
        for (let i = 0; i < raw.length; i++) {
          const p = best.pts[i], r = raw[i];
          p.x = best.euro[i * 2].step(r.x, dt, 1.0, 3.5, hs);
          p.y = best.euro[i * 2 + 1].step(r.y, dt, 1.0, 3.5, hs);
          p.z += (r.z - p.z) * ease(dt, 0.12);
        }
      }
      // Stabiliser. Landmarks know where the finger is but tremble; the picture's own motion between
      // two frames is smooth but drifts. So each finger's two points ride on the picture's motion
      // and are only gently drawn towards the landmarks.
      const tips: Pt[] = [], dips: Pt[] = [];
      for (let f = 0; f < 5; f++) {
        // (raw landmarks here, not the smoothed ones: smoothing lags, and the lag would be passed on)
        const t = raw[TIPS[f]], d = raw[DIPS[f]], u = best.fuse[f], fin = best.fingers[f];
        const lnx = t.x + (d.x - t.x) * NAILPT, lny = t.y + (d.y - t.y) * NAILPT;
        if (this.still || !u.on) { u.on = true; u.nx = lnx; u.ny = lny; u.dx = d.x; u.dy = d.y; }
        else {
          const bone = Math.hypot(t.x - d.x, t.y - d.y) || 1;
          const wn = fin.cur && fin.width ? fin.cur.hw * fin.width : bone * 0.3;
          const go = (x: number, y: number, lx: number, ly: number, plx: number, ply: number, r: number): [number, number] => {
            const gx = lx - plx, gy = ly - ply;
            const fl = this.flow(x, y, r, gx, gy);
            let nx = x + (fl ? fl[0] : gx), ny = y + (fl ? fl[1] : gy);
            // a landmark that suddenly disagrees with a picture that hasn't moved is a wobble, not news:
            // the further off it is, the less it is believed...
            const off = Math.hypot(nx - lx, ny - ly), sg = bone * 0.25;
            const k = fl ? ease(dt, 0.5) / (1 + (off / sg) * (off / sg)) : ease(dt, 0.09);
            nx += (lx - nx) * k; ny += (ly - ny) * k;
            if (off > bone * 0.55) far = true;
            return [nx, ny];
          };
          let far = false;
          [u.nx, u.ny] = go(u.nx, u.ny, lnx, lny, u.lnx, u.lny, wn);
          [u.dx, u.dy] = go(u.dx, u.dy, d.x, d.y, u.ldx, u.ldy, bone * 0.35);
          // ...unless it keeps saying so: then the picture was wrong, and we go where the landmark is
          u.far = far ? u.far + dt : Math.max(0, u.far - dt * 2);
          if (u.far > 0.4) { u.far = 0; u.nx = lnx; u.ny = lny; u.dx = d.x; u.dy = d.y; }
        }
        u.lnx = lnx; u.lny = lny; u.ldx = d.x; u.ldy = d.y;
        const e = NAILPT / (1 - NAILPT);
        tips.push({ x: u.nx + (u.nx - u.dx) * e, y: u.ny + (u.ny - u.dy) * e, z: best.pts[TIPS[f]].z }); dips.push({ x: u.dx, y: u.dy, z: best.pts[DIPS[f]].z });
      }
      best.raw = raw; best.seen = now; taken.add(best);
      // Which side of the hand is showing: the winding of wrist -> index knuckle -> little knuckle,
      // read together with left/right. Its meaning is learned from frames where nails were found.
      best.side = side;
      const hs2 = (Math.hypot(raw[9].x - raw[0].x, raw[9].y - raw[0].y) || 1) ** 2;
      const wind = ((raw[5].x - raw[0].x) * (raw[17].y - raw[0].y) - (raw[5].y - raw[0].y) * (raw[17].x - raw[0].x)) / hs2;
      best.facing = Math.abs(wind) > 0.1 ? Math.sign(wind) * best.side : 0;
      for (let f = 0; f < 5; f++) {
        const fr = frameOf2(tips[f], dips[f], best.fingers[f].width, this.still ? 1 : ease(dt, 0.3));
        best.fingers[f].frame = fr ? fr.frame : null;
        if (fr) best.fingers[f].width = fr.width;
      }
    });
    this.hands = this.hands.filter((h) => {
      if (taken.has(h) || (!this.still && now - h.seen < 250)) return true;
      if (h.fingers.some((f) => f.target)) this.memory.push({ side: h.side, fingers: h.fingers, at: now });
      return false;
    });
    if (found.length) { this.lastHand = now; if (!this.handSince) this.handSince = now; } else this.handSince = 0;
  }

  private requestSeg(W: number, H: number) {
    // look only at the fingertips: the nails then fill more of the model's 640 px input
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, bone = 0;
    for (const h of this.hands) {
      for (const i of [...TIPS, ...DIPS, ...PIPS]) { const p = h.raw[i]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      for (const f of h.fingers) bone = Math.max(bone, f.width);
    }
    let size = Math.max(x1 - x0, y1 - y0) + bone * 2.2;
    let cx = (x0 + x1) / 2 - size / 2, cy = (y0 + y1) / 2 - size / 2;
    if (!this.hands.length) { size = Math.max(W, H); cx = (W - size) / 2; cy = (H - size) / 2; } // photo without a tracked hand: whole picture
    const c = this.segCtx;
    c.fillStyle = "rgb(114,114,114)"; c.fillRect(0, 0, SEG, SEG);
    c.imageSmoothingQuality = "high";
    c.drawImage(this.img!, cx, cy, size, size, 0, 0, SEG, SEG);
    const data = c.getImageData(0, 0, SEG, SEG).data.buffer;
    // remember where every finger was in this exact frame (unsmoothed), keyed by slot
    const frames: (Frame | null)[] = Array(SLOTS).fill(null);
    // (the stabilised frame that is on screen right now: the nail is then measured against exactly what is drawn)
    for (const h of this.hands) for (let f = 0; f < 5; f++) { const fr = h.fingers[f].frame; frames[h.id * 5 + f] = fr ? { ...fr } : null; }
    for (const f of this.free) if (f.frame) { f.rx = f.frame.ox; f.ry = f.frame.oy; }
    this.pending = { id: ++this.segId, frames, cx, cy, size };
    this.worker!.postMessage({ type: "run", id: this.pending.id, data, conf: 0.3 }, [data]);
  }

  private onSeg(m: { id: number; ms: number; nails: { score: number; x: number; y: number; w: number; h: number; mw: number; mh: number; mask: Uint8Array }[] }) {
    const pend = this.pending;
    if (!pend || pend.id !== m.id) return;
    this.pending = null; this.segRuns++; this.segMs = m.ms;
    const k = pend.size / SEG;
    // each detected nail -> its soft mask as weighted points in source pixels
    const nails: Found[] = [];
    for (const n of m.nails) {
      const cell = (n.w / n.mw) * k, px: number[] = [], py: number[] = [], w: number[] = [];
      let sx = 0, sy = 0, sw = 0;
      for (let i = 0; i < n.mask.length; i++) {
        const a = Math.min(1, Math.max(0, (n.mask[i] / 255 - 0.5) * 3 + 0.5));
        if (a <= 0) continue;
        const x = pend.cx + n.x * k + ((i % n.mw) + 0.5) * cell, y = pend.cy + n.y * k + (((i / n.mw) | 0) + 0.5) * cell;
        px.push(x); py.push(y); w.push(a); sx += x * a; sy += y * a; sw += a;
      }
      if (sw < 3) continue;
      const f: Found = { cx: sx / sw, cy: sy / sw, r: Math.sqrt(sw) * cell, px: Float32Array.from(px), py: Float32Array.from(py), w: Float32Array.from(w), cell };
      // the model sometimes reports one nail twice (a box inside a box): keep the first, stronger one
      if (nails.some((o) => Math.hypot(f.cx - o.cx, f.cy - o.cy) < Math.max(f.r, o.r) * 0.6)) continue;
      nails.push(f);
    }
    this.nailCount = nails.length;

    // match nails to fingertips, closest pairs first, one nail per finger
    const pairs: { n: number; slot: number; d: number }[] = [];
    pend.frames.forEach((fr, slot) => {
      if (!fr) return;
      const along = Math.hypot(fr.ax, fr.ay), across = Math.hypot(fr.bx, fr.by);
      const px = fr.ox - fr.ax * 0.2, py = fr.oy - fr.ay * 0.2; // a nail sits just behind the tip landmark
      nails.forEach((n, i) => { const d = Math.hypot(n.cx - px, n.cy - py); if (d < Math.max(along, across) * 0.95) pairs.push({ n: i, slot, d }); });
    });
    pairs.sort((a, b) => a.d - b.d);
    const usedN = new Set<number>(), usedS = new Set<number>();
    for (const p of pairs) {
      if (usedN.has(p.n) || usedS.has(p.slot)) continue;
      const hand = this.hands.find((h) => h.id === ((p.slot / 5) | 0));
      if (!hand) continue;
      const fit = fitNail(nails[p.n], pend.frames[p.slot]!, p.slot % 5 === 0 ? 1.1 : 0.5);
      if (!fit) continue;
      usedN.add(p.n); usedS.add(p.slot);
      this.learn(hand.fingers[p.slot % 5], fit);
    }
    for (const h of this.hands) {
      let hit = 0;
      h.fingers.forEach((f, i) => { const slot = h.id * 5 + i; if (!pend.frames[slot]) return; if (usedS.has(slot)) { f.miss = 0; hit++; } else f.miss++; });
      if (hit >= 3 && h.facing) this.backVotes = Math.max(-12, Math.min(12, this.backVotes + h.facing));
    }
    if (this.still || !this.hands.length) {
      // Nails on fingers the tracker missed are painted where the finder saw them. In a photo they
      // simply stay; live, each one is dropped the moment the picture under it changes (see checkFree).
      const old = this.free, moved: [number, number][] = [], fresh: Finger[] = [];
      this.free = [];
      let hx = 0, hy = 0, hn = 0;
      for (const h of this.hands) { hx += h.raw[9].x; hy += h.raw[9].y; hn++; }
      nails.forEach((n, i) => {
        if (usedN.has(i) || this.free.length >= SLOTS - 10) return;
        // principal axis of the mask gives the nail's direction and size
        let sxx = 0, syy = 0, sxy = 0, sw = 0;
        for (let j = 0; j < n.w.length; j++) { const dx = n.px[j] - n.cx, dy = n.py[j] - n.cy, w = n.w[j]; sxx += dx * dx * w; syy += dy * dy * w; sxy += dx * dy * w; sw += w; }
        sxx /= sw; syy /= sw; sxy /= sw;
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), mid = (sxx + syy) / 2, dev = Math.hypot((sxx - syy) / 2, sxy);
        const q = n.cell * n.cell / 12;
        let L = 4, Wd = 3;
        let ux = Math.cos(th), uy = Math.sin(th);
        // tips point away from the finger's skin; failing that away from the palm, otherwise up
        const skin = this.skinDir(n.cx, n.cy, n.r);
        if (skin) {
          if (skin[0] * ux + skin[1] * uy < 0) { ux = -ux; uy = -uy; }
          // a nail seen face-on is nearly round, so its own long axis says little: trust the finger
          if (Math.sqrt((mid + dev) / Math.max(1e-6, mid - dev)) < 1.3) { ux = skin[0]; uy = skin[1]; }
        } else if (hn ? (n.cx - hx / hn) * ux + (n.cy - hy / hn) * uy < 0 : uy > 0) { ux = -ux; uy = -uy; }
        // length and width along the chosen direction
        const vl = ux * ux * sxx + 2 * ux * uy * sxy + uy * uy * syy, vw = uy * uy * sxx - 2 * ux * uy * sxy + ux * ux * syy;
        L = Math.max(4, FP * Math.sqrt(Math.max(1, vl - q))); Wd = Math.max(3, FQ * Math.sqrt(Math.max(1, vw - q)));
        const nail: Nail = { cp: 0, cq: 0, hl: 1, hw: 1, rot: 0, tp: 0 };
        const f: Finger = { frame: { ox: n.cx, oy: n.cy, ax: ux * L, ay: uy * L, bx: -uy * Wd, by: ux * Wd }, width: Wd, target: nail, cur: { ...nail }, obs: 1, miss: 0, strike: 0, fade: 1 };
        if (!this.still) {
          // the same nail as before? (compare with where it was when the finder took its look)
          const was = old.find((o) => o.frame && o.rx !== undefined && Math.hypot(o.rx - n.cx, o.ry! - n.cy) < n.r);
          f.fade = was && !was.stale ? was.fade : 0;
          f.slot = was?.slot; // it keeps its place in the list (and so its glitter pattern)
          f.half = Math.max(6, n.r * 0.9);
          f.rx = n.cx; f.ry = n.cy;
          if (was && !was.stale && was.frame) {
            // the look is a moment old: add how far the nail has travelled since, and ease into the new measurement
            const o = was.frame, g = f.frame!, k = 0.65;
            const tx = n.cx + (o.ox - was.rx!), ty = n.cy + (o.oy - was.ry!);
            g.ox = o.ox + (tx - o.ox) * k; g.oy = o.oy + (ty - o.oy) * k;
            g.ax = o.ax + (g.ax - o.ax) * k; g.ay = o.ay + (g.ay - o.ay) * k; g.bx = o.bx + (g.bx - o.bx) * k; g.by = o.by + (g.by - o.by) * k;
            moved.push([o.ox - was.rx!, o.oy - was.ry!]);
          } else fresh.push(f);
        }
        this.free.push(f);
      });
      // nails seen for the first time travelled about as far as their neighbours did meanwhile
      if (moved.length) { const mx = moved.reduce((a, m) => a + m[0], 0) / moved.length, my = moved.reduce((a, m) => a + m[1], 0) / moved.length; for (const f of fresh) { f.frame!.ox += mx; f.frame!.oy += my; } }
      const taken = new Set(this.free.map((f) => f.slot).filter((x) => x !== undefined));
      for (const f of this.free) if (f.slot === undefined) { let i = 0; while (taken.has(i)) i++; f.slot = i; taken.add(i); }
      if (this.free.length) this.lastNails = this.clock;
    }
    if (usedS.size) this.lastNails = this.clock;
  }

  /** Photo only: unit direction from the finger's skin towards a nail at (cx, cy) of radius r, or null. */
  private skinDir(cx: number, cy: number, r: number): [number, number] | null {
    const N = 32, span = r * 7, ctx = this.dirCtx;
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(this.img!, cx - span / 2, cy - span / 2, span, span, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    let sx = 0, sy = 0, sw = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      if (d[i + 3] < 200) continue; // outside the picture
      const dx = ((x + 0.5) / N - 0.5) * span, dy = ((y + 0.5) / N - 0.5) * span, dist = Math.hypot(dx, dy);
      if (dist < r * 1.25 || dist > span / 2) continue;
      const R = d[i] / 255, G = d[i + 1] / 255, B = d[i + 2] / 255;
      const cb = -0.169 * R - 0.331 * G + 0.5 * B + 0.5, cr = 0.5 * R - 0.419 * G - 0.081 * B + 0.5;
      if (cr > 0.53 && cr < 0.72 && cb > 0.3 && cb < 0.51) { sx += dx; sy += dy; sw++; }
    }
    const m = Math.hypot(sx, sy);
    if (sw < 12 || m / sw < r * 0.35) return null;
    return [-sx / m, -sy / m];
  }

  /** Fold a fresh measurement into what we know about this finger's nail. */
  private learn(f: Finger, fit: Nail) {
    const t = f.target;
    if (!t) { f.target = fit; f.cur = { ...fit }; f.obs = 1; f.strike = 0; return; }
    const dev = Math.max(Math.abs(fit.hl / t.hl - 1), Math.abs(fit.hw / t.hw - 1), Math.abs(fit.cp - t.cp) / (t.hl * 2), Math.abs(fit.cq - t.cq) / (t.hw * 2));
    // one odd reading against a well-known nail is ignored; a second in a row is believed
    if (dev > 0.45 && f.obs >= 3 && f.strike < 1 && !this.still) { f.strike++; return; }
    const k = this.still ? 0.5 : f.obs < 2 ? 0.55 : Math.min(0.7, 0.28 + dev * 1.2);
    t.cp += (fit.cp - t.cp) * k; t.cq += (fit.cq - t.cq) * k; t.hl += (fit.hl - t.hl) * k; t.hw += (fit.hw - t.hw) * k; t.rot += (fit.rot - t.rot) * k; t.tp += (fit.tp - t.tp) * k;
    f.obs++; f.strike = 0;
    if (this.still) f.cur = { ...t };
  }

  /** centre x, y, unit axis x, y, half length, half width (source px) */
  private geom(f: Finger): [number, number, number, number, number, number] | null {
    const fr = f.frame, n = f.cur;
    if (!fr || !n) return null;
    const al = Math.hypot(fr.ax, fr.ay), ac = Math.hypot(fr.bx, fr.by);
    if (al < 1e-3) return null;
    const ux = fr.ax / al, uy = fr.ay / al, c = Math.cos(n.rot), sn = Math.sin(n.rot);
    return [fr.ox + fr.ax * n.cp + fr.bx * n.cq, fr.oy + fr.ay * n.cp + fr.by * n.cq, ux * c - uy * sn, ux * sn + uy * c, n.hl * al, n.hw * ac];
  }

  private render(W: number, H: number, now: number) {
    const gl = this.gl, cv = this.canvas;
    const dt = this.lastDraw ? Math.min(0.1, (now - this.lastDraw) / 1000) : 0.016;
    this.lastDraw = now;
    // Live view is drawn at the screen's own resolution (the shader crops the camera to fit),
    // so nail edges stay sharp even when the camera picture is enlarged. Photos keep their own size.
    let cw = W, ch = H;
    if (!this.still && cv.clientWidth > 0 && cv.clientHeight > 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const s = Math.min(dpr, 1800 / Math.max(cv.clientWidth, cv.clientHeight));
      cw = Math.round(cv.clientWidth * s); ch = Math.round(cv.clientHeight * s);
    }
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const va = W / H, ca = cw / ch;
    const sx = va > ca ? ca / va : 1, sy = va > ca ? 1 : va / ca;

    const back = Math.abs(this.backVotes) >= 3 ? Math.sign(this.backVotes) : 0;
    let count = 0;
    this.nb.fill(0);
    const put = (f: Finger, slot: number, show: boolean) => {
      const want = show && f.cur && f.frame ? 1 : 0;
      f.fade = this.still ? want : f.fade + (want - f.fade) * ease(dt, want ? 0.07 : 0.13);
      if (f.cur && f.target && !this.still) {
        const k = ease(dt, 0.11), c = f.cur, t = f.target;
        c.cp += (t.cp - c.cp) * k; c.cq += (t.cq - c.cq) * k; c.hl += (t.hl - c.hl) * k; c.hw += (t.hw - c.hw) * k; c.rot += (t.rot - c.rot) * k; c.tp += (t.tp - c.tp) * k;
      }
      const g = f.fade > 0.01 ? this.geom(f) : null;
      if (!g) return;
      this.na.set([g[0], g[1], g[2], g[3]], slot * 4);
      this.nb.set([Math.max(1, g[4]), Math.max(1, g[5]), f.fade, (slot * 0.618) % 1], slot * 4);
      // added length in px: this finger's nail is about NAIL_CM wide; a nail seen end-on grows less
      const fing = slot < 10 ? slot % 5 : 1, lk2 = this.look;
      const ext = lk2.cm > 0 ? lk2.cm * (2 * g[5] / NAIL_CM[fing]) * Math.max(0.5, Math.min(1.15, g[4] / g[5] / 1.1)) : 0;
      this.nt.set([f.cur ? f.cur.tp : 0, ext, !lk2.accent || (slot < 10 ? fing === 3 : slot === 10) ? 1 : 0, 0], slot * 4);
      count = Math.max(count, slot + 1);
    };
    if (this.hands.length && !this.still) this.free = [];
    for (const h of this.hands) {
      // palm towards the camera: nails can't be seen, unless the finder just saw this one (curled fingers)
      const palm = back !== 0 && h.facing !== 0 && h.facing !== back;
      const allMiss = h.fingers.every((f) => f.miss > 0);
      h.fingers.forEach((f, i) => put(f, h.id * 5 + i, this.still || (palm ? f.miss === 0 && f.obs > 0 && !allMiss : f.miss < (allMiss ? 2 : 4))));
    }
    this.free.forEach((f) => put(f, 10 + (f.slot ?? 0) % 5, !f.stale));

    // rough hand shape, so the retouch stays on the hand
    const hs = HM / Math.max(W, H), hw = Math.max(2, Math.round(W * hs)), hh = Math.max(2, Math.round(H * hs));
    const hc = this.handCtx;
    if (this.handCv.width !== hw || this.handCv.height !== hh) { this.handCv.width = hw; this.handCv.height = hh; }
    hc.setTransform(1, 0, 0, 1, 0, 0); hc.fillStyle = "#000"; hc.fillRect(0, 0, hw, hh);
    hc.setTransform(hs, 0, 0, hs, 0, 0); hc.fillStyle = hc.strokeStyle = "#fff"; hc.lineCap = hc.lineJoin = "round";
    let handPx = 0;
    for (const h of this.hands) {
      const p = h.pts, palm = Math.hypot(p[5].x - p[17].x, p[5].y - p[17].y, p[5].z - p[17].z), len = Math.hypot(p[9].x - p[0].x, p[9].y - p[0].y);
      handPx = Math.max(handPx, len, palm);
      const t = Math.max(palm, len * 0.6) * 0.34;
      hc.lineWidth = t;
      hc.beginPath(); [0, 1, 2, 5, 9, 13, 17].forEach((i, n) => (n ? hc.lineTo(p[i].x, p[i].y) : hc.moveTo(p[i].x, p[i].y))); hc.closePath(); hc.fill(); hc.stroke();
      hc.beginPath();
      for (const c of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) c.forEach((i, n) => (n ? hc.lineTo(p[i].x, p[i].y) : hc.moveTo(p[i].x, p[i].y)));
      // and some wrist
      hc.moveTo(p[0].x, p[0].y); hc.lineTo(p[0].x + (p[0].x - p[9].x) * 0.9, p[0].y + (p[0].y - p[9].y) * 0.9);
      hc.stroke();
    }

    gl.viewport(0, 0, cw, ch);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texVideo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img!);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texHand);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.handCv);
    gl.generateMipmap(gl.TEXTURE_2D);
    const d = this.design, u = this.uni;
    const A = hex(d?.base || "#b3121f"), B = hex(d?.accent || "#ffffff");
    gl.uniform3f(u.uA, A[0], A[1], A[2]); gl.uniform3f(u.uB, B[0], B[1], B[2]);
    gl.uniform1i(u.uFinish, FINISH[d?.finish || "gloss"]);
    gl.uniform1f(u.uOpacity, d?.sheer ?? 1);
    gl.uniform1f(u.uBeauty, this.beauty); gl.uniform1f(u.uCompare, this.compare ? 1 : 0);
    gl.uniform1f(u.uHandOn, this.hands.length ? 1 : 0); gl.uniform1f(u.uHandPx, handPx || Math.min(W, H) * 0.45);
    gl.uniform1f(u.uMirror, this.mirror ? 1 : 0);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uScale, sx, sy); gl.uniform1f(u.uPx, (W * sx) / cw);
    gl.uniform1f(u.uTime, ((now - this.t0) / 1000) % 3600); gl.uniform1f(u.uAnim, this.animated && !this.still ? 1 : 0);
    gl.uniform1i(u.uCount, count);
    gl.uniform4fv(u.uNA, this.na); gl.uniform4fv(u.uNB, this.nb); gl.uniform4fv(u.uNT, this.nt);
    // a length without a chosen shape gets a soft round tip
    const lk2 = this.look, shaped = lk2.tip > 0 || lk2.cm > 0;
    gl.uniform3f(u.uShape, shaped ? 1 : 0, lk2.tip > 0 ? lk2.tip : 0.9, lk2.tip > 0 ? lk2.round : 0.85);
    gl.uniform1i(u.uArt, ART[lk2.art] || 0); gl.uniform1i(u.uCharm, CHARM[lk2.charm] || 0);
    const C = hex(lk2.artColour || "#fbfaf7"); gl.uniform3f(u.uC, C[0], C[1], C[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private guide(W: number, H: number, now: number) {
    if (now - this.lumAt > 700) {
      this.lumAt = now;
      this.lumCtx.drawImage(this.img!, 0, 0, 16, 16);
      const d = this.lumCtx.getImageData(0, 0, 16, 16).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      this.lum = s / 256;
    }
    if (!this.hands.length && !this.free.length) { if (this.still ? this.segRuns >= 2 : now - this.lastHand > 600) this.setHint("nohand", now); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const h of this.hands) for (const p of h.raw) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const rel = Math.max(x1 - x0, y1 - y0) / Math.min(W, H);
    const painted = this.free.length > 0 || this.hands.some((h) => h.fingers.some((f) => f.cur && f.fade > 0.5));
    if (this.lum < 42) this.setHint("dark", now);
    else if (!this.still && rel < 0.42) this.setHint("closer", now);
    else if (!this.still && rel > 1.25) this.setHint("farther", now);
    else if (!painted && this.segRuns > 0 && (this.still ? this.segRuns >= 2 : now - Math.max(this.lastNails, this.handSince) > 1800)) this.setHint("nonails", now);
    else if (painted) this.setHint("ok", now);
  }
}

/** Measure a found nail in its finger's frame: weighted centre and spread give centre, length and width. */
function fitNail(n: Found, at: Frame, maxRot: number): Nail | null {
  const a2 = at.ax * at.ax + at.ay * at.ay, b2 = at.bx * at.bx + at.by * at.by;
  if (a2 < 1 || b2 < 1) return null;
  let mx = 0, my = 0, sw = 0;
  for (let i = 0; i < n.w.length; i++) { mx += n.px[i] * n.w[i]; my += n.py[i] * n.w[i]; sw += n.w[i]; }
  mx /= sw; my /= sw;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n.w.length; i++) { const dx = n.px[i] - mx, dy = n.py[i] - my, w = n.w[i]; sxx += dx * dx * w; syy += dy * dy * w; sxy += dx * dy * w; }
  // take off the spread that comes from the mask's own coarse cells
  const cell2 = n.cell * n.cell / 12;
  sxx = sxx / sw - cell2; syy = syy / sw - cell2; sxy /= sw;
  // The nail's own long axis. A nail seen at an angle (a thumb above all) does not lie along the
  // line between the two landmarks, so when the outline is clearly longer one way, follow it.
  const al = Math.sqrt(a2), ux = at.ax / al, uy = at.ay / al;
  const mid = (sxx + syy) / 2, dev = Math.hypot((sxx - syy) / 2, sxy);
  const elong = Math.sqrt((mid + dev) / Math.max(1e-6, mid - dev));
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let px = Math.cos(th), py = Math.sin(th);
  if (px * ux + py * uy < 0) { px = -px; py = -py; }
  const trust = Math.min(1, Math.max(0, (elong - 1.2) / 0.3));
  const rot = Math.max(-maxRot, Math.min(maxRot, Math.atan2(ux * py - uy * px, ux * px + uy * py))) * trust * trust * (3 - 2 * trust);
  const dx = ux * Math.cos(rot) - uy * Math.sin(rot), dy = ux * Math.sin(rot) + uy * Math.cos(rot);
  const vl = dx * dx * sxx + 2 * dx * dy * sxy + dy * dy * syy, vw = dy * dy * sxx - 2 * dx * dy * sxy + dx * dx * syy;
  // taper: is the half towards the tip wider or narrower than the half towards the cuticle?
  let st = 0, wt = 0, sb = 0, wb = 0;
  for (let i = 0; i < n.w.length; i++) {
    const ex = n.px[i] - mx, ey = n.py[i] - my, l = ex * dx + ey * dy, c = -ex * dy + ey * dx, w = n.w[i];
    if (l > 0) { st += c * c * w; wt += w; } else { sb += c * c * w; wb += w; }
  }
  const qt = Math.sqrt(Math.max(1e-6, st / Math.max(1e-6, wt))), qb = Math.sqrt(Math.max(1e-6, sb / Math.max(1e-6, wb)));
  const tp = Math.max(-0.2, Math.min(0.2, 1.3 * (qt - qb) / (qt + qb)));
  const GROW = 1.04; // paint a hair past the measured edge, so no natural nail peeks out
  const hl = GROW * FP * Math.sqrt(Math.max(1e-6, vl)) / al, hw = GROW * FQ * Math.sqrt(Math.max(1e-6, vw)) / Math.sqrt(b2);
  const ox = mx - at.ox, oy = my - at.oy;
  const cp = (ox * at.ax + oy * at.ay) / a2, cq = (ox * at.bx + oy * at.by) / b2;
  // not nail-like for this finger: ignore
  if (!(hw > 0.08 && hw < 0.66 && hl > 0.07 && hl < 1.4 && Math.abs(cq) < 0.6 && cp > -1.3 && cp < 0.6)) return null;
  return { cp, cq, hl, hw: Math.min(hw, 0.52), rot, tp };
}
