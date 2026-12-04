// Offline homepage-gallery tests; runs from site/. No Supabase connection or public writes.
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(file, dependencies = {}) {
  const source = readFileSync(path.resolve(__dirname, "../src", file), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const exports = {};
  new Function("exports", "require", "process", code)(exports, (name) => dependencies[name] ?? require(name), {
    env: { NEXT_PUBLIC_SUPABASE_URL: "https://salon.example.test" }, cwd: () => path.resolve(__dirname, ".."),
  });
  return exports;
}
const policy = load("components/immersive/workMedia.ts");
const { homeGalleryItems, homeGalleryDelta, homeGalleryLayout, readHomeGalleryRow } = load("lib/homeGallery.ts", { "@/components/immersive/workMedia": policy });
const { updateSiteSettings, SettingsConflict } = load("lib/updateSiteSettings.ts");
const { homeGalleryDefaults, salonWorkPhotos } = load("lib/photos.ts");
const actualHair = "/salon/more/work-DIMYp25szuk-1.jpg";
const linkedHair = "/salon/work-Dc_qY-rjLRN.jpg";
const uploaded = "https://salon.example.test/storage/v1/object/public/salon-media/admin-id/new.jpg";
const legacyNails = { src: "/salon/work-DfxXqR_x5U5.jpg", by: "Artist", slug: "artist" };

test("the verified archive and owner-linked hair photos appear only in the home hair category", () => {
  const galleries = homeGalleryDefaults([]);
  assert.deepEqual(galleries.hair.map(({src}) => src).slice(-2), [actualHair, linkedHair]);
  assert.ok(existsSync(path.resolve(__dirname, "..", "public", actualHair.slice(1))));
  assert.ok(existsSync(path.resolve(__dirname, "..", "public", linkedHair.slice(1))));
  assert.ok(galleries.nails.length > 10);
  assert.ok(!galleries.nails.some(({ src }) => [actualHair, linkedHair].includes(src)));
  assert.ok(salonWorkPhotos([]).some(({ src }) => src === actualHair), "About gallery unchanged");
});

test("unconfigured hair follows nails while explicit gallery layouts remain independent", () => {
  const legacyNailLayout = homeGalleryLayout(null, "grid");
  assert.equal(legacyNailLayout, "grid");
  assert.equal(homeGalleryLayout(null, legacyNailLayout), "grid");
  assert.equal(homeGalleryLayout("filmstrip", legacyNailLayout), "filmstrip");
  assert.equal(homeGalleryLayout("wheel", legacyNailLayout), "wheel");
  assert.equal(homeGalleryLayout(), "wheel");
  assert.equal(homeGalleryLayout("invalid"), "wheel");
});

test("published upload leads; detach removes a single inherited item without changing source attribution", () => {
  const base = [{ src: actualHair, by: null, slug: null }, legacyNails];
  const row = { added: [uploaded, uploaded, "javascript:invalid"], hidden: [actualHair] };
  assert.deepEqual(homeGalleryItems(base, row), [{ src: uploaded, by: null, slug: null }, legacyNails]);
  assert.deepEqual(homeGalleryDelta(base, [uploaded, legacyNails.src], []), { added: [uploaded], hidden: [actualHair] });
  assert.deepEqual(homeGalleryDelta(base, [legacyNails.src, actualHair], [actualHair]), { added: [], hidden: [] });
  assert.deepEqual(homeGalleryDelta(base, [legacyNails.src, "https://unrelated.example.test/photo.jpg"], []), { added: [], hidden: [actualHair] });
});

test("saved gallery state independently controls visibility and safe media; legacy is unchanged", () => {
  const data = { home_galleries: { hair: { visible: false, layout: "grid", added: [uploaded, "https://not-salon.test/image.png"], revision: 1 } } };
  assert.deepEqual(readHomeGalleryRow(data, "hair"), { kind: "hair", visible: false, layout: "grid", added: [uploaded], hidden: [], revision: 1 });
  assert.deepEqual(readHomeGalleryRow(data, "nails"), { kind: "nails", visible: true, layout: null, added: [], hidden: [], revision: 0 });
});

function fakeSettings(data) {
  let state = { data, updated_at: "2026-12-01T10:00:00.001Z" };
  let races = [];
  return {
    race: (mutate) => { races.push(mutate); },
    data: () => state.data,
    client: { from(table) {
      assert.equal(table, "site_settings");
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: structuredClone(state) }) }) }),
        update(next) {
          const compare = (_key, stamp) => ({ select: () => ({ async maybeSingle() {
            const race = races.shift();
            if (race) state = { data: race(state.data), updated_at: "2026-12-01T10:01:00.001Z" };
            if (stamp !== state.updated_at) return { data: null };
            state = next;
            return { data: { id: 1 } };
          } }) });
          return { eq: () => ({ eq: compare, is: compare }) };
        },
      };
    } },
  };
}

test("shared settings CAS retries unrelated changes without losing either gallery or theme", async () => {
  const f = fakeSettings({ themes: { dark: "bordeaux" }, home_galleries: { nails: { visible: true, revision: 3 } } });
  f.race((s) => ({ ...s, themes: { dark: "black-burgundy" }, home_galleries: { nails: { visible: false, revision: 4 } } }));
  await updateSiteSettings(f.client, (s) => ({ ...s, home_galleries: { ...s.home_galleries, hair: { visible: false, revision: 1 } } }));
  assert.deepEqual(f.data(), { themes: { dark: "black-burgundy" }, home_galleries: { nails: { visible: false, revision: 4 }, hair: { visible: false, revision: 1 } } });
});

test("a stale edit of the same gallery cannot overwrite a more recent revision", async () => {
  const f = fakeSettings({ home_galleries: { hair: { visible: true, revision: 1 } } });
  f.race(() => ({ home_galleries: { hair: { visible: false, revision: 2 } } }));
  await assert.rejects(updateSiteSettings(f.client, (s) => {
    if (readHomeGalleryRow(s, "hair").revision !== 1) throw new SettingsConflict();
    return { home_galleries: { hair: { visible: true, revision: 2 } } };
  }), SettingsConflict);
  assert.equal(f.data().home_galleries.hair.visible, false);
});
