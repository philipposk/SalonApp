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
const { hairBookingNote } = load("tryOnBooking.ts", {
  "./tryon": load("tryon.ts"),
  "./tryonText": load("tryonText.ts", { "./i18n": load("i18n.ts") }),
});

test("hair note uses localized preset names and the intended service", () => {
  assert.equal(hairBookingNote("bob", "haircut", "en"), "Hair try-on look: Sleek bob");
  assert.equal(hairBookingNote("bob", "haircut", "el"), "Στυλ από τη δοκιμή μαλλιών: Ίσιο καρέ");
  assert.match(hairBookingNote("bridal-half-up.silver", "coiffure", "el"), /Νυφικό μισό πιάσιμο/);
  assert.match(hairBookingNote("low-fade", "haircut", "el"), /Χαμηλό σβήσιμο/);
  assert.match(hairBookingNote("classic-taper", "haircut", "en"), /Classic taper/);
  assert.equal(hairBookingNote("updo", "coiffure", "en"), "Hair try-on look: Event updo");
  assert.equal(hairBookingNote("french-bob", "haircut", "en"), "Hair try-on look: French bob");
});

test("photo URLs and arbitrary text, colours and incompatible services never populate the note", () => {
  for (const [look, service] of [[null, "haircut"], ["not-a-look", "haircut"], ["<script>", "haircut"], ["https://example.com/photo", "haircut"], ["balayage", "haircut"], ["bob", "manicure"], ["bob", "coiffure"], ["bob", null]]) {
    assert.equal(hairBookingNote(look, service, "en"), "");
  }
});

test("hair note adds only an approved colour to a valid cut", () => {
  assert.equal(hairBookingNote("french-bob.copper", "haircut", "en"), "Hair try-on look: French bob · Colour: Copper");
  assert.match(hairBookingNote("bob.burgundy", "haircut", "el"), /Χρώμα: Βυσσινί$/);
  for (const id of ["bob.", "bob.any", "bob.copper.", "bob.https://example.com/a"]) assert.equal(hairBookingNote(id, "haircut", "en"), "");
});

test("arbitrary valid sRGB is carried through a URL in either language without accepting free text", () => {
  const encoded = new URLSearchParams({ hairLook: "french-bob.#c0c0c0" });
  const look = new URLSearchParams(encoded.toString()).get("hairLook");
  assert.match(hairBookingNote(look, "haircut", "en"), /Colour: #C0C0C0$/);
  assert.match(hairBookingNote(look, "haircut", "el"), /Χρώμα: #C0C0C0$/);
  for (const bad of ["#fff", "C0C0C0", "#12345678", "#123456\n"])
    assert.equal(hairBookingNote("bob." + bad, "haircut", "en"), "");
});
