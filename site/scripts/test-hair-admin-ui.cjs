// Offline UI/GET tests. No account, external requests or provider calls.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const v2 = { enabled: true, quotaMode: "browser_email", left: 3, policy: "openai-zdr-v1" };
const source = readFileSync(path.resolve(__dirname, "../src/components/HairTryOn.tsx"), "utf8");
const code = ts.transpileModule(source + "\nexport { getHairInfo };", {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

function fixture({ anonymous = v2, authenticated = null, token = "offline-session", lang = "en" } = {}) {
  const calls = [];
  let state = 0, info;
  const noop = () => null;
  const mock = {
    react: {
      ...React,
      useState(initial) { const i = state++; return React.useState(i === 0 ? "style" : i === 1 ? info : initial); },
    },
    "next/link": "a",
    "next/dynamic": () => noop,
    "@/lib/tryon": { haircutColours: [], hairStyles: [{ id: "bob", name: "Bob" }] },
    "@/lib/hairColour": {},
    "@/lib/supabase": { sb: () => ({ auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) } }) },
    "@/lib/tryonText": { nameOf: (_, __, fallback) => fallback },
    "./Lang": { useLang: () => lang, useGreekAddress: () => "singular", useTryOnT: () => ({ pickStyle: "Style" }) },
    "./HairColourPreview": { HairColourPreview: noop, HairPhotoStart: noop, HairShadeButtons: noop },
    "./PhotoPicker": { PhotoPicker: noop },
  };
  const fetch = async (url, opts) => {
    assert.equal(opts.cache, "no-store");
    const bearer = opts.headers?.Authorization;
    assert.equal(url, bearer ? "/api/try-on?quota=v2" : "/api/try-on");
    calls.push(bearer ?? null);
    if (bearer && !authenticated) return Response.json({}, { status: 401 });
    return Response.json(bearer ? authenticated : anonymous);
  };
  const result = {};
  new Function("exports", "require", "fetch", code)(result, (name) => mock[name] ?? require(name), fetch);
  return {
    ...result,
    calls,
    markup(value) {
      state = 0;
      info = value;
      return renderToStaticMarkup(React.createElement(result.HairTryOn, { hairServices: [] }));
    },
  };
}

test("authenticated V2 admin estimate is available before guest attempts run out", async () => {
  const f = fixture({ authenticated: { ...v2, adminMode: true, estimatedAttemptCents: 21, left: 30 } });
  const info = await f.getHairInfo();
  assert.deepEqual(f.calls, [null, "Bearer offline-session"]);
  const banner = f.markup(info);
  assert.match(banner, /Admin preview/);
  assert.match(banner, /Estimated provider cost per preview:.*€0\.21/);
  assert.match(banner, /Salon limits still apply/);
});

test("ordinary staff and unauthenticated or revoked sessions never render an estimate", async () => {
  for (const options of [
    { authenticated: { ...v2, estimatedAttemptCents: 21, adminMode: false } },
    { anonymous: { ...v2, estimatedAttemptCents: 21, adminMode: true }, token: null },
    { anonymous: { ...v2, reason: "email_needed", left: 0 }, authenticated: null },
  ]) {
    const f = fixture(options);
    const info = await f.getHairInfo();
    assert.equal(info.estimatedAttemptCents, undefined);
    assert.doesNotMatch(f.markup(info), /Admin preview|Estimated provider cost|€0\.21/);
    if (options.anonymous?.reason === "email_needed") assert.equal(info.reason, "email_needed");
  }
});

test("legacy GET sends no bearer; missing estimate is labeled and localized", async () => {
  const old = fixture({ anonymous: { enabled: true, left: 2, policy: "openai-zdr-v1" } });
  await old.getHairInfo();
  assert.deepEqual(old.calls, [null]);
  const el = fixture({ authenticated: { ...v2, adminMode: true, estimatedAttemptCents: "21" }, lang: "el" });
  const banner = el.markup(await el.getHairInfo());
  assert.match(banner, /Δοκιμή διαχειριστή/);
  assert.match(banner, /Δεν υπάρχει εκτίμηση κόστους/);
  assert.doesNotMatch(banner, /€/);
});
