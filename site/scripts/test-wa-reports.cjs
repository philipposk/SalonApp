const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const src = path.join(__dirname, "../src"), read = (f) => fs.readFileSync(path.join(src, f), "utf8");
function load(file, mocks = {}, env = { TRYON_SECRET: "s", ANTHROPIC_API_KEY: "a" }) {
  const m = { exports: {} };
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("exports", "module", "require", "process", js)(m.exports, m, (p) => mocks[p] ?? (p === "@/lib/services" ? { report() {} } : p.startsWith("node:") ? require(p) : load(path.join(p.startsWith("@/") ? "" : path.dirname(file), p.replace(/^@\//, "") + ".ts"), mocks, env)), { env });
  return m.exports;
}
const R = load("lib/wa/report.ts");
const nums = (o = {}) => ({ n: 3, value: 75, done: 0, done_value: 0, unmarked: 0, unmarked_value: 0, no_show: 0, cancelled: 0, first: "10:00", last: "16:30", open_days: 1, ...o });
const morning = { id: "11111111-1111-1111-1111-111111111111", kind: "morning", day: "2027-01-04", data: { nums: nums({ value: 1602.5 }), confirm: 2, waitlist: 0, chats: 1,
  checks: [{ k: "hours", at: "2027-01-04 16:30", name: "Άννα", staff: "Στέλλα" }, { k: "phone", at: "2027-01-04 16:30", name: "Άννα", staff: "Στέλλα" }],
  team: [{ name: "Στέλλα", n: 3, first: "10:00", last: "17:30", free: [["11:00", "13:00"]] }, { name: "Νίκη", n: 0, free: [["13:00", "21:00"]], all_day: true }] } };

test("the morning: numbers first, one line per booking to check, gaps beside the person", () => {
  const t = R.reportText(morning);
  assert.match(t, /^\*Πρωί, Δευτέρα 4 Ιανουαρίου\*\n3 ραντεβού · πρώτο 10:00, τελευταίο 16:30 · αξία 1\.602,50€/);
  assert.match(t, /- 16:30 Άννα: εκτός ωραρίου \(Στέλλα\), λάθος τηλέφωνο\n- 2 ραντεβού από νέα τηλέφωνα, θέλουν επιβεβαίωση\n- 1 πελάτισσα/);
  assert.match(t, /- Στέλλα: 3, 10:00–17:30 · κενό 11:00–13:00\n- Νίκη: ελεύθερη όλη μέρα/);
  assert.match(t, /\?report=11111111-[0-9-]+#reports$/);
  assert.doesNotMatch(t, /undefined|null|NaN/);
});
test("nothing to check is one short line", () => {
  const t = R.reportText({ ...morning, data: { nums: nums(), checks: [], confirm: 0, waitlist: 0, chats: 0, team: [] } });
  assert.match(t, /Τίποτα για έλεγχο ✓/); assert.doesNotMatch(t, /\*Για έλεγχο\*|Ομάδα/);
  assert.match(R.reportText({ ...morning, data: { nums: nums({ n: 0, value: 0, first: null, last: null }), checks: [], team: [] } }), /Κανένα ραντεβού\n/);
});
test("what a phone leaves out is left out, money everywhere", () => {
  const t = R.reportText(morning, ["money", "gaps"]);
  assert.doesNotMatch(t, /€|κεν/); assert.match(t, /Στέλλα: 3/); assert.match(t, /Νίκη: κανένα/);
  assert.doesNotMatch(R.reportTemplate(morning, ["money"]).params.join(), /€/);
  assert.doesNotMatch(R.reportText(morning, ["checks"]), /έλεγχο|τηλέφων/);
  assert.match(R.reportText(morning, ["team"]), /\*Κενά από 1 ώρα\*\n- Στέλλα: κενό/);
});
const evening = { id: null, kind: "evening", day: "2027-01-09", data: { nums: nums({ n: 5, value: 100, done: 3, done_value: 60, unmarked: 2, unmarked_value: 40, no_show: 1 }), new: 4, chats: 0, next: { ...nums({ n: 23 }), day: "2027-01-11", checks: 2, confirm: 1 } } };
test("the evening says what nobody has marked, and never calls it money received", () => {
  const t = R.reportText(evening);
  assert.match(t, /3 σημειωμένα «έγινε» \(60€\) · 1 δεν ήρθε\n2 χωρίς σημείωση \(40€\)/); assert.match(t, /4 νέα ραντεβού/);
  assert.match(t, /\*Επόμενη μέρα, Δευτέρα 11 Ιανουαρίου\*\n23 ραντεβού/); assert.doesNotMatch(t, /εισπράξ|έσοδα/i);
});
const weekly = (past, before) => ({ id: null, kind: "weekly", day: "2027-01-25", data: { today: { ...nums(), day: "2027-01-23", new: 2 }, past, before, next: { ...nums({ n: 40, value: 900 }), off: [{ name: "Στέλλα", days: ["2027-01-26"] }] }, checks: [], confirm: 0,
  days: [["2027-01-25", 20, true, true], ["2027-01-26", 0, false, true], ["2027-01-31", 0, false, false]].map(([day, n, open, usual]) => ({ day, n, open, usual })) } });
test("the week: compared only when it changed, with a reason only from the data", () => {
  const w = (n, o = {}) => nums({ n, open_days: 6, off: [], ...o });
  const t = R.reportText(weekly(w(80, { open_days: 5, off: [{ name: "Νίκη", days: ["2027-01-19"] }] }), w(100)));
  assert.match(t, /20 λιγότερα από την προηγούμενη εβδομάδα \(−20%\)\. 1 ανοιχτή μέρα λιγότερη\. έλειπαν: Νίκη \(Τρί 19\/1\)/);
  assert.match(t, /Δευ 20 · Τρί κλειστά\nΣτέλλα: δεν δουλεύει Τρί 26\/1/); assert.match(t, /περιμένουμε 900€/); assert.match(t, /\*Σήμερα, Σάββατο 23 Ιανουαρίου\*/);
  assert.match(R.reportText(weekly(w(120), w(100))), /20 περισσότερα από την προηγούμενη εβδομάδα \(\+20%\)\n/);
  assert.doesNotMatch(R.reportText(weekly(w(104), w(100))), /προηγούμενη/);
  assert.doesNotMatch(R.reportText(weekly(w(80), null)), /προηγούμενη/);
  assert.doesNotMatch(R.reportText(weekly(null, null), ["today"]), /τελειώνει|Σήμερα/);
});
test("the template's values are short single lines and its button leads back to the same brief", () => {
  for (const r of [morning, evening, weekly(nums(), null)]) {
    const t = R.reportTemplate(r);
    assert.equal(t.params.length, 3); for (const p of t.params) assert.ok(p && !/[\n\t]| {2}/.test(p) && p.length < 250, p);
    assert.deepEqual(R.reportPayload(t.payload), { kind: r.kind, day: r.day });
  }
  assert.equal(R.reportPayload("report:all:2027-01-04"), null); assert.equal(R.reportPayload(undefined), null);
});

test("each brief goes out as text inside the 24 hours and as the template after them", async () => {
  const out = [], results = [], waits = [];
  const due = [{ send: "a", phone: "1", report: morning, hide: [], free: true, first: true }, { send: "b", phone: "2", report: morning, hide: [], free: false, first: false }, { send: "c", phone: "3", report: morning, hide: [], free: false, first: false }];
  const N = load("app/api/whatsapp/notify/route.ts", {
    "next/server": { NextResponse: { json: (x) => x } }, "@vercel/functions": { waitUntil: (p) => waits.push(p) },
    "@/lib/supabase": { sb: () => ({ rpc: async (n, a) => { if (n === "site_report_due") return { data: due }; if (n === "site_report_sent") results.push([a.p_id, a.p_status, a.p_via, a.p_wa_id]); return { data: [] }; } }) },
    "@/lib/wa/whatsapp": { waReady: true, sendText: async (to, t) => { out.push([to, "text", t]); return true; }, sendTemplate: async (to, name, lang, params, b) => { out.push([to, name, b[0].payload]); return to === "3" ? { error: "131042 payment", retry: false } : { id: "w2" }; } },
  });
  await N.POST(); await Promise.all(waits);
  assert.equal(out.length, 3); assert.match(out.find((o) => o[0] === "1")[2], /γράφοντάς μου/);
  assert.deepEqual(out.find((o) => o[0] === "2").slice(1), ["salon_report", "report:morning:2027-01-04"]);
  assert.deepEqual(results.sort(), [["a", "sent", "text", null], ["b", "sent", "template", "w2"], ["c", "failed", "template", null]]);
});
function fakeAI(script) {
  const asked = [];
  class Fake { beta = { messages: { create: async (q) => { asked.push(q); const [name, input] = script.shift() ?? []; const content = [name ? { type: "tool_use", id: "1", name, input } : { type: "text", text: "Εντάξει." }]; return { content, stop_reason: name ? "tool_use" : "end_turn", usage: {}, model: "x" }; } } }; }
  return { asked, Fake };
}
test("the chat sends a brief as written, and changes only the settings of the phone it talks to", async () => {
  const calls = [], db = { sb: () => ({ rpc: async (n, a) => { calls.push([n, a]); return { data: n === "site_report_read" ? { report: morning, hide: ["money"] } : { hide: ["team"], morning_at: "08:30" } }; } }) };
  const one = fakeAI([["brief", { kind: "morning", p_phone: "999" }]]);
  const A = load("lib/wa/assistant.ts", { "@anthropic-ai/sdk": { __esModule: true, default: one.Fake }, "@/lib/supabase": db });
  const r = await A.answer("306900000001", "Admin", [], "στείλε μου το πρωινό", null, Date.now() + 60000);
  assert.equal(r.reply, R.reportText(morning, ["money"])); assert.equal(one.asked.length, 1); assert.equal(calls[0][1].p_phone, "306900000001");
  calls.length = 0;
  const two = fakeAI([["brief_settings", { morning_at: "8:30", leave_out: ["money"], put_back: ["team"], phone: "999" }]]);
  const B = load("lib/wa/assistant.ts", { "@anthropic-ai/sdk": { __esModule: true, default: two.Fake }, "@/lib/supabase": db });
  await B.answer("306900000001", "Admin", [], "το πρωινό στις 8:30 χωρίς ποσά", null, Date.now() + 60000);
  assert.ok(calls.every(([n, a]) => n === "site_report_mine" && a.p_phone === "306900000001"));
  assert.deepEqual(calls.at(-1)[1].p_set.hide, ["money"]); assert.equal(calls.at(-1)[1].p_set.morning_at, "8:30");
});
test("a press on the brief's button reaches the webhook with its payload", () => {
  const W = load("lib/wa/whatsapp.ts", {}, { WHATSAPP_PHONE_NUMBER_ID: "9" });
  const [m] = W.parseWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { metadata: { phone_number_id: "9" }, messages: [{ id: "x", from: "1", type: "button", button: { text: "Λεπτομέρειες", payload: "report:morning:2027-01-04" } }] } }] }] });
  assert.equal(m.kind, "text"); assert.equal(m.payload, "report:morning:2027-01-04");
});
test("bookings without a phone are one line, not a warning each", () => {
  const r = { ...morning, data: { ...morning.data, checks: [{ k: "no_phone", at: "2027-01-04 10:00", n: 15 }], confirm: 0, waitlist: 0, chats: 0 } };
  const t = R.reportText(r);
  assert.match(t, /15 ραντεβού χωρίς τηλέφωνο/); assert.doesNotMatch(t, /undefined/);
  assert.equal(R.reportTemplate(r).params[2], "15 ραντεβού χωρίς τηλέφωνο");
});
