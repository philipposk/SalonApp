const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const m = { exports: {} };
new Function("exports", "module", ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/lib/tabUsage.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(m.exports, m);
const { topTabs, noteUsage, readUsage } = m.exports;
const D = ["all", "online", "traffic", "reports"], O = ["team", "services", "orders", "whatsapp"], today = "2027-01-20";
const days = (n, from = 20) => Array.from({ length: n }, (_, i) => `2027-01-${String(from - i).padStart(2, "0")}`);
const top = (u) => topTabs(D, O, u, today);

test("a new device gets the owner's tabs", () => assert.deepEqual(top({}), D));
test("a section opened on a few days stays under More", () => assert.deepEqual(top({ whatsapp: days(3) }), D));
test("a section used often takes the place of the least used default, the others stay put", () => {
  assert.deepEqual(top({ whatsapp: days(5), online: days(6), traffic: days(1), reports: days(4) }), ["all", "online", "whatsapp", "reports"]);
  assert.deepEqual(top({ whatsapp: days(5) }), ["all", "online", "traffic", "whatsapp"]);
});
test("a default used just as much is not pushed out, and All bookings never is", () => {
  assert.deepEqual(top({ whatsapp: days(5), online: days(5), traffic: days(5), reports: days(5) }), D);
  assert.equal(top({ team: days(9), services: days(9), orders: days(9), whatsapp: days(9) })[0], "all");
});
test("old use fades: after two weeks the defaults are back", () => assert.deepEqual(top({ whatsapp: days(6, 6) }), D));
test("a day counts once, and broken storage does no harm", () => {
  const s = {}; globalThis.localStorage = { getItem: (k) => s[k] ?? null, setItem: (k, v) => { s[k] = v; } };
  noteUsage("orders", today); noteUsage("orders", today); assert.deepEqual(readUsage(), { orders: [today] });
  for (const bad of ["{", "null", "[]", "5"]) { s["emily-admin-tab-days"] = bad; assert.deepEqual(readUsage(), {}); }
  assert.deepEqual(topTabs(D, O, { team: "x", whatsapp: [1, null] }, today), D);
  delete globalThis.localStorage;
});
