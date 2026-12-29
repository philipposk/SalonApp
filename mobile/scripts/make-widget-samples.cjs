// Writes the pretend answers the widget tests and pictures use, with the website's own code (site/src/lib/widgets.ts).
// Run after changing that file: node scripts/make-widget-samples.cjs
const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const ts = require(path.join(root, "site/node_modules/typescript"));
function load(file, deps = {}) {
  const code = ts.transpileModule(readFileSync(path.join(root, "site/src/lib", file), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("exports", "require", code)(module.exports, (n) => deps[n] ?? require(n));
  return module.exports;
}
const { adminCards, clientCard } = load("widgets.ts", { "./slots": load("slots.ts") });
const at = (t) => Date.parse(`2027-01-05T${t}:00+02:00`) / 1000;
const next = [["11:30", "Στέλλα", "Ημιμόνιμο", "Άννα"], ["11:45", "Νίκη", "Spa πεντικιούρ", "Μαρία"], ["12:15", "Ντίνα", "Gel, French", "Ελένη"], ["13:00", "Ειρήνη", "Μανικιούρ", "Κατερίνα"], ["14:00", "Πέρλα", "Αφαίρεση, ημιμόνιμο", "Σοφία"], ["15:30", "Στέλλα", "Nail art", "Δήμητρα"], ["16:00", "Φωτεινή", "Ημιμόνιμο", "Ιωάννα"], ["17:15", "Νίκη", "Μανικιούρ", "Βάσω"], ["18:00", "Ντίνα", "Ημιμόνιμο", "Ρένα"], ["19:30", "Πέρλα", "Spa πεντικιούρ", "Όλγα"]]
  .map(([time, staff, what, client]) => ({ at: at(time), time, staff, what, client }));
const data = {
  now: at("11:10"), midnight: at("23:59") + 60, today: "2027-01-05", day: "2027-01-05", open: true, lang: "el", n: 18, next,
  team: [["Στέλλα", 4, [["13:00", "15:30"]]], ["Ντίνα", 3, [["14:00", "18:00"]]], ["Νίκη", 4, []], ["Ειρήνη", 3, [["15:00", "17:00"]]], ["Πέρλα", 4, []], ["Φωτεινή", 0, [["09:00", "21:00"]]]].map(([name, n, free]) => ({ name, n, free })),
  week: [18, 14, 21, 25, 23, 0, 9].map((n, i) => ({ day: `2027-01-${String(5 + i).padStart(2, "0")}`, n, open: i !== 5 })),
  visits: [64, 80, 71, 95, 60, 88, 42].map((n, i) => ({ day: i < 2 ? `2026-12-${30 + i}` : `2027-01-0${i - 1}`, n })),
  check: 2, confirm: 3, waitlist: 1, chats: 1, orders: 1, new: 6, new7: 38, value: 620, value7: 3480,
};
const visit = (starts_at, services, staff_name) => ({ id: starts_at, starts_at, status: "confirmed", services, staff_name });
const client = clientCard([visit("2027-01-07T15:30:00Z", "Ημιμόνιμο μανικιούρ", "Στέλλα"), visit("2027-01-28T15:30:00Z", "Spa πεντικιούρ", "Νίκη")], "el", at("11:10") * 1000);
const out = JSON.stringify({ now: data.now, admin: adminCards(data), quiet: adminCards({ ...data, next: next.map(({ client: _, ...x }) => x), value: undefined, value7: undefined, check: 0, confirm: 0, waitlist: 0, chats: 0, orders: 0 }), client }, null, 1);
writeFileSync(path.join(root, "mobile/scripts/widget-samples.json"), `${out}\n`);
