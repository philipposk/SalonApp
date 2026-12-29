// Draws every icon and launch picture of the app from art/e.svg and the site's marble.
// Needs Playwright (npx playwright install chromium). Run: npm run assets
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const url = (f, type) => `data:${type};base64,${readFileSync(join(root, f)).toString("base64")}`;
const e = url("art/e.svg", "image/svg+xml"), marble = url("../site/public/marble.svg", "image/svg+xml");
const stone = "background:radial-gradient(circle at 35% 25%,#fbf3ee,#f3ddd4 62%,#e9cbc0)";
const page = await (await chromium.launch()).newPage();

// letter: share of the height the E takes; bg: marble behind it; shape: css for round icons
async function draw(file, w, h, { letter = 0.62, bg = true, shape = "", extra = "" } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}html,body{width:100%;height:100%;overflow:hidden;background:transparent}
    .b{position:absolute;inset:0;overflow:hidden;${bg ? stone : ""};${shape}}
    .m{position:absolute;inset:0;background:url("${marble}") 30% 40%/${Math.max(w, h) * 1.25}px;opacity:.8}
    .e{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);height:${letter * 100}%}</style>
    <div class="b">${bg ? '<div class="m"></div>' : ""}${letter ? `<img class="e" src="${e}">` : ""}${extra}</div>`, { waitUntil: "networkidle" });
  const out = join(root, file); mkdirSync(dirname(out), { recursive: true });
  const png = await page.screenshot({ omitBackground: !bg || !!shape });
  writeFileSync(out, png);
}
const ios = "ios/App/App/Assets.xcassets", res = "android/app/src/main/res";
await draw(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024);
for (const n of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) await draw(`${ios}/Splash.imageset/${n}`, 2732, 2732, { letter: 0.12 });
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await draw(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, { shape: "border-radius:22%" });
  await draw(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, 48 * k, { shape: "border-radius:50%", letter: 0.56 });
  // Phones cut their own shape out of these two layers; only the middle 61% is always visible.
  await draw(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, { bg: false, letter: 0.37 });
  await draw(`${res}/mipmap-${d}/ic_launcher_background.png`, 108 * k, 108 * k, { letter: 0 });
}
await draw(`${res}/drawable-nodpi/splash_letter.png`, 512, 512, { bg: false, letter: 0.9 });
await draw("store/play/icon-512.png", 512, 512);
const words = '<div style="position:absolute;left:46%;top:50%;transform:translateY(-50%);color:#60171d;font-family:Inter,sans-serif;font-weight:300"><div style="font-size:52px;letter-spacing:.02em">Emily Nail Bar</div><div style="font-size:25px;margin-top:12px;color:#7a4a4e">Νύχια και μαλλιά στον Βύρωνα</div></div><style>@import url("https://fonts.googleapis.com/css2?family=Inter:wght@300&display=swap");.e{left:26%!important}</style>';
await draw("store/play/feature-1024x500.png", 1024, 500, { extra: words });
await page.context().browser().close();
