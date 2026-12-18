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
const slots = load("slots.ts");
const bw = load("bookingWindow.ts", { "./slots": slots });
const now = new Date("2026-12-17T23:50:00Z"); // 01:50 on 18 Dec in Athens

test("window defaults to 60 days and is clamped to 1..365", () => {
  assert.equal(bw.windowDays({}), 60);
  assert.equal(bw.windowDays({ booking_window_days: 0 }), 60);
  assert.equal(bw.windowDays({ booking_window_days: "x" }), 60);
  assert.equal(bw.windowDays({ booking_window_days: 90 }), 90);
  assert.equal(bw.windowDays({ booking_window_days: 1000 }), 365);
});

test("days are keyed by the Athens date, not UTC", () => {
  assert.equal(bw.isoDay(now), "2026-12-18");
  assert.equal(bw.isoDay(bw.fromIsoDay("2027-01-05")), "2027-01-05");
});

test("fully booked closes every day except the ones opened", () => {
  const day = slots.athens(2026, 12, 31, 12);
  assert.equal(bw.isClosedDay({}, day), false);
  assert.equal(bw.isClosedDay({ fully_booked: false, open_days: [] }, day), false);
  assert.equal(bw.isClosedDay({ fully_booked: true }, day), true);
  assert.equal(bw.isClosedDay({ fully_booked: true, open_days: ["2026-12-31"] }, day), false);
  assert.equal(bw.isClosedDay({ fully_booked: true, open_days: ["2026-12-30"] }, day), true);
});

test("open days are cleaned: past, bad and duplicate entries go", () => {
  assert.deepEqual(bw.cleanOpenDays(["2027-01-02", "2026-12-17", "2026-12-18", "nope", 5, "2027-01-02"], now), ["2026-12-18", "2027-01-02"]);
  assert.deepEqual(bw.cleanOpenDays(null, now), []);
  assert.deepEqual(bw.toggleOpenDay(["2026-12-20"], "2026-12-19", now), ["2026-12-19", "2026-12-20"]);
  assert.deepEqual(bw.toggleOpenDay(["2026-12-19", "2026-12-20"], "2026-12-19", now), ["2026-12-20"]);
});

test("a closed day still has its usual times to show as taken", () => {
  const staff = [{ id: "eirini", hours: { 3: { open: "09:00", close: "21:00" } }, service_ids: [] }];
  const salonHours = { 0: null, 1: null, 2: null, 3: { open: "09:00", close: "21:00" }, 4: null, 5: null, 6: null };
  const day = slots.athens(2026, 12, 30, 12); // a Wednesday
  const ghost = slots.slotsForDay({ day, duration: 60, step: 15, salonHours, staff, busy: [], now });
  assert.equal(ghost.length, 45); // 09:00 .. 20:00 every 15 minutes
  assert.equal(slots.fmtTime(ghost[0].start), "09:00");
});
