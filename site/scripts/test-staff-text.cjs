const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const source = readFileSync(path.resolve(__dirname, "../src/lib/staff-title.ts"), "utf8");
const exported = {};
new Function("exports", "require", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exported, require);
const { staffText } = exported;

test("known profile text follows the visitor's language from either stored language", () => {
  const english = "Emily opened the studio to create a place where every detail matters. She loves clean Russian manicures and soft, natural shapes.";
  const greek = staffText(english, "el");
  assert.match(greek, /^Η Emily άνοιξε/);
  assert.equal(staffText(greek, "en"), english);
  assert.equal(staffText("Russian manicure", "el"), "Ρωσικό μανικιούρ");
});

test("text the salon writes itself is never changed", () => {
  for (const lang of ["el", "en"]) for (const text of ["", "Κάτι δικό μας", "My own words"]) assert.equal(staffText(text, lang), text);
});
