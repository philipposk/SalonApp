const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const lib = path.join(__dirname, "../src/lib"), read = (f) => fs.readFileSync(path.join(lib, f), "utf8");
function load(file, env = {}, globals = {}) {
  const m = { exports: {} };
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("exports", "module", "require", "process", "fetch", js)(m.exports, m, (p) => p === "@/lib/services" ? { report() {} } : p.startsWith("node:") ? require(p) : load(path.join(path.dirname(file), p + ".ts"), env), { env }, globals.fetch);
  return m.exports;
}
const B = load("wa/bookingMessages.ts");
const ENV = { WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "p1", WHATSAPP_APP_SECRET: "s" };
const key = "00000000000000000000000000000abc" + "f".repeat(32);

test("the link in a message opens the right booking, and nothing else does", () => {
  assert.deepEqual(B.manageKey(key), { id: "00000000-0000-0000-0000-000000000abc", token: "f".repeat(32) });
  for (const k of ["", key.slice(1), key + "a", "../admin", key.replace("a", "&")]) assert.equal(B.manageKey(k), null, k);
});
test("each message fits its template exactly", async () => {
  const { TEMPLATES } = await import("./wa-templates.mjs");
  const sql = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/20261229210000_site_wa_booking_messages.sql"), "utf8");
  const names = new Set([...sql.matchAll(/'(booking_[a-z]+)'/g)].map((m) => m[1]).filter((n) => n !== "booking_id"));
  assert.equal(names.size, 4);
  for (const template of names) for (const lang of ["el", "en"]) {
    const t = TEMPLATES.find((x) => x.name === template && x.language === lang); assert.ok(t, template + lang);
    const [, language, params, buttons] = B.templateArgs({ template, lang, params: ["a", "b", "c"], key });
    const body = t.components[0], vars = new Set(body.text.match(/\{\{\d\}\}/g));
    assert.equal(language, lang); assert.equal(params.length, vars.size); assert.equal(body.example.body_text[0].length, vars.size);
    assert.equal(buttons.length, t.components[1].buttons.filter((b) => b.url.includes("{{1}}")).length);
    assert.doesNotMatch(body.text, /^\{\{|\}\}$/); // Meta refuses a text that starts or ends with a value
    for (const b of t.components[1].buttons) assert.ok(b.text.length <= 25);
  }
});
test("a template is sent with clean values, and errors say whether to try again", async () => {
  let sent, reply = { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) };
  const W = load("wa/whatsapp.ts", ENV, { fetch: async (u, o) => { sent = JSON.parse(o.body); if (reply instanceof Error) throw reply; return reply; } });
  assert.deepEqual(await W.sendTemplate("306900000000", "x", "el", ["a\n b", ""], [{ type: "url", suffix: key }]), { id: "wamid.1" });
  assert.deepEqual(sent.template.components[0].parameters.map((p) => p.text), ["a b", "-"]);
  assert.equal(sent.template.components[1].parameters[0].text, key);
  const refuse = (status, code) => { reply = { ok: false, status, json: async () => ({ error: { code, message: "m" } }) }; return W.sendTemplate("3", "x", "el", []); };
  assert.equal((await refuse(400, 130429)).retry, true); assert.equal((await refuse(400, 131042)).retry, false); assert.equal((await refuse(404, 132001)).retry, false);
  reply = new Error("timeout"); assert.equal((await W.sendTemplate("3", "x", "el", [])).retry, false); // it may have gone out
});
test("delivery reports are read for this number only", () => {
  const W = load("wa/whatsapp.ts", ENV);
  const body = (id) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { metadata: { phone_number_id: id }, statuses: [{ id: "w", status: "failed", errors: [{ code: 131026, title: "Undeliverable" }] }, { id: "v", status: "read" }, { id: "u", status: "deleted" }] } }] }] });
  assert.deepEqual(W.parseStatuses(body("p1")), [{ id: "w", status: "failed", error: "131026 Undeliverable" }, { id: "v", status: "read" }]);
  assert.deepEqual(W.parseStatuses(body("other")), []); assert.deepEqual(W.parseStatuses(null), []);
});
