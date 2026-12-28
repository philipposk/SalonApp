const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const lib = path.join(__dirname, "../src/lib"), cache = {};
function load(name) {
  if (cache[name]) return cache[name];
  const m = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(path.join(lib, `${name}.ts`), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function("exports", "module", "require", js)(m.exports, m, (p) => load(p.replace("./", "").replace("@/lib/", "")));
  return (cache[name] = m.exports);
}
const { errorKind, cleanErrorKind } = load("errorKind");
const { bookingsByDay, checkFlags, closedDaysWithBookings } = load("closedDays");

test("errors from Instagram's own scripts and add-ons are not reported", () => {
  assert.equal(errorKind(new Error("Java object is gone")), "");
  assert.equal(errorKind("Script error."), "");
  assert.equal(errorKind(new TypeError("x"), { file: "chrome-extension://abc/a.js", origin: "https://emilynailbar.gr" }), "");
});
test("our own errors keep a fixed kind and never the raw text", () => {
  assert.equal(errorKind(new TypeError("phone 6912345678 failed"), { file: "https://emilynailbar.gr/_next/a.js", origin: "https://emilynailbar.gr" }), "script:TypeError");
  assert.equal(errorKind(new Error("Minified React error #423; visit"), { crashed: true }), "crash:React423");
  const chunk = new Error("Loading chunk 2972 failed."); chunk.name = "ChunkLoadError";
  assert.equal(errorKind(chunk, { crashed: true }), "load");
  for (const k of ["script:TypeError", "crash:React423", "load"]) assert.equal(cleanErrorKind(k), k);
  for (const k of ["maria@example.com", "script:6912345678", "script:a b", 5, null]) assert.equal(cleanErrorKind(k), "");
});
const hours = [null, ...Array(6).fill({ open: "09:00", close: "21:00" })];
const at = (starts_at) => ({ starts_at });
test("only closed days with bookings are listed, by Athens day", () => {
  const rows = [at("2027-01-07T08:00:00Z"), at("2027-01-05T22:30:00Z"), at("2027-01-05T08:00:00Z")]; // the second is Jan 6 in Athens
  assert.deepEqual([...bookingsByDay(rows).keys()].sort(), ["2027-01-05", "2027-01-06", "2027-01-07"]);
  const cfg = { fully_booked: true, open_days: ["2027-01-05"] };
  assert.deepEqual(closedDaysWithBookings(rows, cfg, hours).map(([d]) => d), ["2027-01-06", "2027-01-07"]);
  assert.deepEqual(closedDaysWithBookings(rows, { ...cfg, fully_booked: false }, hours), []);
});
test("a booking the salon confirmed for a closed day stops asking for attention", () => {
  const row = { ...at("2027-01-07T08:00:00Z"), flags: ["new_client"] }, cfg = { fully_booked: true, open_days: [] };
  assert.equal(closedDaysWithBookings([row], cfg, hours).length, 1);
  assert.equal(closedDaysWithBookings([{ ...row, flags: ["new_client", "closed_ok"] }], cfg, hours).length, 0);
  assert.deepEqual(checkFlags(["new_client", "closed_ok"]), ["new_client"]);
});
test("a weekday the salon is closed counts as closed even when every day is open", () => {
  assert.deepEqual(closedDaysWithBookings([at("2027-01-10T10:00:00Z")], { fully_booked: false, open_days: [] }, hours).map(([d]) => d), ["2027-01-10"]);
});
