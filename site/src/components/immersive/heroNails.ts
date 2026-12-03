// Two big lacquered nails floating at the top of the home page (where the sign photo used to be).
// One deep burgundy like the shop, one french. They drift, turn slowly and lean towards the pointer.
// Loaded on demand by HeroNails.tsx so three.js never blocks the first paint.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { cssColor, nailGeometry, paintFrench } from "./scene";

export type HeroNailsHandle = { dispose: () => void };

export function createHeroNails(canvas: HTMLCanvasElement, opts: { still: boolean; lite: boolean }): HeroNailsHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power", stencil: false });
  } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, opts.lite ? 1.75 : 2);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1.6, 0.1, 50);
  camera.position.set(0, 0, 7.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.035);
  scene.environment = envRT.texture;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff1e8, 1.5); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd9cf, 0.8); rim.position.set(4, -2, -3); scene.add(rim);

  const seg = opts.lite ? 48 : 72;
  const plainGeo = nailGeometry(seg, false, "natural"), frenchGeo = nailGeometry(seg, true, "natural");
  const lacquer = { roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25 };
  const wineMat = new THREE.MeshPhysicalMaterial({ ...lacquer });
  const frenchMat = new THREE.MeshPhysicalMaterial({ ...lacquer, vertexColors: true });
  const wine = new THREE.Mesh(plainGeo, wineMat), french = new THREE.Mesh(frenchGeo, frenchMat);
  // [x, y, z, scale, base tilt (z), base turn (y), phase]
  const seeds: [THREE.Mesh, number[]][] = [
    [wine, [-0.62, 0.04, 0.3, 1.5, 0.26, -0.22, 0]],
    [french, [0.66, -0.1, -0.15, 1.42, -0.22, 0.26, 2.1]],
  ];
  const group = new THREE.Group();
  seeds.forEach(([m]) => group.add(m));
  scene.add(group);

  function readTheme() {
    const accent = cssColor("--accent", "96 23 29"), rose = cssColor("--gold", "160 88 76");
    const soft = cssColor("--soft", "242 223 212"), surface = cssColor("--surface", "255 252 249");
    // A deep wine, whatever the theme: the shop itself is a dark burgundy.
    const deep = new THREE.Color().setRGB(0.36, 0.05, 0.11, THREE.SRGBColorSpace);
    wineMat.color.copy(deep.lerp(accent, 0.3));
    const white = new THREE.Color(1, 1, 1);
    paintFrench(frenchGeo, soft.clone().lerp(rose, 0.45), surface.clone().lerp(white, 0.7), 0.74);
    render();
  }

  let w = 0, h = 0;
  function resize() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch || (cw === w && ch === h)) return;
    w = cw; h = ch;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // Keep both nails in frame on narrow boxes.
    camera.position.z = 7.2 * Math.max(1, 1.6 / camera.aspect);
    render();
  }

  let px = 0, py = 0, tx = 0, ty = 0;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tx = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.5, 1.5);
    ty = THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1.5, 1.5);
  };

  let t = 0;
  function pose(dt: number) {
    t += dt;
    px += (tx - px) * Math.min(1, dt * 2.5); py += (ty - py) * Math.min(1, dt * 2.5);
    for (const [m, [x, y, z, s, tilt, turn, ph]] of seeds) {
      m.position.set(x + Math.sin(t * 0.35 + ph) * 0.04, y + Math.sin(t * 0.8 + ph) * 0.09, z);
      m.scale.setScalar(s);
      m.rotation.set(-0.18 + py * 0.22 + Math.sin(t * 0.5 + ph) * 0.06, turn + px * 0.45 + Math.sin(t * 0.42 + ph) * 0.3, tilt + Math.sin(t * 0.3 + ph) * 0.05);
    }
  }
  function render() { renderer.render(scene, camera); }

  let raf = 0, last = performance.now(), visible = true;
  function tick(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    pose(dt); render();
    if (visible && !document.hidden) raf = requestAnimationFrame(tick);
  }
  function start() { if (!raf && !opts.still) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  resize(); pose(0); readTheme();
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }, { rootMargin: "60px" });
  io.observe(canvas);
  const onVis = () => { if (!document.hidden) start(); };
  document.addEventListener("visibilitychange", onVis);
  const themeWatch = new MutationObserver(readTheme);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-theme", "class"] });
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  scheme.addEventListener?.("change", readTheme);
  if (!opts.still) window.addEventListener("pointermove", onMove, { passive: true });
  start();

  return {
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); themeWatch.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      scheme.removeEventListener?.("change", readTheme);
      window.removeEventListener("pointermove", onMove);
      plainGeo.dispose(); frenchGeo.dispose(); wineMat.dispose(); frenchMat.dispose(); envRT.dispose();
      renderer.dispose();
    },
  };
}
