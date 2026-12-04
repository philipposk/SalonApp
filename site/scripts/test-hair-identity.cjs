// From site/: node --test scripts/test-hair-identity.cjs. No credential inputs or network calls.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const src = readFileSync(path.resolve(__dirname, "../src/lib/hairTryOnIdentity.ts"), "utf8");
const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const helper = {};
new Function("exports", "require", outputText)(helper, require);
const { HAIR_BROWSER_COOKIE, HAIR_BROWSER_COOKIE_MAX_AGE, resolveHairTryOnIdentity } = helper;
const secret = "local unit test only -- not a server key";
const now = () => 1_800_000_000_000;
const bearer = "Bearer e30.e30.unit-test";
const request = ({ auth, cookie, ip } = {}) => ({
  headers: new Headers({ ...(auth === undefined ? {} : { authorization: auth }), ...(ip ? { "x-forwarded-for": ip } : {}) }),
  cookies: { get: (name) => {
    assert.equal(name, HAIR_BROWSER_COOKIE);
    return cookie ? { value: cookie } : undefined;
  } },
});
const hash = /^[0-9a-f]{64}$/;
const options = { secret, now };
const user = (email = "person@example.test", more = {}) => ({
  data: { user: { email, email_confirmed_at: "2026-01-02T03:04:05Z", ...more } }, error: null,
});

test("signed browser identity bootstraps once, survives ordinary IP changes, and is first-party only", async () => {
  const result = await resolveHairTryOnIdentity(request({ ip: "192.0.2.1" }), options);
  assert.equal(result.ok, true);
  assert.equal(result.tier, "anonymous");
  assert.equal(result.hadValidCookie, false);
  assert.match(result.browserBucket, hash);
  assert.equal(result.verifiedBucket, undefined);
  assert.equal(result.cookie.name, "__Host-emily-hair-browser");
  assert.deepEqual(result.cookie.options, { httpOnly: true, secure: true, path: "/", sameSite: "lax", maxAge: HAIR_BROWSER_COOKIE_MAX_AGE });
  assert.doesNotMatch(result.cookie.value, /192\.0\.2\.1/);
  const restored = await resolveHairTryOnIdentity(request({ cookie: result.cookie.value, ip: "192.0.2.2" }), options);
  assert.deepEqual(restored, { ok: true, tier: "anonymous", hadValidCookie: true, browserBucket: result.browserBucket });
});

test("tampered, expired, wrong-key or attacker-written cookie cannot re-use the previous bucket", async () => {
  const original = await resolveHairTryOnIdentity(request(), options);
  for (const [cookie, opt] of [
    [original.cookie.value.slice(0, -1) + (original.cookie.value.endsWith("a") ? "b" : "a"), options],
    [original.cookie.value, { ...options, now: () => now() + HAIR_BROWSER_COOKIE_MAX_AGE * 1000 }],
    [original.cookie.value, { ...options, secret: secret + "different environment" }],
    ["../../invalid", options],
  ]) {
    const result = await resolveHairTryOnIdentity(request({ cookie }), opt);
    assert.equal(result.ok, true);
    assert.equal(result.hadValidCookie, false);
    assert.notEqual(result.browserBucket, original.browserBucket);
    assert.ok(result.cookie.value);
  }
  assert.deepEqual(await resolveHairTryOnIdentity(request(), { ...options, secret: "weak" }),
    { ok: false, reason: "identity_unavailable" });
});

test("verified user retains browser bucket and receives an independent email-based bucket across browsers", async () => {
  const anon = await resolveHairTryOnIdentity(request(), options);
  let checkedJwt;
  const first = await resolveHairTryOnIdentity(request({ auth: bearer, cookie: anon.cookie.value }), {
    ...options, getUser: async (jwt) => { checkedJwt = jwt; return user(" PERSON@EXAMPLE.TEST "); },
  });
  assert.equal(checkedJwt, "e30.e30.unit-test");
  assert.equal(first.tier, "verified");
  assert.equal(first.browserBucket, anon.browserBucket);
  assert.equal(first.hadValidCookie, true);
  assert.match(first.verifiedBucket, hash);
  assert.notEqual(first.verifiedBucket, first.browserBucket);
  assert.equal(first.cookie, undefined);
  const second = await resolveHairTryOnIdentity(request({ auth: bearer }), { ...options, getUser: async () => user() });
  assert.equal(second.tier, "verified");
  assert.equal(second.hadValidCookie, false);
  assert.notEqual(second.browserBucket, first.browserBucket);
  assert.equal(second.verifiedBucket, first.verifiedBucket);
  assert.doesNotMatch(JSON.stringify(second), /person@example\.test|unit-test/);
});

test("malformed and rejected bearer tokens never downgrade to anonymous or mint a new browser allowance", async () => {
  const anon = await resolveHairTryOnIdentity(request(), options);
  let checks = 0;
  const checker = async () => { checks++; return { data: { user: null }, error: { status: 401 } }; };
  for (const auth of ["", "Basic dXNlcg==", "Bearer opaque", bearer + ", " + bearer, "Bearer " + "x".repeat(17_000)]) {
    assert.deepEqual(await resolveHairTryOnIdentity(request({ auth, cookie: anon.cookie.value }), { ...options, getUser: checker }),
      { ok: false, reason: "invalid_authorization" });
  }
  assert.equal(checks, 0);
  assert.deepEqual(await resolveHairTryOnIdentity(request({ auth: bearer, cookie: anon.cookie.value }), { ...options, getUser: checker }),
    { ok: false, reason: "invalid_authorization" });
  assert.equal(checks, 1);
});

test("only Supabase-confirmed email is accepted; auth downtime fails closed", async () => {
  for (const response of [
    user("person@example.test", { email_confirmed_at: undefined, confirmed_at: "2026-01-02T03:04:05Z" }),
    user("person@example.test", { is_anonymous: true }),
    user("not-an-email"),
  ]) {
    const result = await resolveHairTryOnIdentity(request({ auth: bearer }), { ...options, getUser: async () => response });
    assert.deepEqual(result, { ok: false, reason: "email_unverified" });
  }
  for (const getUser of [
    undefined,
    async () => ({ data: { user: null }, error: { status: 503 } }),
    async () => { throw new Error("offline"); },
  ]) {
    const result = await resolveHairTryOnIdentity(request({ auth: bearer }), { ...options, getUser });
    assert.deepEqual(result, { ok: false, reason: "identity_unavailable" });
  }
});
