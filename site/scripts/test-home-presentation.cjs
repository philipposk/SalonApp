// Offline homepage presentation tests; no Supabase or production writes.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(file, dependencies = {}, appended = "") {
  const source = readFileSync(path.resolve(__dirname, "../src", file), "utf8") + "\n" + appended;
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, (name) => dependencies[name] ?? require(name));
  return exports;
}

const defaults = { layout: "sandwich", top: "hair", hairSize: "small", nailsSize: "normal", hairRotation: "video-slow", nailsRotation: "normal" };
const changed = { layout: "below", top: "nails", hairSize: "large", nailsSize: "small", hairRotation: "off", nailsRotation: "fast" };
const presentation = load("lib/homePresentation.ts");
const { readHomePresentation, sameHomePresentation } = presentation;
const cas = load("lib/updateSiteSettings.ts");

test("missing and legacy settings use Hair above booking, with a smaller Hair gallery", () => {
  for (const home_presentation of [undefined, null, false, 5, "below", []]) {
    assert.deepEqual(readHomePresentation({ home_presentation }), defaults);
  }
  assert.notStrictEqual(readHomePresentation({}), readHomePresentation({}));
});

test("valid fields round-trip independently; invalid settings never become presentation options", () => {
  assert.deepEqual(readHomePresentation({ home_presentation: changed }), changed);
  assert.deepEqual(readHomePresentation({ home_presentation: { layout: "inline", top: "nails", hairSize: "shrink", nailsSize: "large", hairRotation: -2, nailsRotation: "faster", unexpected: "ignored" } }),
    { layout: "sandwich", top: "nails", hairSize: "small", nailsSize: "large", hairRotation: "video-slow", nailsRotation: "normal" });
  assert.equal(sameHomePresentation(defaults, { ...defaults }), true);
  for (const key of Object.keys(defaults)) assert.equal(sameHomePresentation(defaults, { ...defaults, [key]: changed[key] }), false);
});

function fakeSettings(data) {
  let state = { data, updated_at: "2026-12-01T10:00:00.001Z" };
  let beforeWrite;
  let writes = 0;
  return {
    race: (change) => { beforeWrite = change; },
    current: () => state.data,
    writes: () => writes,
    client: { from(table) {
      assert.equal(table, "site_settings");
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: structuredClone(state) }) }) }),
        update(next) {
          const compare = (_key, stamp) => ({ select: () => ({ async maybeSingle() {
            if (beforeWrite) {
              state = { data: beforeWrite(state.data), updated_at: "2026-12-01T10:01:00.001Z" };
              beforeWrite = undefined;
            }
            if (stamp !== state.updated_at) return { data: null };
            writes++;
            state = next;
            return { data: { id: 1 } };
          } }) });
          return { eq: () => ({ eq: compare, is: compare }) };
        },
      };
    } },
  };
}

function editorFor(store, lang = "en") {
  const hooks = [];
  let cursor = 0;
  let refreshed = 0;
  const Editor = load("components/HomeGalleryAdmin.tsx", {
    react: {
      useState(initial) {
        const pos = cursor++;
        if (pos >= hooks.length) hooks[pos] = initial;
        return [hooks[pos], (value) => { hooks[pos] = typeof value === "function" ? value(hooks[pos]) : value; }];
      },
      useRef(initial) {
        const pos = cursor++;
        if (pos >= hooks.length) hooks[pos] = { current: initial };
        return hooks[pos];
      },
    },
    "next/navigation": { useRouter: () => ({ refresh: () => { refreshed++; } }) },
    "@/lib/homeGallery": {},
    "@/lib/homePresentation": presentation,
    "@/lib/supabase": { sb: () => store.client },
    "@/lib/updateSiteSettings": cas,
    "./Lang": { useLang: () => lang },
    "./StaffMediaEditor": {},
  }, "export { PresentationEditor };").PresentationEditor;
  return {
    refreshed: () => refreshed,
    render() {
      cursor = 0;
      return Editor({ initial: readHomePresentation(store.current()) });
    },
  };
}

function findAll(node, match) {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, match));
  if (!node || typeof node !== "object") return [];
  return [...(match(node) ? [node] : []), ...findAll(node.props?.children, match)];
}
function content(node) {
  if (Array.isArray(node)) return node.map(content).join(" ");
  return typeof node === "string" ? node : node?.props ? content(node.props.children) : "";
}
const controls = (node) => findAll(node, (el) => el.type === "select");
const button = (node, title) => findAll(node, (el) => el.type === "button" && content(el) === title)[0];
const settled = () => new Promise((resolve) => setImmediate(resolve));

test("admin placement and order labels change with the mode and are translated", () => {
  const store = fakeSettings({});
  const editor = editorFor(store);
  let page = editor.render();
  assert.equal(page.props["aria-label"], "Home layout");
  assert.match(content(page), /Gallery above booking/);
  assert.deepEqual(controls(page).map(({ props }) => props.value), Object.values(defaults));
  assert.equal(button(page, "Publish home layout").props.disabled, true);
  controls(page)[0].props.onChange({ target: { value: "below" } });
  page = editor.render();
  assert.match(content(page), /First gallery below booking/);
  assert.equal(button(page, "Publish home layout").props.disabled, false);
  assert.match(content(editorFor(store, "el").render()), /Διάταξη αρχικής/);
  assert.equal(store.writes(), 0);
});

test("publishing Home layout retries unrelated CAS races without changing existing gallery controls", async () => {
  const store = fakeSettings({ home_galleries: { hair: { layout: "filmstrip", visible: false, added: ["/hair-c.jpg", "/hair-a.jpg"] } }, dark_theme: "bordeaux" });
  const editor = editorFor(store);
  controls(editor.render()).forEach(({ props }, i) => props.onChange({ target: { value: Object.values(changed)[i] } }));
  store.race((s) => ({ ...s, dark_theme: "marble", home_galleries: { ...s.home_galleries, nails: { layout: "grid", visible: true } } }));
  button(editor.render(), "Publish home layout").props.onClick();
  await settled();
  assert.deepEqual(store.current(), { home_presentation: changed, home_galleries: {
    hair: { layout: "filmstrip", visible: false, added: ["/hair-c.jpg", "/hair-a.jpg"] }, nails: { layout: "grid", visible: true },
  }, dark_theme: "marble" });
  assert.equal(store.writes(), 1);
  assert.equal(editor.refreshed(), 1);
  assert.match(content(editor.render()), /Home layout published/);
});

test("a conflicting layout doesn't overwrite another admin, and only its card needs reload", async () => {
  const store = fakeSettings({});
  const editor = editorFor(store);
  const remote = { ...defaults, hairSize: "large" };
  controls(editor.render())[0].props.onChange({ target: { value: "below" } });
  store.race((s) => ({ ...s, home_presentation: remote }));
  button(editor.render(), "Publish home layout").props.onClick();
  await settled();
  let view = editor.render();
  assert.match(content(view), /home layout changed/);
  assert.equal(button(view, "Publish home layout").props.disabled, true);
  assert.deepEqual(store.current().home_presentation, remote);
  assert.equal(store.writes(), 0);
  assert.equal(editor.refreshed(), 0);
  button(view, "Reload").props.onClick();
  await settled();
  view = editor.render();
  assert.deepEqual(controls(view).map(({ props }) => props.value), Object.values(remote));
  assert.doesNotMatch(content(view), /home layout changed/);
  assert.equal(store.writes(), 0);
});

test("rotation Off never schedules a turn; slow and fast change both dwell and ease", () => {
  const { homeRotationTiming: { off, slow, normal, fast } } = presentation;
  assert.equal(off, null);
  assert.ok(slow.dwell > normal.dwell && normal.dwell > fast.dwell);
  assert.ok(slow.easing > normal.easing && normal.easing > fast.easing);
});

test("adaptive Hair rotation dwells on video and keeps the existing pace on photos", () => {
  const { resolveHomeRotation, homeRotationTiming } = presentation;
  assert.equal(resolveHomeRotation("video-slow", true), homeRotationTiming.slow);
  assert.equal(resolveHomeRotation("video-slow", false), homeRotationTiming.normal);
  assert.deepEqual(homeRotationTiming.normal, { dwell: 4800, easing: 300 });
});
