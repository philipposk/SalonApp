const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const lib = path.join(__dirname, "../src/lib"), read = (f) => fs.readFileSync(path.join(lib, f), "utf8");
function load(file, mocks = {}) {
  const m = { exports: {} };
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("exports", "module", "require", "process", js)(m.exports, m, (p) => mocks[p] ?? load(path.join(path.dirname(file), p + ".ts"), mocks), { env: { TRYON_SECRET: "s" } });
  return m.exports;
}
const T = load("wa/clientText.ts");

test("only a plain yes or no confirms or refuses", () => {
  for (const s of ["ναι", "Ναι!", "ΝΑΙ", "yes please", "nai"]) assert.equal(T.yesNo(s), true, s);
  for (const s of ["όχι", "Οχι.", "no thanks"]) assert.equal(T.yesNo(s), false, s);
  for (const s of ["ok", "👍", "ναι αλλά στις 5", "no idea", "ναι και μία για τη μαμά μου"]) assert.equal(T.yesNo(s), null, s);
});
test("Greek unless the client writes English", () => {
  assert.equal(T.langOf("thelo rantevou avrio"), "el");
  assert.equal(T.langOf("Can I book for tomorrow?"), "en");
  assert.equal(T.langOf("ok", ["Hello, what are your prices"]), "en");
  assert.equal(T.langOf("", []), "el");
});
test("the first message says it is an AI, in both languages", () => {
  assert.match(T.intro("el"), /AI/); assert.match(T.intro("en"), /AI assistant/); assert.match(T.intro("el"), /άνθρωπο/);
});
test("success is claimed only when the database did it", () => {
  assert.match(T.outcomeText({ done: true, kind: "book", when: "x", services: "y", with: "z" }, "el"), /έκλεισε/);
  for (const error of ["slot_taken", "too_many", "not_found", "need_code", "nothing_waiting", undefined]) assert.doesNotMatch(T.outcomeText({ done: false, error }, "el"), /✓/);
  assert.doesNotMatch(T.outcomeText(null, "en"), /✓/);
});
test("the WhatsApp buttons follow the admin's switch", () => {
  const { waHref } = load("waLink.ts");
  assert.equal(waHref({}, "el", "302130990353"), null);
  assert.equal(waHref({ whatsapp: { clients: false } }, "el", "302130990353"), null);
  assert.equal(waHref({ whatsapp: { clients: true } }, "el", ""), null);
  assert.match(waHref({ whatsapp: { clients: true } }, "el", "302130990353"), /^https:\/\/wa\.me\/302130990353\?text=/);
});
test("the clients' assistant can call only its own database functions", () => {
  const calls = [...(read("wa/client.ts") + read("wa/clientChat.ts")).matchAll(/\.rpc\(\s*"(\w+)"/g)].map((m) => m[1]);
  assert.ok(calls.length >= 8);
  for (const c of calls) assert.match(c, /^site_wa_client_/);
  assert.doesNotMatch(read("wa/client.ts") + read("wa/clientChat.ts"), /from "\.\/assistant"|\.from\("/);
});
test("the phone number never comes from the model", async () => {
  const seen = [];
  const script = [[{ type: "tool_use", id: "1", name: "my_bookings", input: { p_phone: "306900000099", phone: "306900000099" } }, { type: "tool_use", id: "2", name: "stats", input: {} }], [{ type: "text", text: "ok" }]];
  class Fake { beta = { messages: { create: async () => { const content = script.shift(); return { content, stop_reason: content[0].type === "tool_use" ? "tool_use" : "end_turn", usage: {}, model: "x" }; } } }; }
  const { answerClient } = load("wa/client.ts", { "@anthropic-ai/sdk": { __esModule: true, default: Fake }, "@/lib/supabase": { sb: () => ({ rpc: async (n, a) => { seen.push([n, a.p_phone]); return { data: {} }; } }) } });
  const r = await answerClient({ phone: "306900000002", salon: {}, history: [], message: "hi", waiting: null, deadline: Date.now() + 60000 });
  assert.equal(r.reply, "ok");
  assert.deepEqual(seen, [["site_wa_client_tool", "306900000002"]]); // and the made-up "stats" tool reached nothing
});
test("a reply that sounds done, or slips into another alphabet, is sent back once", async () => {
  const asked = [];
  const script = ["Έγινε, Δευτέρα στις 11:00. Πες μου όνομα και επώνυμο.", "Δευτέρα στις 11:00 είναι ελεύθερα. Σε ποιο όνομα;"];
  class Fake { beta = { messages: { create: async (q) => { asked.push(JSON.stringify(q.messages.at(-1).content)); return { content: [{ type: "text", text: script.shift() }], stop_reason: "end_turn", usage: {}, model: "x" }; } } }; }
  const C = load("wa/client.ts", { "@anthropic-ai/sdk": { __esModule: true, default: Fake }, "@/lib/supabase": { sb: () => null } });
  const r = await C.answerClient({ phone: "306900000002", salon: {}, history: [], message: "Δευτέρα στις 11", waiting: null, deadline: Date.now() + 60000 });
  assert.equal(r.reply, "Δευτέρα στις 11:00 είναι ελεύθερα. Σε ποιο όνομα;");
  assert.match(asked[1], /Check before sending/);
  for (const t of ["Τέλεια! Έγινε.", "Το ραντεβού σου κλείστηκε", "Your appointment is booked", "You’re all set"]) assert.ok(C.soundsDone(t), t);
  for (const t of ["Monday is fully booked, how about Tuesday?", "Λυπάμαι για αυτό που έγινε.", "Να το κλείσω;"]) assert.ok(!C.soundsDone(t), t);
  assert.deepEqual(C.uncheckedTimes("Δευτέρα στις 11:00 με 17€. Ανοίγουμε 9:00.", ['{"open":"09:00"}']), ["11:00"]);
  assert.ok(C.strayAlphabet("του салона", "γεια")); assert.ok(!C.strayAlphabet("салон", "привет"));
});
