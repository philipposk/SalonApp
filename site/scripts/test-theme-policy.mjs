import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { themeSetup, themeOffer, themeBootScript, themeSheet, themes } from "../src/lib/themes.ts";

function boot(setup, saved) {
  let result;
  runInNewContext(themeBootScript(setup), {
    localStorage: { getItem: () => saved },
    document: { documentElement: { setAttribute: (key, value) => {
      assert.equal(key, "data-theme");
      result = value;
    } } },
  });
  return result;
}

const admin = { light: "rose-gold", dark: "midnight" };
const closed = themeSetup({ ...admin, allow_all: false });
const disabled = themeOffer(closed);
assert.equal(disabled.allowAll, false);
for (const preference of ["mode:dark", "dark", "midnight", "bordeaux", "black-burgundy"]) {
  assert.deepEqual(disabled.choices[preference], { choice: "mode:dark", id: "midnight" });
  assert.equal(boot(closed, preference), "midnight");
}
assert.deepEqual(disabled.choices["marble"], { choice: "mode:light", id: "rose-gold" });
assert.equal(boot(closed, "marble"), "rose-gold");
for (const preference of [null, "auto", "deleted", "constructor", "__proto__"]) {
  assert.equal(boot(closed, preference), undefined);
}
const open = themeSetup({ ...admin, allow_all: true });
assert.equal(themeOffer(open).allowAll, true);
assert.equal(boot(open, "black-burgundy"), "black-burgundy");
assert.equal(boot(open, "mode:dark"), "midnight");
assert.equal(boot(open, "mode:light"), "rose-gold");
assert.match(themeSheet(open), /prefers-color-scheme:dark/);

const noDark = themeSetup({ light: "rose-gold", dark: "", allow_all: false });
assert.equal(noDark.dark.id, "rose-gold");
assert.equal(boot(noDark, "bordeaux"), "rose-gold");
assert.equal(boot(noDark, "mode:dark"), "rose-gold");
assert.doesNotMatch(themeSheet(noDark), /prefers-color-scheme:dark/);

assert.equal(themeSetup({ dark: "bordeaux" }).dark.id, "black-burgundy");
assert.equal(themeSetup({ dark: "bordeaux", dark_default_version: 2 }).dark.id, "bordeaux");
const bordeaux = themes.find(theme => theme.id === "bordeaux");
assert.equal(themeSetup({ dark: "bordeaux", custom: [{ ...bordeaux, name: "Custom burgundy" }] }).dark.name, "Custom burgundy");
assert.equal(themeSetup({}, "midnight").dark.id, "midnight");
console.log("Theme policy: exact defaults, toggle modes, legacy choices, opt-in palettes, no-dark and first paint verified.");
