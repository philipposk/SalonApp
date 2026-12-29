// Takes the store screenshots from the running site in its app layout, and puts them on marble with a caption.
// Run the site first (cd ../site && npm run build && npx next start -p 3100), then: node scripts/make-store-pictures.mjs hand.jpg
// The appointment in the "visits" picture is made up. Everything else is the salon's real page.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), ".."), SITE = process.env.SITE || "http://localhost:3100";
const hand = resolve(process.argv[2]);
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EmilyApp/1.0.0";
const captions = {
  el: { home: ["Το σαλόνι σας,", "στο κινητό σας"], book: ["Κράτηση", "σε ένα λεπτό"], time: ["Διαλέξτε την ώρα", "που σας βολεύει"], visits: ["Υπενθυμίσεις πριν", "από κάθε ραντεβού"], tryon: ["Δείτε το χρώμα", "πάνω στα νύχια σας"], about: ["Γνωρίστε τον χώρο", "και την ομάδα"] },
  en: { home: ["Your salon,", "on your phone"], book: ["Book", "in a minute"], time: ["Pick a time", "that suits you"], visits: ["Reminders before", "every appointment"], tryon: ["See the colour", "on your own nails"], about: ["Meet the salon", "and the team"] },
};
const browser = await chromium.launch();
const marble = `data:image/svg+xml;base64,${readFileSync(join(root, "../site/public/marble.svg")).toString("base64")}`;
const start = new Date(Date.UTC(2027, 0, 14, 14, 30));
const visit = (lang) => ({ id: "11111111-1111-4111-8111-111111111111", starts_at: start.toISOString(), ends_at: new Date(+start + 3600e3).toISOString(), status: "confirmed", staff_id: "stella", staff_name: lang === "el" ? "Στέλλα" : "Stella", services: lang === "el" ? "Μανικιούρ ημιμόνιμο" : "Gel manicure", service_ids: [] });

async function shoot(lang, name, height) {
  const c = await browser.newContext({ viewport: { width: 400, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "light", reducedMotion: name === "home" ? "no-preference" : "reduce", locale: lang === "el" ? "el-GR" : "en-GB", timezoneId: "Europe/Athens", userAgent: UA });
  await c.addCookies([{ name: "lang", value: lang, url: SITE }]);
  await c.addInitScript(() => { localStorage.setItem("emily-app-reminders", "1"); window.Capacitor = { nativePromise: async (_p, m) => (/Permissions/.test(m) ? { display: "granted" } : { notifications: [] }) }; });
  await c.route("**/api/hit", (r) => r.fulfill({ json: {} }));
  if (name === "visits") await c.route("**/api/booking-access", (r) => r.fulfill({ json: { ok: true, items: [visit(lang)] } }));
  const p = await c.newPage(), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(SITE + { home: "/", book: "/book", time: "/book?service=gel", visits: "/book/manage", tryon: "/try-on", about: "/about" }[name], { waitUntil: "load" });
  await p.addStyleTag({ content: 'video::-webkit-media-controls{display:none!important}' });
  await wait(name === "home" ? 6000 : 3500);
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
  const png = await p.screenshot(); await c.close();
  return `data:image/png;base64,${png.toString("base64")}`;
}
async function frame(file, w, h, lines, src) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<style>@import url("https://fonts.googleapis.com/css2?family=Inter:wght@300;400&display=swap");
    *{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;overflow:hidden;position:relative;background:radial-gradient(circle at 40% 10%,#fcf5f0,#f3ddd4 70%,#ecd0c5)}
    .m{position:absolute;inset:0;background:url("${marble}") 20% 0/${h}px}
    h1{position:absolute;top:${h * 0.05}px;width:100%;text-align:center;font:300 ${w * 0.079}px/1.2 Inter,sans-serif;letter-spacing:-.015em;color:#60171d}
    img{position:absolute;left:50%;transform:translateX(-50%);top:${h * 0.165}px;width:${w * 0.84}px;border-radius:${w * 0.065}px;border:${w * 0.011}px solid #2b1519;box-shadow:0 ${w * 0.03}px ${w * 0.08}px rgb(96 23 29/.28)}</style>
    <div class="m"></div><h1>${lines.join("<br>")}</h1><img src="${src}">`, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  const out = join(root, "store", file); mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await p.screenshot({ type: "png" })); await p.close();
}
const names = (process.env.ONLY || "home,book,time,visits,tryon,about").split(",");
await Promise.all(["el", "en"].map(async (lang) => {
  for (const name of names) {
    const i = Object.keys(captions.el).indexOf(name) + 1;
    // The App Store wants the 6.9" iPhone size; Google Play at most twice as tall as wide.
    await frame(`app-store/${lang}/${i}-${name}.png`, 1320, 2868, captions[lang][name], await shoot(lang, name, 880));
    await frame(`play/${lang}/${i}-${name}.png`, 1080, 1920, captions[lang][name], await shoot(lang, name, 720));
  }
}));
await browser.close();
