// Offline admin, storage and server-policy checks. No external API or database calls.
const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
function load(file, dependencies = {}) {
  const source = readFileSync(path.resolve(__dirname, "../src", file), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, name => dependencies[name] ?? require(name));
  return exports;
}
const grid = load("lib/hairGridSettings.ts");
const custom = load("lib/hairCustomCatalog.ts", { "./tryon": load("lib/tryon.ts") });
const cas = load("lib/updateSiteSettings.ts");
const defaults = { sizes: ["4x5"], defaultSize: "4x5" };
const legacy = { sizes: ["3x4"], defaultSize: "3x4" };
const two = { sizes: ["2x3", "3x4"], defaultSize: "2x3" };
test("absent layout defaults to 4×5; explicit legacy settings survive", () => {
  assert.deepEqual(grid.HAIR_GRID_SIZES, ["2x3", "3x3", "3x4", "4x5"]);
  assert.deepEqual(grid.parseHairGridSettings(legacy), legacy);
  assert.deepEqual(grid.parseHairGridSettings(undefined), defaults);
  assert.deepEqual(grid.parseHairGridSettings({ sizes: ["3x4", "2x3"], defaultSize: "2x3" }), two);
  for (const raw of [null, 1, [], {}, { sizes: [] }, { sizes: ["1x1"], defaultSize: "1x1" }, { sizes: ["2x3"], defaultSize: "3x4" }, { sizes: ["3x4", "3x4"], defaultSize: "3x4" }]) {
    assert.equal(grid.parseHairGridSettings(raw), null);
    assert.deepEqual(grid.normalizeHairGridSettings(raw), defaults);
  }
  assert.notStrictEqual(grid.normalizeHairGridSettings(), grid.normalizeHairGridSettings());
});
test("cannot remove last size; removing default reselects an enabled size", () => {
  assert.deepEqual(grid.toggleHairGridSize(defaults, "4x5"), defaults);
  assert.deepEqual(grid.toggleHairGridSize(two, "2x3"), legacy);
  assert.deepEqual(grid.toggleHairGridSize(two, "3x3"), { sizes: ["2x3","3x3","3x4"], defaultSize: "2x3" });
});
test("paid generation distinguishes absent policy from missing row, error, and explicitly corrupt policy", async () => {
  function readers(reply, clientDown = false) {
    const client = { from(table) {
      assert.equal(table, "site_settings");
      return { select: () => ({ eq: () => ({ async maybeSingle() { if (reply instanceof Error) throw reply; return reply; } }) }) };
    } };
    return load("lib/hairGridSettingsServer.ts", { "./supabase": { sb: () => clientDown ? null : client }, "./hairGridSettings": grid, "./hairCustomCatalog":custom });
  }
  for (const reply of [{ data: null }, { data: { data: null } }, { data: { data: [] } }, { error: "down" }, { data: {data: {hair_grid: null}} }, {data:{data:{hair_catalog:{items:[]}}}}, new Error("offline")]) {
    assert.equal(await readers(reply).getHairGridSettingsForGeneration(), null);
    assert.deepEqual(await readers(reply).getHairGridSettings(), defaults);
  }
  assert.equal(await readers({}, true).getHairGridSettingsForGeneration(), null);
  assert.deepEqual(await readers({data: {data: {}}}).getHairGridSettingsForGeneration(), defaults);
  assert.deepEqual(await readers({data: {data: {hair_grid: two}}}).getHairGridSettingsForGeneration(), two);
  const item={id:"bob"};
  assert.deepEqual(await readers({data:{data:{hair_grid:two,hair_catalog:{items:[item]}}}}).getHairStudioSettingsForGeneration(),
    {settings:two,catalog:[item],catalogConfigured:true,visitorCustom:true});
  assert.deepEqual(await readers({data:{data:{hair_grid:two}}}).getHairStudioSettingsForGeneration(),
    {settings:two,catalog:custom.defaultHairCatalog(),catalogConfigured:false,visitorCustom:true});
});
function db(initial = {}, race = null, denied = false) {
  let state = { data: initial, updated_at: "2026-01-01T00:00:00.000Z" }, reads = 0, writes = 0;
  const client = { from(table) {
    assert.equal(table, "site_settings");
    return {
      select: () => ({ eq: () => ({ single: async () => { reads++; return {data: structuredClone(state)}; } }) }),
      update(next) {
        const compare = (_key, stamp) => ({ select: () => ({ async maybeSingle() {
          if (race) { state = {data: race(state.data), updated_at: "2026-01-01T00:00:00.001Z"}; race = null; }
          if (denied) return { error: Error("permission denied") };
          if (stamp !== state.updated_at) return {data: null};
          writes++; state = next; return {data: {id: 1}};
        } }) });
        return {eq: () => ({eq: compare, is: compare})};
      },
    };
  }};
  return { client, state: () => state.data, counts: () => [reads, writes] };
}
test("CAS retries preserve concurrent unrelated settings; same-policy race and denied writes never overwrite", async () => {
  const base = { name: "Emily", email: "private@example.test" };
  const ctx = db(base, state => ({ ...state, home_fx: { marble: "enabled" } }));
  await cas.updateSiteSettings(ctx.client, latest => grid.mergeHairGridSettings(latest, undefined, two));
  assert.deepEqual(ctx.state(), { ...base, home_fx: { marble: "enabled" }, hair_grid: two });
  assert.deepEqual(ctx.counts(), [2,1]);
  const alt = { sizes: ["3x3"], defaultSize: "3x3" };
  const raced = db(base, state => ({...state, hair_grid: alt}));
  await assert.rejects(() => cas.updateSiteSettings(raced.client, latest => grid.mergeHairGridSettings(latest, undefined, two)), grid.HairGridSettingsConflict);
  assert.deepEqual(raced.state().hair_grid, alt);
  const denied = db(base, null, true);
  await assert.rejects(() => cas.updateSiteSettings(denied.client, latest => grid.mergeHairGridSettings(latest, undefined, two)), /permission denied/);
  assert.deepEqual(denied.state(), base);
});
function renderEditor(database, lang = "en") {
  let cursor; const hooks = [];
  const component = load("components/HairGridAdmin.tsx", { react: { useState(initial) {
    const i = cursor++;
    if (i >= hooks.length) hooks.push(typeof initial === "function" ? initial() : initial);
    return [hooks[i], next => { hooks[i] = typeof next === "function" ? next(hooks[i]) : next; }];
  }}, "./Lang": { useLang: () => lang }, "@/lib/hairGridSettings": grid, "@/lib/updateSiteSettings": cas, "@/lib/supabase": { sb: () => database.client } }).HairGridAdmin;
  return () => { cursor = 0; return component({initial: database.state().hair_grid}); };
}
function find(node, pred) {
  if (Array.isArray(node)) return node.flatMap(item => find(item, pred));
  if (!node?.props) return [];
  return [...(pred(node) ? [node] : []), ...find(node.props.children, pred)];
}
test("admin editor switches from fixed to visitor choice, saves default, and persists across reopen", async () => {
  const store = db({nails: "unchanged"}), draw = renderEditor(store);
  const inputs = () => find(draw(), n => n.type === "input");
  const buttons = () => find(draw(), n => n.type === "button");
  assert.deepEqual(inputs().map(n => [n.props.checked, !!n.props.disabled]), [[false,false],[false,false],[false,false],[true,true]]);
  assert.equal(find(draw(), n => n.type === "select").length, 0);
  assert.equal(buttons()[0].props.disabled, true);
  inputs()[0].props.onChange();
  find(draw(), n => n.type === "select")[0].props.onChange({target:{value:"2x3"}});
  buttons()[0].props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.state(), {nails: "unchanged", hair_grid: {sizes: ["2x3","4x5"], defaultSize:"2x3"}});
  assert.equal(find(draw(), n => n.props.role === "status")[0].props.children, "Grid saved.");
  const reOpen = renderEditor(store, "el")();
  assert.equal(find(reOpen, n => n.type === "select")[0].props.value, "2x3");
  assert.equal(find(reOpen, n => n.type === "h3")[0].props.children, "Πλέγμα κουρεμάτων");
});
