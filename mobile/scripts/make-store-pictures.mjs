// Makes the store pictures: six phone screens per language on one long marble strip with a ribbon running through
// all of them, cut into six, for the App Store (1320 x 2868) and Google Play (1080 x 1920), and Play's wide picture.
// Rules they follow are in store/PICTURES.md.
//   node scripts/make-store-pictures.mjs [hand.jpg]
// Step 1 takes the screens from the site in its app layout into store/raw/ (skipped for a screen that is already
// there; delete the file to take it again). SITE defaults to the live site; the try-on screen needs a photo of a hand.
// Step 2 composes the pictures. The appointment in the "visits" picture is made up, everything else is the real page.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = join(dirname(fileURLToPath(import.meta.url)), ".."), ROOT = join(HERE, ".."), SITE = process.env.SITE || "https://emilynailbar.gr";
const SHOTS = join(HERE, "store/raw"), OUT = join(HERE, "store"), CACHE = join(tmpdir(), "emily-store-cache");
const hand = process.argv[2] && resolve(process.argv[2]);
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EmilyApp/1.0.0";
const browser = await chromium.launch();
mkdirSync(SHOTS, { recursive: true });

// The live site refuses a burst of requests from a script (403). So its files are fetched one at a time, tried again
// when refused, and kept on disk for the next page.
mkdirSync(CACHE, { recursive: true });
let chain = Promise.resolve(); const mem = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cached(route) {
  const req = route.request(), url = req.url();
  if (req.method() !== "GET" || /\/api\//.test(url) || req.resourceType() === "document" || /_rsc=/.test(url)) return route.continue();
  const key = CACHE + "/" + createHash("sha1").update(url).digest("hex");
  if (!mem.has(url)) mem.set(url, (async () => {
    if (existsSync(key)) return JSON.parse(readFileSync(key + ".h", "utf8"));
    const job = chain.then(async () => {
      for (let i = 0; i < 6; i++) {
        try { const r = await route.fetch(); if (r.status() < 400) { writeFileSync(key, await r.body()); const h = { status: r.status(), headers: r.headers() }; writeFileSync(key + ".h", JSON.stringify(h)); return h; } } catch {}
        await sleep(1500 * (i + 1));
      }
      console.log("GAVE UP", url.slice(0, 100)); return null;
    });
    chain = job.then(() => sleep(120)); return job;
  })());
  const h = await mem.get(url);
  if (!h) return route.abort();
  const headers = { ...h.headers }; delete headers["content-encoding"]; delete headers["content-length"];
  return route.fulfill({ status: h.status, headers, body: readFileSync(key) });
}
const start = new Date(Date.UTC(2027, 0, 14, 14, 30));
const visit = (lang) => ({ id: "11111111-1111-4111-8111-111111111111", starts_at: start.toISOString(), ends_at: new Date(+start + 3600e3).toISOString(), status: "confirmed", staff_id: "stella", staff_name: lang === "el" ? "Στέλλα" : "Stella", services: lang === "el" ? "Μανικιούρ ημιμόνιμο" : "Gel manicure", service_ids: [] });
async function shoot(lang, name, height, file) {
  const c = await browser.newContext({ viewport: { width: 400, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "light", reducedMotion: name === "home" ? "no-preference" : "reduce", locale: lang === "el" ? "el-GR" : "en-GB", timezoneId: "Europe/Athens", userAgent: UA });
  await c.addCookies([{ name: "lang", value: lang, url: SITE }]);
  await c.addInitScript(() => { localStorage.setItem("emily-app-reminders", "1"); window.Capacitor = { nativePromise: async (_p, m) => (/Permissions/.test(m) ? { display: "granted" } : { notifications: [] }) }; });
  if (!/localhost/.test(SITE)) await c.route(SITE + "/**", cached);
  await c.route("**/api/hit", (r) => r.fulfill({ json: {} }));
  if (name === "visits") await c.route("**/api/booking-access", (r) => r.fulfill({ json: { ok: true, items: [visit(lang)] } }));
  const p = await c.newPage(), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(SITE + { home: "/", book: "/book", time: "/book?service=gel", visits: "/book/manage", tryon: "/try-on", about: "/about" }[name], { waitUntil: "load", timeout: 180000 });
  await p.addStyleTag({ content: "video::-webkit-media-controls{display:none!important}" });
  // The home page's photos move. If one with writing on it shows, delete the file and run again.
  await wait(name === "home" ? 8000 : 3500);
  if (name === "book" || name === "time") { await p.locator("button.card, button:has-text('€')").nth(2).click(); await wait(500); }
  if (name === "time") {
    const next = p.locator(".app-above-tabs button");
    await next.click(); await wait(500); await next.click();
    const days = p.locator("button.w-16:not([disabled])"); await days.first().waitFor(); await days.nth(1).click(); await wait(500);
    const times = p.locator(".grid-cols-4 button"); await times.nth(Math.min(5, (await times.count()) - 1)).click(); await wait(400);
    await p.evaluate(() => scrollTo(0, 0));
  }
  if (name === "tryon") {
    await p.locator("#try-on-panel-nails input[type=file]").setInputFiles(hand);
    await wait(12000);
    await p.evaluate(() => { document.activeElement?.blur(); document.querySelector("[data-try-on-studio]")?.scrollTo(0, 0); });
  }
  await wait(600);
  // The try-on screen starts below the logo row, so the hand is as large as it can be.
  writeFileSync(file, await p.screenshot(name === "tryon" ? { clip: { x: 0, y: 50, width: 400, height: height - 50 } } : {})); await c.close();
}
const order = ["home", "tryon", "book", "time", "visits", "about"];
const raw = (lang, name, tall) => join(SHOTS, name === "tryon" ? `${lang}-tryon.png` : `${lang}-${name}-${tall ? 820 : 720}.png`);
for (const lang of ["el", "en"]) for (const name of order) for (const tall of name === "tryon" ? [true] : [true, false]) {
  const file = raw(lang, name, tall);
  if (existsSync(file)) continue;
  if (name === "tryon" && !hand) throw new Error(`${file} is missing: give a photo of a hand, node scripts/make-store-pictures.mjs hand.jpg`);
  await shoot(lang, name, name === "tryon" ? 880 : tall ? 820 : 720, file);
}

const size = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }; // width and height of a PNG
const uri = (f, mime) => `data:${mime};base64,${readFileSync(f).toString("base64")}`;
// The marble is drawn once for the whole width, so no seam shows where a repeated tile would end.
const marbleSvg = readFileSync(join(ROOT, "site/public/marble.svg"), "utf8");
const marbleFor = (w, h, zoom) => `data:image/svg+xml;base64,${Buffer.from(marbleSvg.replace("width='1200' height='1200'", `width='${Math.round(w / zoom)}' height='${Math.round(h / zoom)}'`)).toString("base64")}`;
const logo = uri(join(ROOT, "site/public/logo.png"), "image/png"), icon = uri(join(ROOT, "mobile/store/play/icon-512.png"), "image/png");
const text = {
  el: { home: ["", "Ραντεβού για", "νύχια και μαλλιά"], tryon: ["Ζωντανά με την κάμερα", "Δοκιμάστε χρώματα", "στα δικά σας νύχια"], book: ["Χωρίς λογαριασμό", "Κράτηση", "σε ένα λεπτό"], time: ["Ημέρα και ώρα", "Η ώρα που", "σας βολεύει"], visits: ["Τα ραντεβού μου", "Υπενθύμιση πριν", "από κάθε ραντεβού"], about: ["Βύρωνας, Αθήνα", "Ο χώρος μας", "και η ομάδα"],
    note: ["Ραντεβού αύριο στις 16:30", "Μανικιούρ ημιμόνιμο, Πέμπτη 14 Ιανουαρίου, 16:30", "τώρα"] },
  en: { home: ["", "Nail and hair", "appointments"], tryon: ["Live with your camera", "Try colours", "on your own nails"], book: ["No account needed", "Book", "in a minute"], time: ["Day and time", "A time that", "suits you"], visits: ["My appointments", "A reminder before", "every appointment"], about: ["Vyronas, Athens", "Our salon", "and our team"],
    note: ["Appointment tomorrow at 16:30", "Gel manicure, Thursday 14 January, 16:30", "now"] },
};
// One wide page, all six pictures side by side, so the marble and the ribbon run through them. Then cut into six.
async function strip(lang, W, H, pw, dir, ext) {
  const n = order.length, T = text[lang], u = W / 100, tall = H / W > 2; // u = 1% of a picture's width
  // A phone is as tall as its screen. On Play the try-on phone ends below the row of tabs (0.84 of the screen).
  const ph = (name) => { const [w, h] = size(raw(lang, name, tall)); return pw * u * (h / w) * (name === "tryon" && !tall ? 0.84 : 1); };
  const capTop = (tall ? 40 : 36) * u, capBot = (tall ? 36 : 34) * u, gap = 5 * u;
  // Ribbon: its crests and dips sit where two pictures meet, so each picture shows a curve on both sides of its phone.
  const amp = 0.15 * H, mid = 0.5 * H, pts = [];
  for (let x = -W; x <= (n + 1) * W; x += W / 60) pts.push(`${x.toFixed(1)},${(mid + amp * Math.cos((Math.PI * x) / W)).toFixed(1)}`);
  const wave = `M${pts.join(" L")}`;
  const frames = order.map((name, i) => {
    const top = i % 2 === 0, x = i * W, h = ph(name);
    const y = top ? Math.max(capTop + gap, H - h - 5 * u) : Math.max(4 * u, (H - capBot - gap - h) / 2 + 2 * u);
    const cy = top ? (i === 0 ? (tall ? 4 : 1.5) * u : (tall ? 10 : 8) * u) : H - capBot + 2 * u;
    const cap = `<div class="cap" style="left:${x}px;top:${cy}px">${i === 0 ? `<img class="logo" src="${logo}">` : `<p class="eye">${T[name][0]}</p>`}<h1>${T[name][1]}<br>${T[name][2]}</h1></div>`;
    const phone = `<div class="phone" style="left:${x + (W - pw * u) / 2}px;top:${y}px;height:${h}px"><img src="${uri(raw(lang, name, tall), "image/png")}"></div>`;
    const note = name !== "visits" ? "" : `<div class="note" style="left:${x + 5 * u}px;top:${y + h * (tall ? 0.735 : 0.79)}px"><img src="${icon}"><div><b>${T.note[0]}</b><span>${T.note[1]}</span></div><i>${T.note[2]}</i></div>`;
    return phone + cap + note;
  }).join("");
  const L = tall ? 22 : 20;
  const p = await browser.newPage({ viewport: { width: n * W, height: H } });
  await p.setContent(`<html lang="${lang}"><style>
    *{box-sizing:border-box;margin:0}
    body{width:${n * W}px;height:${H}px;overflow:hidden;position:relative;font-family:"Inter Display",Inter,sans-serif;background:linear-gradient(100deg,#fbf3ee,#f4dfd7 30%,#f9ece6 55%,#f1d8cf 80%,#f8ebe5)}
    .m{position:absolute;inset:0;background:url("${marbleFor(n * W, H, H / 1050)}") 0 0/100% 100%;opacity:.9}
    svg{position:absolute;inset:0}
    .phone{position:absolute;width:${pw * u}px;border-radius:${7.5 * u}px;border:${1.1 * u}px solid #2b1519;overflow:hidden;background:#fbf5f1;box-shadow:0 ${3.5 * u}px ${9 * u}px rgb(60 12 18/.34),0 ${0.6 * u}px ${1.6 * u}px rgb(60 12 18/.22)}
    .phone img{display:block;width:100%}
    .cap{position:absolute;width:${W}px;text-align:center;color:#60171d}
    .eye{font:500 ${3.05 * u}px/1 Inter,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#9a5a5f;margin-bottom:${2.6 * u}px}
    h1{font:500 ${8.5 * u}px/1.14 "Inter Display",Inter,sans-serif;letter-spacing:-.022em}
    .logo{display:block;mix-blend-mode:multiply;margin:0 auto ${-0.14 * L * u}px;height:${L * u}px}
    .note{position:absolute;width:${90 * u}px;display:flex;gap:${2.6 * u}px;align-items:center;padding:${2.8 * u}px ${3.2 * u}px;border-radius:${5 * u}px;background:rgb(255 252 250/.97);box-shadow:0 ${2.5 * u}px ${7 * u}px rgb(60 12 18/.3);color:#2b1519}
    .note img{width:${10.5 * u}px;height:${10.5 * u}px;border-radius:${2.4 * u}px}
    .note div{flex:1;min-width:0}.note b{display:block;font:600 ${3.5 * u}px/1.25 Inter,sans-serif}.note span{display:block;font:400 ${3 * u}px/1.3 Inter,sans-serif;color:#6d4a4d;margin-top:${0.5 * u}px}
    .note i{align-self:flex-start;font:400 ${2.6 * u}px/1.6 Inter,sans-serif;color:#9a7b7d}
  </style><div class="m"></div>
  <svg width="${n * W}" height="${H}"><defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a2732"/><stop offset=".5" stop-color="#60171d"/><stop offset="1" stop-color="#4a1016"/></linearGradient>
    <linearGradient id="g2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#60171d"/><stop offset=".5" stop-color="#7a1f29"/><stop offset="1" stop-color="#60171d"/></linearGradient><filter id="s" x="-5%" y="-30%" width="110%" height="160%"><feGaussianBlur stdDeviation="${2.2 * u}"/></filter></defs>
    <path d="${wave}" fill="none" stroke="#3c0c12" stroke-opacity=".22" stroke-width="${15 * u}" filter="url(#s)" transform="translate(0,${2.5 * u})"/>
    <path d="${wave}" fill="none" stroke="#e7b9b4" stroke-width="${4 * u}" transform="translate(0,${15 * u})" opacity=".8"/>
    <path d="${wave}" fill="none" stroke="url(#g2)" stroke-width="${15 * u}"/>
    <path d="${wave}" fill="none" stroke="#a63a45" stroke-opacity=".55" stroke-width="${1.2 * u}" transform="translate(0,${-4.2 * u})"/>
  </svg>${frames}`, { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready);
  mkdirSync(dir, { recursive: true });
  for (let i = 0; i < n; i++) writeFileSync(join(dir, `${i + 1}-${order[i]}.${ext}`), await p.screenshot({ type: ext === "jpg" ? "jpeg" : "png", quality: ext === "jpg" ? 92 : undefined, clip: { x: i * W, y: 0, width: W, height: H } }));
  // The whole strip, small, to look at how the six go together.
  writeFileSync(join(dir, "..", `strip-${lang}.jpg`), await p.screenshot({ type: "jpeg", quality: 82, scale: "css" }));
  await p.close();
}
// Google Play's wide picture. No phone and no app icon in it, as Google asks; the important part stays in the middle.
async function feature(lang, file) {
  const W = 1024, H = 500, pts = [];
  for (let x = -100; x <= W + 100; x += 8) pts.push(`${x},${(418 + 34 * Math.cos((Math.PI * (x - 90)) / 520)).toFixed(1)}`);
  const wave = `M${pts.join(" L")}`;
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  await p.setContent(`<html lang="${lang}"><style>*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:linear-gradient(100deg,#fbf3ee,#f4dfd7 40%,#f9ece6 65%,#f1d8cf)}
    .m{position:absolute;inset:0;background:url("${marbleFor(W, H, 0.8)}") 0 0/100% 100%}svg{position:absolute;inset:0}
    img{position:absolute;left:50%;top:14px;height:330px;transform:translateX(-50%);mix-blend-mode:multiply}
    p{position:absolute;top:300px;width:100%;text-align:center;font:500 21px/1 Inter,sans-serif;letter-spacing:.26em;text-transform:uppercase;color:#7a3238}</style>
    <div class="m"></div><svg width="${W}" height="${H}">
    <path d="${wave}" fill="none" stroke="#e7b9b4" stroke-width="20" transform="translate(0,-52)" opacity=".8"/>
    <path d="${wave}" fill="none" stroke="#60171d" stroke-width="62"/>
    <path d="${wave}" fill="none" stroke="#a63a45" stroke-opacity=".55" stroke-width="5" transform="translate(0,-17)"/></svg>
    <img src="${logo}"><p>${lang === "el" ? "Νύχια και μαλλιά στον Βύρωνα" : "Nails and hair in Vyronas, Athens"}</p>`, { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready);
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, await p.screenshot({ type: "png" })); await p.close();
}
for (const lang of ["el", "en"]) {
  // The App Store wants the 6.9" iPhone size. Google Play wants 9:16 and at least 1080 wide for its large layouts.
  await strip(lang, 1320, 2868, 80, join(OUT, "app-store", lang), "jpg");
  await strip(lang, 1080, 1920, 72, join(OUT, "play", lang), "jpg");
  await feature(lang, join(OUT, "play", `feature-1024x500-${lang}.png`));
}
await browser.close();
