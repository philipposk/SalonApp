import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import ts from "typescript";
import { runInNewContext } from "node:vm";

function load(path, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL("../src/lib/" + path + ".ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: (id) => imports[id], console });
  return exports;
}

const i18n = load("i18n");
const { visitorDict, greekAddress, salonAboutText } = i18n;
const { tryOnDict } = load("tryonText", { "./i18n": i18n });
const { visitorClubDict } = load("i18n-club");
const { hairLivePreviewEnabled } = load("types");
assert.equal(greekAddress(undefined), "singular");
assert.equal(greekAddress("plural"), "plural");
assert.equal(greekAddress("invalid"), "singular");
assert.equal(visitorDict("el").home.book, "Κλείσε ραντεβού");
assert.equal(visitorDict("el", "plural").home.book, "Κλείστε ραντεβού");
assert.equal(visitorDict("el", "plural").book.whatTitle, "Τι θα θέλατε;");
assert.equal(visitorDict("el").book.whatTitle, "Τι θα ήθελες;");
assert.equal(tryOnDict("el").love("Κλασικό κόκκινο"), "Σου άρεσε το Κλασικό κόκκινο;");
assert.equal(tryOnDict("el", "plural").love("Κλασικό κόκκινο"), "Σας άρεσε το Κλασικό κόκκινο;");
assert.equal(visitorClubDict("el").giftBook, "Κλείσε ραντεβού");
assert.equal(visitorClubDict("el", "plural").giftBook, "Κλείστε ραντεβού");
assert.equal(visitorDict("en"), visitorDict("en", "plural"));
assert.equal(tryOnDict("en"), tryOnDict("en", "plural"));
assert.equal(visitorClubDict("en"), visitorClubDict("en", "plural"));
assert.equal(hairLivePreviewEnabled(undefined), false);
assert.equal(hairLivePreviewEnabled({ hair_live_preview: "true" }), false);
assert.equal(hairLivePreviewEnabled({ hair_live_preview: true }), true);
const legacyEnglish = { about: "A calm, bright little studio for hands and feet." };
const greekDefault = visitorDict("el").home.aboutText;
assert.equal(salonAboutText("el", legacyEnglish), greekDefault);
assert.equal(salonAboutText("en", legacyEnglish), visitorDict("en").home.aboutText);
assert.equal(salonAboutText("el", { about: "Καλώς ήρθες στο χώρο μας, The Loft!" }), "Καλώς ήρθες στο χώρο μας, The Loft!");
assert.equal(salonAboutText("el", { about: "Ελληνικό κείμενο", about_el: " " }), greekDefault);
assert.equal(salonAboutText("el", { about_en: "English only" }), greekDefault);
assert.equal(salonAboutText("en", { about_el: "Μόνο ελληνικά", about_en: " English copy " }), "English copy");
assert.equal(salonAboutText("el", { ...legacyEnglish, greek_address: "plural" }), visitorDict("el", "plural").home.aboutText);
console.log("Visitor tone, English invariance, contact with unknown settings, and safe live hair default passed.");
