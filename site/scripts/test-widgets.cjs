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
const { adminCards, clientCard, ADMIN_WIDGETS } = load("widgets.ts", { "./slots": load("slots.ts") });
const data = (over = {}) => ({
  now: 1799222400, midnight: 1799272800, today: "2027-01-05", day: "2027-01-05", open: true, lang: "el", n: 9,
  next: [{ at: 1799229600, time: "12:00", staff: "Στέλλα", what: "Ημιμόνιμο" }],
  team: [{ name: "Στέλλα", n: 4, free: [["14:00", "15:30"]] }, { name: "Νίκη", n: 0, free: [["09:00", "21:00"]], all_day: true }, { name: "Πέρλα", n: 0, free: [] }],
  week: [5, 6, 7, 8, 9, 10, 11].map((d, i) => ({ day: `2027-01-${String(d).padStart(2, "0")}`, n: i, open: i !== 5 && i !== 0 })),
  visits: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ day: `2027-01-0${n}`, n })),
  check: 2, confirm: 0, waitlist: 0, chats: 1, orders: 0, new: 3, new7: 12, ...over,
});

test("every widget has a card the phone can draw", () => {
  for (const lang of ["el", "en"]) {
    const out = adminCards(data({ lang }));
    assert.deepEqual(Object.keys(out.cards), [...ADMIN_WIDGETS]);
    for (const c of Object.values(out.cards)) {
      assert.ok(c.title && c.big && c.unit && c.link.startsWith("/"));
      for (const r of c.rows) assert.ok(r.a && r.b);
      assert.ok(!JSON.stringify(c).includes("undefined") && !JSON.stringify(c).includes("NaN"));
    }
  }
});
test("today: rows leave at their time, amounts and names only when sent", () => {
  const c = adminCards(data()).cards.today;
  assert.equal(c.title, "Σήμερα"); assert.equal(c.big, "9");
  assert.deepEqual(c.rows[0], { a: "12:00", b: "Στέλλα", c: "Ημιμόνιμο", until: 1799229600 });
  assert.equal(c.foot, undefined);
  const more = adminCards(data({ value: 1320, next: [{ at: 1, time: "12:00", staff: "Στέλλα", what: "x", client: "Άννα" }] })).cards.today;
  assert.equal(more.foot, "Αξία 1.320€"); assert.equal(more.rows[0].b, "Στέλλα · Άννα");
});
test("after closing it says which day it shows", () => {
  assert.equal(adminCards(data({ day: "2027-01-06" })).cards.today.title, "Αύριο");
  assert.equal(adminCards(data({ day: "2027-01-08" })).cards.today.title, "Παρ 8/1");
  assert.equal(adminCards(data({ day: "2027-01-06" })).refresh, 7200);
});
test("what needs a look: only what is there, opening the right place", () => {
  const c = adminCards(data()).cards.attention;
  assert.equal(c.big, "3"); assert.equal(c.link, "/admin#whatsapp"); assert.equal(c.rows.length, 2);
  const none = adminCards(data({ check: 0, chats: 0 })).cards.attention;
  assert.equal(none.big, "0"); assert.equal(none.rows.length, 0); assert.equal(none.line, "Όλα εντάξει");
});
test("team: only who works, with gaps", () => {
  const c = adminCards(data()).cards.team;
  assert.deepEqual(c.rows.map((r) => [r.a, r.b, r.c]), [["Στέλλα", "4 ραντεβού", "κενό 14:00–15:30"], ["Νίκη", "ελεύθερη όλη μέρα", undefined]]);
});
test("week: a closed day with bookings is not hidden", () => {
  const c = adminCards(data()).cards.week;
  assert.equal(c.big, "21"); assert.equal(c.bars[5].off, false); assert.equal(c.bars[0].off, true); assert.equal(c.bars[0].on, true);
});
test("client: next confirmed visit first, in Athens time, or an invitation to book", () => {
  const v = (id, starts_at, status = "confirmed") => ({ id, starts_at, status, services: "Μανικιούρ", staff_name: "Στέλλα" });
  const now = Date.parse("2027-01-10T10:00:00Z");
  const c = clientCard([v("b", "2027-01-20T08:00:00Z"), v("a", "2027-01-12T12:30:00Z"), v("x", "2027-01-11T12:30:00Z", "cancelled"), v("old", "2027-01-09T12:30:00Z")], "el", now);
  assert.deepEqual(c.rows.map((r) => r.a), ["14:30", "10:00"]);
  assert.equal(c.rows[0].until, Date.parse("2027-01-12T12:30:00Z") / 1000); assert.match(c.rows[0].b, /Τρίτη 12/); assert.equal(c.big, undefined);
  assert.equal(clientCard([], "el", now).line, "Κλείσε ραντεβού");
});
