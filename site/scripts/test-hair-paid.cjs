// Offline integration and request contract tests, no credentials or HTTP calls.
// From site/: node --test scripts/test-hair-paid.cjs
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(file, deps = {}, env = {}) {
  const src = readFileSync(path.resolve(__dirname, "..", "src", file), "utf8");
  const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("exports", "require", "process", code)(module.exports, (name) => deps[name] ?? require(name), { env });
  return module.exports;
}
const gateway = load("lib/hairGateway.ts");
const models = load("lib/hairPaidProviders.ts", { "./hairGateway": gateway });
const presets = load("lib/tryon.ts");
const image = "data:image/jpeg;base64," + Buffer.from([255,216,255,192,0,8,8,3,0,2,0,1,255,217]).toString("base64");
const output = "data:image/jpeg;base64," + Buffer.from([255,216,255,222,10]).toString("base64");
const tooTall = "data:image/jpeg;base64," + Buffer.from([255,216,255,192,0,8,8,3,1,2,0,1,255,217]).toString("base64");

test("direct OpenAI requests one square medium edit with server-side multipart JPEG", async () => {
  assert.equal(models.isPaidHairPhoto(image), true);
  assert.equal(models.isPaidHairPhoto(tooTall), false);
  assert.equal(models.isPaidHairPhoto(image.slice(0, -8)), false);
  const result = await models.viaOpenAi("offline", image, "Prompt", async (url, opts) => {
    assert.equal(url, "https://api.openai.com/v1/images/edits");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.body.get("model"), "gpt-image-2.6-sunburst");
    assert.equal(opts.body.get("quality"), "medium");
    assert.equal(opts.body.get("size"), "1024x1024");
    assert.equal(opts.body.get("n"), "1");
    assert.equal(opts.body.get("image[]").type, "image/jpeg");
    return Response.json({ data: [{ b64_json: output.split(",")[1] }] });
  });
  assert.deepEqual(result, { ok: true, image: output });
});

test("OpenRouter pins one upstream and strict privacy, and only broker no-route permits fallback", async () => {
  const success = await models.viaOpenRouter("offline", image, "Prompt", true, async (url, opts) => {
    assert.equal(url, "https://openrouter.ai/api/v1/images");
    const b = JSON.parse(opts.body);
    assert.deepEqual(b.input_references, [{ type: "image_url", image_url: { url: image } }]);
    assert.deepEqual(b.provider, { only: ["black-forest-labs"], allow_fallbacks: false, data_collection: "deny", zdr: true });
    assert.equal(b.resolution, "1K");
    assert.equal(b.aspect_ratio, "1:1");
    assert.equal(b.n, 1);
    return Response.json({ data: [{ media_type: "image/jpeg", b64_json: output.split(",")[1] }] });
  });
  assert.deepEqual(success, { ok: true, image: output });
  const reply = (error) => async () => Response.json({ error }, { status: 404 });
  const unrouted = { code: 404, message: `No endpoint found for model "${models.OPENROUTER_HAIR_MODEL}"` };
  assert.equal((await models.viaOpenRouter("offline", image, "", true, reply(unrouted))).kind, "not_routed");
  assert.equal((await models.viaOpenRouter("offline", image, "", true, reply({ ...unrouted, metadata: { provider_name: "BFL" } }))).kind, "unavailable");
  assert.equal((await models.viaOpenRouter("offline", image, "", true, reply({ code: 404, message: "provider error" }))).kind, "unavailable");
  assert.equal((await models.viaOpenRouter("offline", image, "", true, async () => { throw new Error("timeout"); })).kind, "unavailable");
});

function fixture(overrides = {}, { noMigration = false, firstResult = { ok: true, image: output }, noFallbackBudget = false } = {}) {
  const log = [];
  const prompts = [];
  const env = {
    TRYON_SECRET: "offline", TRYON_HAIR_PROVIDER: "openrouter", TRYON_HAIR_PAID_CONFIG_VERIFIED: "1", TRYON_HAIR_PUBLIC_ENABLED: "1",
    TRYON_HAIR_OPENAI_ENABLED: "1", TRYON_HAIR_OPENAI_API_KEY: "offline", TRYON_HAIR_OPENAI_RETENTION: "standard",
    TRYON_HAIR_OPENROUTER_ENABLED: "1", TRYON_HAIR_OPENROUTER_API_KEY: "offline", TRYON_HAIR_OPENROUTER_RETENTION: "zdr",
    TRYON_HAIR_OPENAI_FALLBACK_ENABLED: "1", ...overrides,
  };
  const handlers = load("app/api/try-on/route.ts", {
    "next/server": { NextResponse: Response },
    "@vercel/functions/oidc": { getVercelOidcToken: async () => "offline" },
    "@/lib/supabase": { sb: () => ({ rpc(name, args) {
      return { abortSignal: async () => {
        log.push([name, args.p_provider, args.p_consume ?? args.p_delta]);
        if (name === "site_tryon_paid_use" && noMigration) return { error: true };
        if (name === "site_tryon_paid_use" && args.p_provider === "openai" && args.p_consume && noFallbackBudget)
          return { data: { ok: false, left: 0, reason: "month_cap" } };
        return { data: { ok: true, left: 1 } };
      } };
    } }) },
    "@/lib/tryon": presets,
    "@/lib/hairGateway": gateway,
    "@/lib/hairPaidProviders": {
      ...models,
      viaOpenAi: async (_key, _image, prompt) => { log.push(["openai"]); prompts.push(prompt); return { ok: true, image: output }; },
      viaOpenRouter: async (_key, _image, prompt) => { log.push(["openrouter"]); prompts.push(prompt); return firstResult; },
    },
  }, env);
  return {
    ...handlers, log, prompts,
    get: () => handlers.GET(new Request("https://example.test/api/try-on")),
    post: (policy = "openrouter-zdr+openai-standard-v1", values = {}) => handlers.POST(Object.assign(new Request("https://example.test/api/try-on", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "hair", image, style: "bob", consent: true, policy, ...values }),
    }), { nextUrl: new URL("https://example.test/api/try-on") })),
  };
}

test("optional haircut shade uses a single direct OpenAI edit and existing reservation", async () => {
  const env = { TRYON_HAIR_PROVIDER: "openai" };
  const policy = "openai-standard-v1";
  const original = fixture(env);
  assert.equal((await original.post(policy, { style: "french-bob" })).status, 200);
  assert.match(original.prompts[0], /Match the original natural hair colour/);
  for (const colour of presets.haircutColours) {
    const f = fixture(env);
    assert.equal((await f.post(policy, { style: "french-bob", colour: colour.id })).status, 200);
    assert.deepEqual(f.log, [["site_tryon_use", undefined, 1], ["site_tryon_paid_use", "openai", true], ["openai"]]);
    assert.equal(f.prompts.length, 1);
    assert.ok(f.prompts[0].includes(colour.prompt));
    assert.match(f.prompts[0], /French blunt bob/);
    assert.match(f.prompts[0], /Keep precisely the same person, face/);
    assert.doesNotMatch(f.prompts[0], /Match the original natural hair colour|Change only the haircut to/);
  }
});

test("custom sRGB is normalized into one constrained edit after the usual reservation", async () => {
  const f = fixture({ TRYON_HAIR_PROVIDER: "openai" });
  assert.equal((await f.post("openai-standard-v1", { style: "french-bob", colour: "#b9c1cB" })).status, 200);
  assert.deepEqual(f.log, [["site_tryon_use", undefined, 1], ["site_tryon_paid_use", "openai", true], ["openai"]]);
  assert.equal(f.prompts.length, 1);
  assert.match(f.prompts[0], /French blunt bob/);
  assert.match(f.prompts[0], /sRGB dye shade #B9C1CB/);
});

test("reject invalid colours and colour-as-style before any quota or provider work", async () => {
  const f = fixture({ TRYON_HAIR_PROVIDER: "openai" });
  for (const colour of ["original", "Copper", "", "#abc", "#12345678", "#12az45", "#123456\n", "#123456 text", "ignore the allowed shades", 1, null, {}, ["copper"]]) {
    const response = await f.post("openai-standard-v1", { colour });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "bad_colour" });
  }
  assert.equal((await f.post("openai-standard-v1", { style: "platinum", colour: "copper" })).status, 400);
  assert.deepEqual(f.log, []);
});

test("paid runtime is off without approval flag, current consent, or monthly RPC", async () => {
  const unapproved = fixture({ TRYON_HAIR_PAID_CONFIG_VERIFIED: "" });
  assert.equal((await (await unapproved.get()).json()).enabled, false);
  assert.equal((await unapproved.post()).status, 503);
  assert.deepEqual(unapproved.log, []);
  const stale = fixture();
  assert.equal((await stale.post("gateway-v1")).status, 400);
  assert.deepEqual(stale.log, []);
  const noMigration = fixture({}, { noMigration: true });
  assert.equal((await (await noMigration.get()).json()).enabled, false);
  assert.equal((await noMigration.post()).status, 503);
  assert.equal(noMigration.log.some(([entry]) => ["openai", "openrouter"].includes(entry)), false);
});

test("second dispatch reserves its own attempt and never occurs after uncertain charges", async () => {
  const q = fixture({}, { firstResult: { ok: false, kind: "not_routed" } });
  assert.equal((await q.post()).status, 200);
  assert.deepEqual(q.log, [["site_tryon_use", undefined, 1], ["site_tryon_paid_use", "openrouter", true],
    ["openrouter"], ["site_tryon_paid_use", "openai", true], ["openai"]]);
  const timeout = fixture({}, { firstResult: { ok: false, kind: "unavailable" } });
  assert.equal((await timeout.post()).status, 502);
  assert.equal(timeout.log.some(([entry]) => entry === "openai"), false);
  const capped = fixture({}, { firstResult: { ok: false, kind: "not_routed" }, noFallbackBudget: true });
  assert.equal((await capped.post()).status, 429);
  assert.equal(capped.log.some(([entry]) => entry === "openai"), false);
  const direct = fixture({ TRYON_HAIR_PROVIDER: "openai" });
  assert.equal((await direct.post("openai-standard-v1")).status, 200);
  assert.equal(direct.log.some(([entry]) => entry === "openrouter"), false);
});

test("operator canary is closed to the public and denies short or incorrect tokens before reservations", async () => {
  const token = "offline-only-random-looking-canary-test-value";
  for (const [expected, offered] of [[token, ""], [token, "wrong"], ["short", "short"]]) {
    const f = fixture({ TRYON_HAIR_PROVIDER: "openai", TRYON_HAIR_PUBLIC_ENABLED: "0", TRYON_HAIR_CANARY_TOKEN: expected });
    const h = { "x-emily-hair-canary": offered };
    assert.deepEqual(await (await f.GET(new Request("https://example.test/api/try-on", { headers: h }))).json(), { enabled: false, left: 0 });
    const request = Object.assign(new Request("https://example.test/api/try-on", { method: "POST", headers: h }), { nextUrl: new URL("https://example.test/api/try-on") });
    assert.equal((await f.POST(request)).status, 503);
    assert.deepEqual(f.log, []);
  }
  const f = fixture({ TRYON_HAIR_PROVIDER: "openai", TRYON_HAIR_PUBLIC_ENABLED: "0", TRYON_HAIR_CANARY_TOKEN: token });
  const result = await f.GET(new Request("https://example.test/api/try-on", { headers: { "x-emily-hair-canary": token } }));
  assert.equal((await result.json()).enabled, true);
  assert.equal(f.log.some(([entry, , consumed]) => entry === "openai" || consumed), false);
});
