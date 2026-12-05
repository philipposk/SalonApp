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
const { nailBookingNote, nailBookingHref } = load("tryOnBooking.ts", {
  "./tryon": load("tryon.ts"), "./tryonText": load("tryonText.ts", { "./i18n": load("i18n.ts") }),
});
const look = {design:"custom-859bd2", shape:"almond", length:"long", art:"lines", charm:"gems", artColour:"white", accent:true};
test("custom nail colour preserves the exact shade, shape, length, art, charm and accent in booking", () => {
  const href = new URL(nailBookingHref("acrylic-nails", look), "https://salon.example");
  assert.equal(href.searchParams.get("service"), "acrylic-nails");
  const id = href.searchParams.get("nailLook"), note = nailBookingNote(id, "en");
  for (const token of ["#859BD2","Shape:", "Length:", "Art:", "Charm:", "ring finger"]) assert.ok(note.includes(token), token);
  assert.match(nailBookingNote(id,"el"), /Δικό σου χρώμα #859BD2/);
});
test("presets still work; reject invalid or injected custom shade IDs", () => {
  const make = d => nailBookingNote(d+".natural.natural.none.none.white.all","en");
  assert.match(make("classic-red"), /Classic red/i);
  for (const d of ["custom-abc","custom-zzzzzz","custom-ffffff0","custom-red","custom-fff<script>"]) assert.equal(make(d),"");
});
test("relief options preserve the selected design in editable Greek and English booking notes", () => {
  for (const [charm,en,el] of [
    ["bows","Raised bows","Ανάγλυφοι φιόγκοι"],
    ["raised-flower","Raised pink flowers","Ανάγλυφα ροζ λουλούδια"],
    ["lilac-flower","Raised lilac flowers","Ανάγλυφα λιλά λουλούδια"],
    ["shell","Shell ridges","Ανάγλυφο κοχύλι"],
  ]) {
    const id=new URL(nailBookingHref("acrylic-nails",{...look,charm}),"https://salon.example").searchParams.get("nailLook");
    assert.ok(nailBookingNote(id,"en").includes(en),charm);
    assert.ok(nailBookingNote(id,"el").includes(el),charm);
  }
  assert.equal(nailBookingNote("classic-red.almond.long.none.<svg>.white.all","en"),"");
});
