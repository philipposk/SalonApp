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
const { hoursLine, localText } = load('lib/i18n-local.ts');
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const long = { open: '09:00', close: '21:00' }, short = { open: '09:00', close: '17:00' };

test('days with the same hours are joined, and closed days are said', () => {
  assert.equal(hoursLine([null, long, long, long, long, long, short], days, 'Closed'), 'Mon-Fri 09:00-21:00, Sat 09:00-17:00, Sun Closed');
  assert.equal(hoursLine([null, null, long, null, long, long, long], days, 'Closed'), 'Mon Closed, Tue 09:00-21:00, Wed Closed, Thu-Sat 09:00-21:00, Sun Closed');
});
test('the salon text says what it is, where, and that it books online, in both languages', () => {
  assert.match(localText.el.text('Emily'), /νυχάδικο στον Βύρωνα[\s\S]*online/);
  assert.match(localText.en.text('Emily'), /nail salon in Vyronas, Athens[\s\S]*booked online/);
});
