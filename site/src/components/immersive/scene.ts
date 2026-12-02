// The living backdrop: flowing blush marble, lacquered nail tips and a few pearls.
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
uniform vec3 uBlob[NB]; uniform float uUnit;
${NOISE2}
// One family of veins: thin dark lines that follow a warped field and break up along their length.
float veins(vec2 p, float f, float freq, float sharp){
  float v = abs(sin((p.x * .55 + p.y * 1.25 + f * 3.4) * freq));
  return pow(1. - v, sharp);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uUnit;
  vec2 pt = uPointer * uRes / uUnit;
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
  #ifdef RICH
  float v1 = veins(p, f, 2.3, 26.) * mask1;
#else
  float v1 = veins(p, f, 2.3, 18.) * mask1 * 1.3;
#endif
  float v2 = veins(p.yx * vec2(1., -1.) + 3.1, q.x, 5.1, 40.) * mask2 * .55;
  float halo = veins(p, f, 2.3, 5.) * mask1 * .22;
  col = mix(col, uVein2, clamp(halo, 0., 1.) * .5);
  col = mix(col, uVein, clamp(v1 * .62 + v2 * .4, 0., 1.));
  // Soft shadows the nail tips and pearls cast on the stone
  float sh = 0.;
  for (int i = 0; i < NB; i++){
    float r = uBlob[i].z; vec2 dd = gl_FragCoord.xy - uBlob[i].xy - vec2(.3, -.42) * r;
    sh += (1. - smoothstep(.35 * r, 1.75 * r, length(dd))) * step(.5, r);
  }
  col *= mix(vec3(1.), vec3(.8, .68, .68) + uDark * .1, min(sh * .62, .7));
  // Soft light following the pointer and a gentle vignette
  col += (1. - uDark * 2.) * near * .035;
  vec2 c = gl_FragCoord.xy / uRes - .5;
  col *= 1. - dot(c, c) * .14;
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) * .012;
  gl_FragColor = vec4(col, 1.);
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

// An almond nail tip: a sphere reshaped into a thin, arched shell (cuticle at the bottom, point at the top).
function nailGeometry(seg: number, french: boolean) {
  const g = new THREE.SphereGeometry(1, seg, seg);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const W = 0.4, T = 0.075, col = french ? new Float32Array(pos.count * 3) : null;
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i), sy = pos.getY(i), sz = pos.getZ(i);
    const t = Math.acos(THREE.MathUtils.clamp(-sy, -1, 1)) / Math.PI; // 0 cuticle, 1 tip
    const phi = Math.atan2(sz, sx);
    const prof = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.6))), 0.85);
    const cs = Math.cos(phi), sn = Math.sin(phi);
    const x = W * prof * Math.sign(cs) * Math.pow(Math.abs(cs), 0.8);
    let z = T * Math.pow(prof, 0.4) * Math.sign(sn) * Math.pow(Math.abs(sn), 0.55);
    z -= 0.75 * x * x / W;            // C-curve across the nail
    z -= 0.55 * (t - 0.35) * (t - 0.35); // gentle arch along its length
    pos.setXYZ(i, x, (t - 0.5) * 2, z + 0.12);
    if (col) col[i * 3] = t - 0.2 * (x / W) * (x / W); // smile-line coordinate, painted later
  }
  g.deleteAttribute("uv");
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function paintFrench(g: THREE.BufferGeometry, base: THREE.Color, tip: THREE.Color) {
  const c = g.attributes.color as THREE.BufferAttribute & { smile?: Float32Array };
  if (!c.smile) { c.smile = new Float32Array(c.count); for (let i = 0; i < c.count; i++) c.smile[i] = c.getX(i); }
  const o = new THREE.Color();
  for (let i = 0; i < c.count; i++) { o.copy(base).lerp(tip, THREE.MathUtils.smoothstep(c.smile[i], 0.6, 0.64)); c.setXYZ(i, o.r, o.g, o.b); }
  c.needsUpdate = true;
}

export function createScene({ canvas, lite, force, onFail }: SceneOpts): SceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", stencil: false });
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
    uPointer: { value: new THREE.Vector2(0.7, 0.6) }, uUnit: { value: 1 },
    uBlob: { value: Array.from({ length: 13 }, () => new THREE.Vector3()) },
    uBase: { value: new THREE.Vector3() }, uSoft: { value: new THREE.Vector3() }, uVein: { value: new THREE.Vector3() }, uVein2: { value: new THREE.Vector3() },
  };
  const marble = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: mu, depthTest: false, depthWrite: false,
      defines: lite ? { OCT: 4, NB: 13 } : { OCT: 5, RICH: 1, NB: 13 },
      vertexShader: "void main(){ gl_Position = vec4(position.xy, 1., 1.); }",
      fragmentShader: MARBLE_FRAG,
    }),
  );
  marble.frustumCulled = false; marble.renderOrder = -10; scene.add(marble);

  // Lacquered nail tips: almond shells, built by reshaping a sphere.
  const TIPS = 5;
  const tipGeo = nailGeometry(lite ? 28 : 44, false), frenchGeo = nailGeometry(lite ? 28 : 44, true);
  const tipMats = Array.from({ length: TIPS }, (_, i) => new THREE.MeshPhysicalMaterial({ roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2, vertexColors: i === 2 }));
  const tips = tipMats.map((m) => new THREE.Mesh(i2geo(m), m));
  function i2geo(m: THREE.MeshPhysicalMaterial) { return m.vertexColors ? frenchGeo : tipGeo; }
  const group = new THREE.Group(); tips.forEach((t) => group.add(t)); scene.add(group);
  // x, y in view fractions for wide and tall screens, depth, length, phase, scroll factor
  const tipSeeds = [
    [0.0, 0.3, 0.42, 0.37, 0.6, 0.15, 0.3, 0.62], [0.03, 0.06, 0.44, 0.0, -0.6, 0.125, 1.9, 0.5], [-0.015, -0.17, 0.4, -0.17, 1.2, 0.16, 3.3, 0.74],
    [0.035, -0.38, 0.45, -0.33, -1.4, 0.13, 4.6, 0.44], [0.455, 0.41, -0.45, -0.4, -2.4, 0.16, 5.7, 0.36],
  ];

  // After the hero the tips keep to the page margins so they never sit behind the text.
  const LANES_WIDE = [-0.47, 0.46, -0.435, 0.485, 0.44], LANES_TALL = [-0.5, 0.5, -0.52, 0.49, 0.53];

  // Pearls
  const N = lite ? 4 : 6;
  const pearlMat = new THREE.MeshPhysicalMaterial({ roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1 });
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, lite ? 24 : 40, lite ? 16 : 28), pearlMat, N);
  pearls.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pearls.frustumCulled = false; group.add(pearls);
  // x, y in view fractions (-.5 to .5), depth, radius, drift phase, scroll factor
  const seeds = [
    [0.37, 0.36, -1.5, 0.036, 0.0, 0.5], [0.02, -0.4, 1.0, 0.02, 1.7, 0.85], [0.465, -0.3, 0.4, 0.027, 3.1, 0.7],
    [-0.455, 0.2, -3.0, 0.042, 4.4, 0.4], [0.1, 0.44, -2.2, 0.017, 2.4, 0.45], [-0.47, -0.36, -1.0, 0.024, 5.5, 0.6],
    [0.3, -0.46, -4.5, 0.03, 0.9, 0.3], [-0.05, 0.3, -6.0, 0.034, 3.8, 0.24],
  ].slice(0, N);
  const dummy = new THREE.Object3D();

  function readTheme() {
    const bg = cssColor("--bg", "250 241 237"), soft = cssColor("--soft", "240 220 211"), accent = cssColor("--accent", "96 23 29");
    const rose = cssColor("--gold", "168 96 105"), surface = cssColor("--surface", "255 251 248"), ink = cssColor("--ink", "60 20 27");
    const dark = bg.getHSL({ h: 0, s: 0, l: 0 }).l < 0.4;
    mu.uDark.value = dark ? 1 : 0;
    mu.uBase.value.copy(raw(bg));
    mu.uSoft.value.copy(raw(dark ? soft : soft.clone().lerp(rose, 0.1)));
    mu.uVein.value.copy(raw(dark ? accent.clone().lerp(bg, 0.45) : accent.clone().lerp(rose, 0.55).lerp(bg, 0.28)));
    mu.uVein2.value.copy(raw(dark ? soft : rose.clone().lerp(bg, 0.45)));
    const nude = soft.clone().lerp(rose, 0.5);
    const tipShades = [accent, rose.clone().lerp(accent, 0.15), new THREE.Color(1, 1, 1), dark ? surface : accent.clone().lerp(ink, 0.45), soft.clone().lerp(rose, 0.3)];
    tipMats.forEach((m, i) => m.color.copy(tipShades[i]));
    paintFrench(frenchGeo, nude, surface.clone().lerp(new THREE.Color(1, 1, 1), 0.6));
    const shades = [soft.clone().lerp(surface, 0.35), rose.clone().lerp(soft, 0.25), accent.clone(), soft.clone().lerp(rose, 0.3), surface.clone().lerp(soft, 0.5)];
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
    mu.uUnit.value = Math.max(mu.uRes.value.y * 0.62, mu.uRes.value.x * 0.5);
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
  let slow = 0, measured = 0, acc = 0, lost = false, lastRaf = performance.now();
  const v3 = new THREE.Vector3();
  const dprNow = () => mu.uRes.value.y / Math.max(1, H);
  const blobs = mu.uBlob.value;
  // Where an object lands on screen, in buffer pixels, for its shadow on the marble.
  function blob(i: number, x: number, y: number, z: number, r: number) {
    v3.set(x, y, z).project(camera);
    const vh = 2 * (CAM_Z - z) * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    blobs[i].set((v3.x * 0.5 + 0.5) * mu.uRes.value.x, (v3.y * 0.5 + 0.5) * mu.uRes.value.y, (r / vh) * mu.uRes.value.y);
  }

  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    const rawDt = now - lastRaf; lastRaf = now;
    if (!active || lost || document.hidden || rawDt > 400) { last = now; return; }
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
    mu.uTime.value = time; mu.uScroll.value = (scroll * dprNow() / mu.uUnit.value) * 0.38 * 1.35; mu.uPointer.value.copy(pointer); mu.uVel.value = vel;

    // Camera leans a little towards the pointer
    camera.position.x += ((pointer.x - 0.5) * 0.5 - camera.position.x) * k;
    camera.position.y += ((pointer.y - 0.5) * 0.35 - camera.position.y) * k;
    camera.lookAt(0, 0, 0);

    const wide = camera.aspect > 1;
    group.visible = objects > 0.01;
    if (!group.visible) for (const b of blobs) b.z = 0;
    if (group.visible) {
      camera.updateMatrixWorld();
      const half = THREE.MathUtils.degToRad(FOV / 2);
      // Nail tips hang in a loose cascade beside the hero, then drift and tumble apart as the page scrolls.
      for (let i = 0; i < TIPS; i++) {
        const [wx, wy, tx, ty, z, fl, ph, sf] = tipSeeds[i];
        const vh = 2 * (CAM_Z - z) * Math.tan(half), vw = vh * camera.aspect;
        const len = fl * (wide ? vh : vw * 1.9);
        const sp = vh / 2 + len;
        const travel = (wide ? wy : ty) * vh + s * vh * sf;
        const lap = Math.floor((travel + sp) / (2 * sp));
        const lane = lap === 0 ? (wide ? wx : tx) : (wide ? LANES_WIDE : LANES_TALL)[(((i * 2 + lap) % 5) + 5) % 5];
        const px = lane * vw + Math.cos(time * 0.3 + ph) * 0.07;
        const py = wrap(travel, -sp, sp) + Math.sin(time * 0.42 + ph) * 0.09;
        const pop = ease((now - born - 300 - i * 140) / 1700);
        const t = tips[i];
        t.position.set(px, py, z);
        t.scale.setScalar(Math.max((len / 2) * pop * objects, 0.0001));
        const spin = s * (1.1 + i * 0.23) * (i % 2 ? -1 : 1);
        t.rotation.set(-0.3 + Math.sin(time * 0.31 + ph) * 0.2 + spin * 0.7 + (1 - pop) * 2, Math.sin(time * 0.24 + ph * 2) * 0.3 + (i % 2 ? 0.25 : -0.2) + spin + (pointer.x - 0.5) * 0.5, (i % 2 ? -1 : 1) * (0.25 + i * 0.11) + Math.sin(time * 0.2 + ph) * 0.12 + spin * 0.35);
        blob(i, px, py, z, len * 0.34 * pop * objects);
      }
      for (let i = 0; i < N; i++) {
        const [fx, fy, z, fr, ph, sf] = seeds[i];
        const vh = (2 * (CAM_Z - z) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))), vw = vh * camera.aspect;
        const rr = fr * (wide ? viewH : viewW * 1.25);
        const sp = vh / 2 + rr * 2;
        const py = wrap(fy * vh + s * vh * sf + Math.sin(time * 0.35 + ph) * 0.12, -sp, sp);
        const edge = wide ? (Math.abs(fx) < 0.3 && s > 0.6 ? Math.sign(fx || 1) * 0.46 : fx) : Math.sign(fx || 1) * (0.45 + Math.abs(fx) * 0.1);
        const px = edge * vw + Math.cos(time * 0.27 + ph * 1.3) * 0.08;
        const pop = ease((now - born - 500 - i * 110) / 1500);
        dummy.position.set(px, py, z); dummy.scale.setScalar(Math.max(rr * pop * objects, 0.0001)); dummy.updateMatrix();
        pearls.setMatrixAt(i, dummy.matrix);
        blob(i + TIPS, px, py, z, rr * pop * objects);
      }
      pearls.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);

    // If the device can't keep up, first drop the resolution, then hand back to the static look.
    if (!force && measured < 90 && now - born > 1200) {
      acc += rawDt; measured++;
      if (measured === 90) {
        const avg = acc / 90;
        if (avg > 30 && slow === 0 && dpr > 1) { slow = 1; dpr = 1; measured = 0; acc = 0; resize(true); }
        else if (avg > 48) { dispose(); onFail(); }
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
    marble.geometry.dispose(); (marble.material as THREE.Material).dispose(); tipGeo.dispose(); frenchGeo.dispose(); tipMats.forEach((m) => m.dispose()); pearls.geometry.dispose(); pearlMat.dispose(); envRT.dispose();
    renderer.dispose();
  }
  return {
    setObjects: (on) => { objectsT = on ? 1 : 0; },
    setActive: (on) => { active = on; last = performance.now(); },
    dispose,
  };
}
