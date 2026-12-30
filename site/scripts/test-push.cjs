const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), crypto = require("node:crypto");
const m = { exports: {} };
new Function("exports", "module", "require", ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/lib/push/text.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(m.exports, m, require);
const { pushMessage, when } = m.exports;
const now = new Date("2027-01-04T21:30:00Z"); // 23:30 in Athens, Monday
const e = (x) => ({ id: 7, kind: "new", reasons: [], client: "Μαρία", staff: "Νίκη", services: "Μανικιούρ", at: "2027-01-08 12:00", ...x });

test("days read as today, tomorrow or a date, by the Athens calendar", () => {
  assert.equal(when("2027-01-04 23:45", now), "σήμερα 23:45");
  assert.equal(when("2027-01-05 09:00", now), "αύριο 09:00");
  assert.equal(when("2027-01-08 12:00", now), "Παρ 8/1 12:00");
});
test("one event says who, when and why", () => {
  assert.deepEqual(pushMessage([e({ kind: "cancelled", reasons: ["gap"], at: "2027-01-05 12:00" })], now),
    { title: "Ακύρωση: Μαρία, αύριο 12:00", body: "Άνοιξε κενό\nΜανικιούρ, με Νίκη", url: "/admin?bell=1", tag: "salon-7" });
  assert.equal(pushMessage([e({ kind: "moved", was: "2027-01-05 12:00" })], now).title, "Αλλαγή ώρας: Μαρία, αύριο 12:00 → Παρ 8/1 12:00");
  assert.equal(pushMessage([e({ kind: "chat", at: undefined })], now).url, "/admin#whatsapp");
});
test("many events are one message, cut short, with a tag that a retry keeps", () => {
  const p = pushMessage([9, 8, 10, 11, 12, 13].map((id) => e({ id })), now);
  assert.equal(p.title, "6 νέα από το σαλόνι");
  assert.equal(p.body.split("\n").length, 5);
  assert.match(p.body, /και άλλα 2$/);
  assert.equal(p.tag, "salon-8");
});
test("the push library signs and encrypts for a browser key, and hides the text", async () => {
  const webpush = await import("web-push");
  const k = webpush.generateVAPIDKeys(), ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const r = webpush.generateRequestDetails({ endpoint: "https://web.push.apple.com/x", keys: { p256dh: ecdh.getPublicKey("base64url"), auth: crypto.randomBytes(16).toString("base64url") } }, "Μαρία",
    { vapidDetails: { subject: "https://emilynailbar.gr", publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 60, urgency: "high" });
  assert.match(r.headers.Authorization, /^vapid t=/);
  assert.ok(!r.body.includes("Μαρία"));
});
