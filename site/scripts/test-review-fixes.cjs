const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, deps = {}) {
  const src = readFileSync(path.resolve(__dirname, "../src/lib", file), "utf8");
  const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("exports", "require", code)(module.exports, (name) => deps[name] ?? require(name));
  return module.exports;
}

test("phone check matches the database rule", () => {
  const { phoneOk } = load("checks.ts");
  for (const ok of ["6947654321", "+30 694 765 4321", "0030 6947654321", "210 7654 321", "+44 7911 223344", "(694) 765-4321"]) assert.equal(phoneOk(ok), true, ok);
  for (const bad of ["", "123", "6900000000", "5947654321", "+30 123", "6912345678"]) assert.equal(phoneOk(bad), false, bad);
});

test("the phone field's pattern is valid in browsers that use the v flag", () => {
  const src = readFileSync(path.resolve(__dirname, "../src/components/BookingFlow.tsx"), "utf8");
  const re = new RegExp(`^(?:${src.match(/pattern="([^"]+)"/)[1]})$`, "v");
  assert.ok(re.test("+30 (694) 765-4321")); assert.ok(!re.test("123"));
});

test("blank or reversed hours are a day off, never NaN", () => {
  const { intersect, validHours } = load("slots.ts");
  const salon = { open: "09:00", close: "21:00" };
  assert.equal(intersect(salon, { open: "", close: "20:00" }), null);
  assert.equal(intersect(salon, { open: "18:00", close: "10:00" }), null);
  assert.deepEqual(intersect(salon, { open: "10:00", close: "20:00" }), { open: "10:00", close: "20:00" });
  assert.equal(validHours(null), true); assert.equal(validHours({ open: "", close: "20:00" }), false);
});

test("campaign ids are counted, private links are not", () => {
  const { publicAnalyticsPath } = load("analytics-path.ts");
  assert.equal(publicAnalyticsPath("/", "?utm_source=ig&utm_id=1&campaign_id=2"), "/");
  for (const q of ["?id=1", "?token=x", "?booking_id=1", "?session_id=1"]) assert.equal(publicAnalyticsPath("/book", q), null, q);
});

const reply = (results) => {
  const q = { select: () => q, eq: () => q, order: () => Promise.resolve(results.shift()), maybeSingle: () => Promise.resolve(results.shift()) };
  return { from: () => q };
};
function data(results, backend = true) {
  const client = reply(results);
  const slots = load("slots.ts");
  return load("data.ts", { "./seed": load("seed.ts"), "./supabase": { sb: () => (backend ? client : null) }, "./network": load("network.ts"), "./bookingWindow": load("bookingWindow.ts", { "./slots": slots }) });
}
const down = { data: null, error: { message: "down" } };

test("a failed read never shows invented staff or an open calendar", async () => {
  const d = data([down, down]);
  assert.deepEqual(await d.getStaff(), []);
  const s = await d.getSettings();
  assert.equal(s.fully_booked, true); assert.deepEqual(s.open_days, []); assert.ok(s.phone);
});

test("a failed read reuses the last good answer", async () => {
  const d = data([{ data: [{ id: "stella" }], error: null }, down, { data: { data: { fully_booked: false, phone: "1" } }, error: null }, down]);
  // Reads within one second share one answer (one page asks several times), so step past that.
  const real = Date.now; const later = (ms) => { Date.now = () => real() + ms; };
  try {
    await d.getStaff(); later(1500); assert.deepEqual(await d.getStaff(), [{ id: "stella" }]);
    await d.getSettings(); later(3000); var s = await d.getSettings();
  } finally { Date.now = real; }
  assert.equal(s.fully_booked, false); assert.equal(s.phone, "1");
});

test("local development without a database keeps the demo team", async () => {
  assert.ok((await data([], false).getStaff()).length > 0);
});

test("a 0-minute add-on needs a service that takes time", () => {
  const { onlyAddOns } = load("checks.ts");
  assert.equal(onlyAddOns([]), false);
  assert.equal(onlyAddOns([{ duration: 0 }]), true);
  assert.equal(onlyAddOns([{ duration: 0 }, { duration: 30 }]), false);
});
