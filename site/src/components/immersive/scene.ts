// The living backdrop: flowing blush marble, a drop of lacquer and a few pearls.
// Loaded on demand by Backdrop.tsx so three.js never blocks the first paint.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type SceneOpts = { canvas: HTMLCanvasElement; lite: boolean; force: boolean; onFail: () => void };
export type SceneHandle = { setObjects: (on: boolean) => void; setActive: (on: boolean) => void; dispose: () => void };

const NOISE2 = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < OCT; i++){ s += a * vnoise(p); p = m * p + 7.3; a *= .5; }
  return s;
}`;

const MARBLE_FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes; uniform float uTime, uScroll, uDark, uVel; uniform vec2 uPointer;
uniform vec3 uBase, uSoft, uVein, uVein2;
${NOISE2}
// One family of veins: thin dark lines that follow a warped field and break up along their length.
float veins(vec2 p, float f, float freq, float sharp){
  float v = abs(sin((p.x * .55 + p.y * 1.25 + f * 3.4) * freq));
  return pow(1. - v, sharp);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes.y;
  vec2 pt = uPointer * vec2(uRes.x / uRes.y, 1.);
  vec2 d = uv - pt; float near = exp(-dot(d, d) * 9.);
  vec2 p = uv * 1.35; p.y -= uScroll; p += d * near * .06;
  float t = uTime * .018;
  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t));
#ifdef RICH
  vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.7, 9.2) + t * .6), fbm(p + 2.6 * q + vec2(8.3, 2.8)));
  float f = fbm(p + 2.2 * r);
#else
  vec2 r = q.yx; float f = fbm(p + 2.4 * q);
#endif
  // Cloudy stone body
  vec3 col = mix(uBase, uSoft, smoothstep(.28, .82, f) * .85);
  col = mix(col, uBase * 1.03, smoothstep(.55, .95, r.x) * .5);
  // Veins: a few bold ones, a web of fine ones, each fading in and out
  float mask1 = smoothstep(.42, .7, fbm(p * .7 + 11.));
  float mask2 = smoothstep(.35, .75, r.y);
  float v1 = veins(p, f, 2.3, 26.) * mask1;
  float v2 = veins(p.yx * vec2(1., -1.) + 3.1, q.x, 5.1, 40.) * mask2 * .55;
  float halo = veins(p, f, 2.3, 5.) * mask1 * .22;
  col = mix(col, uVein2, clamp(halo, 0., 1.) * .5);
  col = mix(col, uVein, clamp(v1 * .62 + v2 * .4, 0., 1.));
  // Soft light following the pointer and a gentle vignette
  col += (1. - uDark * 2.) * near * .035;
  vec2 c = gl_FragCoord.xy / uRes - .5;
  col *= 1. - dot(c, c) * .14;
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) * .012;
  gl_FragColor = vec4(col, 1.);
}`;

const SNOISE3 = /* glsl */ `
vec4 permute(vec4 x){ return mod(((x * 34.) + 1.) * x, 289.); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - .85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1. / 6., 1. / 3.); const vec4 D = vec4(0., .5, 1., 2.);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1. - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.);
  vec4 p = permute(permute(permute(i.z + vec4(0., i1.z, i2.z, 1.)) + i.y + vec4(0., i1.y, i2.y, 1.)) + i.x + vec4(0., i1.x, i2.x, 1.));
  float n_ = 1. / 7.; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49. * floor(p * ns.z * ns.z); vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7. * x_);
  vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1. - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2. + 1.; vec4 s1 = floor(b1) * 2. + 1.; vec4 sh = -step(h, vec4(0.));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.); m = m * m;
  return 42. * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
uniform float uT, uAmp;
vec3 liquid(vec3 p){
  float n = snoise(p * .95 + vec3(0., uT * .22, uT * .13)) * .16 + snoise(p * 2.1 - vec3(uT * .18, 0., uT * .1)) * .045;
  return p * (1. + n * uAmp);
}`;

function cssColor(name: string, fallback: string) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [r, g, b] = (raw || fallback).split(/[\s,]+/).map(Number);
  return new THREE.Color().setRGB((r || 0) / 255, (g || 0) / 255, (b || 0) / 255, THREE.SRGBColorSpace);
}
// Raw sRGB triplet for the marble shader, which writes display colours directly.
const raw = (c: THREE.Color) => { const o = new THREE.Color(); o.copy(c).convertLinearToSRGB(); return new THREE.Vector3(o.r, o.g, o.b); };
const wrap = (v: number, lo: number, hi: number) => { const n = hi - lo; return ((((v - lo) % n) + n) % n) + lo; };
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);

export function createScene({ canvas, lite, force, onFail }: SceneOpts): SceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, alpha: false, powerPreference: "high-performance", stencil: false });
  } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  let dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);

  const scene = new THREE.Scene();
  const CAM_Z = 10, FOV = 35;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.z = CAM_Z;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.035);
  scene.environment = envRT.texture;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff1e8, 1.4); key.position.set(-3, 5, 6); scene.add(key);

  // Marble
  const mu = {
    uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uScroll: { value: 0 }, uVel: { value: 0 }, uDark: { value: 0 },
    uPointer: { value: new THREE.Vector2(0.7, 0.6) },
    uBase: { value: new THREE.Vector3() }, uSoft: { value: new THREE.Vector3() }, uVein: { value: new THREE.Vector3() }, uVein2: { value: new THREE.Vector3() },
  };
  const marble = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: mu, depthTest: false, depthWrite: false,
      defines: lite ? { OCT: 4 } : { OCT: 5, RICH: 1 },
      vertexShader: "void main(){ gl_Position = vec4(position.xy, 1., 1.); }",
      fragmentShader: MARBLE_FRAG,
    }),
  );
  marble.frustumCulled = false; marble.renderOrder = -10; scene.add(marble);

  // Lacquer drop
  const lu = { uT: { value: 0 }, uAmp: { value: 1 } };
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0x60171d, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 });
  dropMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = lu.uT; sh.uniforms.uAmp = lu.uAmp;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${SNOISE3}`)
      .replace("#include <beginnormal_vertex>", /* glsl */ `
        vec3 lp0 = liquid(position);
        vec3 lup = abs(normal.y) > .99 ? vec3(1., 0., 0.) : vec3(0., 1., 0.);
        vec3 ltg = normalize(cross(normal, lup)); vec3 lbt = normalize(cross(normal, ltg));
        vec3 lp1 = liquid(normalize(position + ltg * .02)); vec3 lp2 = liquid(normalize(position + lbt * .02));
        vec3 objectNormal = normalize(cross(lp1 - lp0, lp2 - lp0));`)
      .replace("#include <begin_vertex>", "vec3 transformed = lp0;");
  };
  const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(1, lite ? 18 : 40), dropMat);
  const group = new THREE.Group(); group.add(drop); scene.add(group);

  // Pearls
  const N = lite ? 6 : 10;
  const pearlMat = new THREE.MeshPhysicalMaterial({ roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1 });
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, lite ? 24 : 40, lite ? 16 : 28), pearlMat, N);
  pearls.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pearls.frustumCulled = false; group.add(pearls);
  // x, y in view fractions (-.5 to .5), depth, radius, drift phase, scroll factor
  const seeds = [
    [0.34, 0.33, -1.5, 0.11, 0.0, 0.5], [-0.06, -0.36, 1.2, 0.07, 1.7, 0.85], [0.47, -0.22, 0.4, 0.085, 3.1, 0.7],
    [-0.44, 0.3, -3.0, 0.12, 4.4, 0.4], [0.08, 0.42, -2.2, 0.06, 2.4, 0.45], [-0.3, -0.05, -4.0, 0.09, 5.5, 0.32],
    [0.22, -0.44, -0.6, 0.05, 0.9, 0.62], [-0.48, -0.4, 0.8, 0.06, 3.8, 0.8], [0.4, 0.05, -5.0, 0.14, 1.2, 0.28], [-0.16, 0.24, -6.0, 0.1, 4.9, 0.24],
  ].slice(0, N);
  const dummy = new THREE.Object3D();
  let palette: THREE.Color[] = [];

  function readTheme() {
    const bg = cssColor("--bg", "250 241 237"), soft = cssColor("--soft", "240 220 211"), accent = cssColor("--accent", "96 23 29");
    const rose = cssColor("--gold", "168 96 105"), surface = cssColor("--surface", "255 251 248"), ink = cssColor("--ink", "60 20 27");
    const dark = bg.getHSL({ h: 0, s: 0, l: 0 }).l < 0.4;
    mu.uDark.value = dark ? 1 : 0;
    mu.uBase.value.copy(raw(bg));
    mu.uSoft.value.copy(raw(dark ? soft : soft.clone().lerp(rose, 0.1)));
    mu.uVein.value.copy(raw(dark ? accent.clone().lerp(bg, 0.45) : accent.clone().lerp(rose, 0.55).lerp(bg, 0.28)));
    mu.uVein2.value.copy(raw(dark ? soft : rose.clone().lerp(bg, 0.45)));
    palette = [accent.clone(), rose.clone(), dark ? surface.clone() : accent.clone().lerp(ink, 0.5)];
    const shades = [soft.clone().lerp(surface, 0.4), rose.clone(), surface.clone(), accent.clone(), soft.clone().lerp(rose, 0.35)];
    for (let i = 0; i < N; i++) pearls.setColorAt(i, shades[i % shades.length]);
    if (pearls.instanceColor) pearls.instanceColor.needsUpdate = true;
  }
  readTheme();
  const themeWatch = new MutationObserver(readTheme);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });

  // Sizing: follow the width, but ignore the small height changes of mobile browser bars.
  let W = 0, H = 0, viewH = 1, viewW = 1;
  function resize(hard = false) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!hard && w === W && Math.abs(h - H) < 140) return;
    W = w; H = h;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    viewH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2)); viewW = viewH * camera.aspect;
    renderer.getDrawingBufferSize(mu.uRes.value);
  }
  resize(true);
  const onResize = () => resize();
  window.addEventListener("resize", onResize);

  // Input
  const pointer = new THREE.Vector2(0.7, 0.6), pointerT = new THREE.Vector2(0.7, 0.6);
  const onMove = (e: PointerEvent) => { if (e.pointerType === "touch") return; pointerT.set(e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight); };
  window.addEventListener("pointermove", onMove, { passive: true });
  let scrollT = window.scrollY, scroll = scrollT, vel = 0, lastMove = performance.now();
  const onScroll = () => { scrollT = window.scrollY; lastMove = performance.now(); };
  window.addEventListener("scroll", onScroll, { passive: true });

  let objects = 1, objectsT = 1, active = true, raf = 0, last = performance.now(), time = 0, born = -1, frame = 0;
  let slow = 0, measured = 0, acc = 0, lost = false;
  const tmp = new THREE.Color();

  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    if (!active || lost || document.hidden) { last = now; return; }
    frame++;
    const idle = now - lastMove > 900;
    if (lite && idle && frame % 2) return; // halve the frame rate on phones while nothing moves
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (born < 0) born = now;
    time += dt;
    const k = 1 - Math.exp(-dt * 7);
    const prev = scroll; scroll += (scrollT - scroll) * (lite ? 1 : k * 1.6 > 1 ? 1 : k * 1.6);
    vel += (Math.min(3, Math.abs(scroll - prev) / Math.max(dt, 0.001) / window.innerHeight) - vel) * k;
    pointer.lerp(pointerT, k * 0.6);
    objects += (objectsT - objects) * k * 0.6;

    const s = scroll / window.innerHeight; // screens scrolled
    mu.uTime.value = time; mu.uScroll.value = s * 0.38 * 1.35; mu.uPointer.value.copy(pointer); mu.uVel.value = vel;

    // Camera leans a little towards the pointer
    camera.position.x += ((pointer.x - 0.5) * 0.5 - camera.position.x) * k;
    camera.position.y += ((pointer.y - 0.5) * 0.35 - camera.position.y) * k;
    camera.lookAt(0, 0, 0);

    const wide = camera.aspect > 1;
    const intro = ease((now - born - 250) / 1900);
    group.visible = objects > 0.01;
    if (group.visible) {
      // The drop glides up more slowly than the page and comes back on alternate sides.
      const r0 = wide ? viewH * 0.2 : viewW * 0.2;
      const span = viewH / 2 + r0 * 1.6;
      const y0 = (wide ? -0.1 : -0.13) * viewH;
      const travel = y0 + s * viewH * 0.55;
      const lap = Math.floor((travel + span) / (2 * span));
      const y = wrap(travel, -span, span);
      const heroX = wide ? viewW * 0.085 : viewW * 0.42;
      const side = lap % 2 ? -1 : 1;
      const x = lap === 0 ? heroX : side * (viewW / 2 - r0 * 0.12);
      const sc = r0 * (lap === 0 ? 1 : 0.78) * (0.2 + 0.8 * intro) * objects;
      drop.position.set(x, y + Math.sin(time * 0.5) * 0.06, 0);
      drop.scale.setScalar(Math.max(sc, 0.0001));
      drop.rotation.set(time * 0.07, time * 0.11 + s * 0.8, 0);
      lu.uT.value = time + s * 1.5; lu.uAmp.value = 1 + Math.min(1.6, vel * 1.4) + (1 - intro) * 1.5;
      const pa = palette[((lap % palette.length) + palette.length) % palette.length];
      dropMat.color.lerp(tmp.copy(pa), k * 0.5);

      for (let i = 0; i < N; i++) {
        const [fx, fy, z, fr, ph, sf] = seeds[i];
        const vh = (2 * (CAM_Z - z) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))), vw = vh * camera.aspect;
        const rr = fr * (wide ? viewH : viewW * 1.25);
        const sp = vh / 2 + rr * 2;
        const py = wrap(fy * vh + s * vh * sf + Math.sin(time * 0.35 + ph) * 0.12, -sp, sp);
        const px = fx * vw * (wide ? 1 : 1.05) + Math.cos(time * 0.27 + ph * 1.3) * 0.1;
        const pop = ease((now - born - 500 - i * 110) / 1500);
        dummy.position.set(px, py, z); dummy.scale.setScalar(Math.max(rr * pop * objects, 0.0001)); dummy.updateMatrix();
        pearls.setMatrixAt(i, dummy.matrix);
      }
      pearls.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);

    // If the device can't keep up, first drop the resolution, then hand back to the static look.
    if (!force && measured < 90 && now - born > 1200) {
      acc += dt; measured++;
      if (measured === 90) {
        const avg = acc / 90;
        if (avg > 0.034 && slow === 0 && dpr > 1) { slow = 1; dpr = 1; measured = 0; acc = 0; resize(true); }
        else if (avg > 0.05) { dispose(); onFail(); }
      }
    }
  }
  raf = requestAnimationFrame(tick);

  const onLost = (e: Event) => { e.preventDefault(); lost = true; onFail(); };
  canvas.addEventListener("webglcontextlost", onLost);

  function dispose() {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize); window.removeEventListener("pointermove", onMove); window.removeEventListener("scroll", onScroll);
    canvas.removeEventListener("webglcontextlost", onLost);
    themeWatch.disconnect();
    marble.geometry.dispose(); (marble.material as THREE.Material).dispose(); drop.geometry.dispose(); dropMat.dispose(); pearls.geometry.dispose(); pearlMat.dispose(); envRT.dispose();
    renderer.dispose();
  }
  return {
    setObjects: (on) => { objectsT = on ? 1 : 0; },
    setActive: (on) => { active = on; last = performance.now(); },
    dispose,
  };
}
