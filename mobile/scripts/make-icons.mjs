// Draws every icon and launch picture of the app from art/e.svg, art/name.svg and the site's marble.
// Needs Playwright (npx playwright install chromium). Run: npm run assets
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const url = (f, type) => `data:${type};base64,${readFileSync(join(root, f)).toString("base64")}`;
const e = url("art/e.svg", "image/svg+xml"), name = url("art/name.svg", "image/svg+xml"), marble = url("../site/public/marble.svg", "image/svg+xml");
const stone = "background:radial-gradient(circle at 35% 25%,#fbf3ee,#f3ddd4 62%,#e9cbc0)";
const page = await (await chromium.launch()).newPage();

// named: the E with "Emily Nail Bar" under it, together as tall as `letter`.
// letter: share of the height the E takes; bg: marble behind it; shape: css for round icons
async function draw(file, w, h, { letter = 0.62, bg = true, shape = "", extra = "", named = false } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}html,body{width:100%;height:100%;overflow:hidden;background:transparent}
    .b{position:absolute;inset:0;overflow:hidden;${bg ? stone : ""};${shape}}
    .m{position:absolute;inset:0;background:url("${marble}") 30% 40%/${Math.max(w, h) * 1.25}px;opacity:.8}
    .e{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);height:${letter * 100}%}</style>
    <div class="b">${bg ? '<div class="m"></div>' : ""}${named ? `<div class="e" style="display:flex;flex-direction:column;align-items:center;justify-content:space-between"><img style="height:72%" src="${e}"><img style="height:9%" src="${name}"></div>` : letter ? `<img class="e" src="${e}">` : ""}${extra}</div>`, { waitUntil: "networkidle" });
  const out = join(root, file); mkdirSync(dirname(out), { recursive: true });
  const png = await page.screenshot({ omitBackground: !bg || !!shape });
  writeFileSync(out, png);
}
const ios = "ios/App/App/Assets.xcassets", res = "android/app/src/main/res";
await draw(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024);
for (const n of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) await draw(`${ios}/Splash.imageset/${n}`, 2732, 2732, { letter: 0.13, named: true });
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await draw(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, { shape: "border-radius:22%" });
  await draw(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, 48 * k, { shape: "border-radius:50%", letter: 0.56 });
  // Phones cut their own shape out of these two layers; only the middle 61% is always visible.
  await draw(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, { bg: false, letter: 0.37 });
  await draw(`${res}/mipmap-${d}/ic_launcher_background.png`, 108 * k, 108 * k, { letter: 0 });
}
// Android 12 and newer cut the start picture to a circle two thirds as wide, so all of it stays inside that.
await draw(`${res}/drawable-nodpi/splash_name.png`, 1152, 1152, { bg: false, letter: 0.37, named: true });
await draw("store/play/icon-512.png", 512, 512);
await page.context().browser().close();
