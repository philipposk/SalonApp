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
const av = load("availability.ts", { "./slots": slots, "./bookingWindow": bw });

const now = new Date("2026-12-28T06:00:00Z"); // Monday 08:00 in Athens
const week = [null, ...Array(5).fill({ open: "09:00", close: "21:00" }), { open: "09:00", close: "17:00" }];
const services = [
  { id: "gel-nails", name: "Μανικιούρ ημιμόνιμο", name_en: "Gel manicure", duration: 30, price: 17 },
  { id: "pedi-gel", name: "Πεντικιούρ ημιμόνιμο", name_en: "Gel pedicure", duration: 60, price: 22 },
];
const staff = [{ id: "eirini", slug: "eirini", name: "Ειρήνη", service_ids: [], hours: week }];
const settings = { hours: week, slot_step_minutes: 15, booking_window_days: 14 };
const at = (d, h, m = 0) => slots.athens(2026, 12, d, h, m).toISOString();
const busy = [{ staff_id: "eirini", starts_at: at(30, 18), ends_at: at(30, 19) }];
const run = (over = {}, extra = {}) => av.freeDays({ settings: { ...settings, ...over }, services, staff, busy, serviceIds: ["gel-nails"], staffId: null, now, ...extra });
const times = (list) => list.map((s) => `${bw.isoDay(s.start)} ${slots.fmtTime(s.start)}`);

test("reads services by id or name, dates, words and times", () => {
  const p = (q) => av.parseQuery(new URLSearchParams(q), services, staff, now);
  assert.deepEqual(p("service=gel manicure,pedi-gel,gel-nails").serviceIds, ["gel-nails", "pedi-gel"]);
  assert.deepEqual(p("service=μανικιουρ ημιμονιμο").serviceIds, ["gel-nails"]);
  assert.deepEqual(p("service=massage").unknown, ["massage"]);
  assert.equal(p("date=tomorrow").date, "2026-12-29");
  assert.equal(p("date=2026-02-31").badDate, true);
  assert.equal(p("time=9:30").time, "09:30");
  assert.equal(p("time=25:00").badTime, true);
  assert.equal(p("staff=ΕΙΡΗΝΗ").staffId, "eirini");
  assert.equal(p("staff=nobody").badStaff, true);
});

test("the asked time is free, or the closest ones are offered", () => {
  const days = run();
  assert.equal(days.length, 14);
  assert.equal(slots.fmtTime(av.answer(days, "2026-12-30", "17:30").slot.start), "17:30");
  const a = av.answer(days, "2026-12-30", "18:00");
  assert.equal(a.slot, null);
  assert.deepEqual(times(a.sameDay), ["2026-12-30 17:00", "2026-12-30 17:15", "2026-12-30 17:30", "2026-12-30 19:00"]);
  assert.deepEqual(times(a.otherDays), ["2026-12-28 18:00", "2026-12-29 18:00", "2026-12-31 18:00"]);
});

test("closed, past and too far days are told apart", () => {
  const days = run();
  assert.equal(av.answer(days, "2027-01-03", null).status, "closed"); // Sunday
  assert.equal(av.answer(days, "2026-12-27", null).status, "past");
  assert.equal(av.answer(days, "2027-03-01", null).status, "too_far");
});

test("fully booked switch: no free time leaks, except on opened days", () => {
  const shut = run({ fully_booked: true, open_days: [] });
  assert.ok(shut.every((d) => d.slots.length === 0));
  assert.equal(av.answer(shut, "2026-12-30", "10:00").status, "full");
  const one = run({ fully_booked: true, open_days: ["2026-12-31"] });
  assert.deepEqual(one.filter((d) => d.slots.length).map((d) => d.date), ["2026-12-31"]);
  assert.deepEqual(times(av.answer(one, "2026-12-30", "10:00").otherDays), ["2026-12-31 10:00"]);
});

test("start times join into ranges and links carry the choice", () => {
  const day = run().find((d) => d.date === "2026-12-30");
  assert.equal(av.timeRanges(day.slots, 15), "09:00-17:30, 19:00-20:30");
  assert.equal(av.slotHref(day.slots[0], ["gel-nails", "pedi-gel"], "eirini"), "/book?service=gel-nails,pedi-gel&staff=eirini&date=2026-12-30&time=09:00");
});

test("client details are read from the part after #, and nothing else", () => {
  assert.deepEqual(av.detailsFromHash("#name=Maria%20P&phone=%2B306947654321"), { name: "Maria P", phone: "+306947654321", email: "", notes: "" });
  assert.equal(av.detailsFromHash(""), null);
  assert.equal(av.detailsFromHash("#services"), null);
});
