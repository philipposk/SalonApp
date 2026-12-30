const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file) {
  const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', js)(m, m.exports, require);
  return m.exports;
}
const { localText } = load('lib/i18n-local.ts');

test('the salon text says what it is, where, and that it books online, in both languages', () => {
  assert.match(localText.el.text('Emily'), /περιποίησης νυχιών στον Βύρωνα[\s\S]*online/);
  for (const v of Object.values(localText.el)) assert.doesNotMatch(typeof v === 'string' ? v : v('Emily', '', ''), /νυχάδικ/i);
  assert.match(localText.en.text('Emily'), /nail salon in Vyronas, Athens[\s\S]*booked online/);
});
