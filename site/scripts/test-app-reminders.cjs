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
// A pretend phone that remembers what it was asked.
let calls, pending, display;
const native = async (plugin, method, options) => {
  calls.push([plugin, method, options]);
  if (method === "requestPermissions") return { display };
  if (method === "getPending") return { notifications: pending };
  return {};
};
const store = {};
global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
const r = load("appReminders.ts", { "./slots": load("slots.ts"), "./i18n": { locale: (l) => (l === "el" ? "el-GR" : "en-GB") }, "./app": { native } });
const visit = (id, starts_at, status = "confirmed") => ({ id, starts_at, ends_at: starts_at, status, services: "Μανικιούρ", staff_name: "Στέλλα" });
const now = Date.parse("2027-01-10T10:00:00Z");
test.beforeEach(() => { calls = []; pending = []; display = "granted"; delete store["emily-app-reminders"]; });

test("a visit gets a reminder the day before and two hours before, in Athens time", () => {
  const [day, soon, ...rest] = r.remindersFor([visit("a", "2027-01-12T12:30:00Z")], "el", now);
  assert.equal(rest.length, 0);
  assert.equal(day.schedule.at.toISOString(), "2027-01-11T12:30:00.000Z");
  assert.equal(soon.schedule.at.toISOString(), "2027-01-12T10:30:00.000Z");
  assert.match(day.title, /αύριο στις 14:30/); assert.match(soon.title, /2 ώρες.*14:30/);
  assert.match(day.body, /Μανικιούρ/);
  assert.notEqual(day.id, soon.id);
  for (const x of [day, soon]) assert.ok(Number.isInteger(x.id) && x.id > 0 && x.id < 2 ** 31);
});
test("times already gone, cancelled visits and broken dates give nothing", () => {
  assert.equal(r.remindersFor([visit("a", "2027-01-11T02:00:00Z")], "en", now).length, 1);
  assert.equal(r.remindersFor([visit("a", "2027-01-10T11:00:00Z")], "en", now).length, 0);
  assert.equal(r.remindersFor([visit("a", "2027-01-12T12:30:00Z", "cancelled"), visit("b", "x")], "en", now).length, 0);
});
test("nothing is scheduled until the person turns reminders on", async () => {
  await r.rememberOnPhone([visit("a", "2099-01-12T12:30:00Z")], "el");
  assert.deepEqual(calls.map((c) => c[1]), ["set"]);
});
test("a refused permission leaves reminders off", async () => {
  display = "denied";
  assert.equal(await r.turnOnReminders([visit("a", "2099-01-12T12:30:00Z")], "el"), "refused");
  assert.equal(r.remindersWanted(), false);
  assert.ok(!calls.some((c) => c[1] === "schedule"));
});
test("old reminders are removed before the new ones, so a moved visit is not reminded twice", async () => {
  pending = [{ id: 7 }];
  assert.equal(await r.turnOnReminders([visit("a", "2099-01-12T12:30:00Z")], "el"), "on");
  const order = calls.map((c) => c[1]);
  assert.ok(order.indexOf("cancel") > -1 && order.indexOf("cancel") < order.indexOf("schedule"));
  assert.deepEqual(calls.find((c) => c[1] === "cancel")[2], { notifications: [{ id: 7 }] });
  assert.equal(calls.find((c) => c[1] === "schedule")[2].notifications.length, 2);
  await r.turnOffReminders(); assert.equal(r.remindersWanted(), false);
});
test("turning reminders off wins over a refresh that is still running", async () => {
  await r.turnOnReminders([], "el"); calls = [];
  const slow = r.rememberOnPhone([visit("a", "2099-01-12T12:30:00Z")], "el");
  await Promise.all([slow, r.turnOffReminders()]);
  const order = calls.map((c) => c[1]);
  assert.ok(order.lastIndexOf("getPending") > order.indexOf("schedule"));
  assert.equal(r.remindersWanted(), false);
});
test("a shared team phone keeps no appointments and no reminders", async () => {
  pending = [{ id: 9 }];
  await r.forgetOnPhone();
  assert.deepEqual(calls.map((c) => c[1]), ["remove", "getPending", "cancel"]);
});
