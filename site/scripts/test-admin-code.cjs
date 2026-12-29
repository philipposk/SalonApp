const { test } = require("node:test"); const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const src = fs.readFileSync(path.join(__dirname, "../../supabase/functions/salon-admin-code/index.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let handler; const env = { SUPABASE_URL: "https://x.test", SUPABASE_SERVICE_ROLE_KEY: "k" };
let calls, replies;
new Function("exports", "Deno", "fetch", js)({}, { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } },
  async (url, init) => { const p = url.replace("https://x.test", ""); calls.push([p, JSON.parse(init.body)]); const r = replies[p]; return r === 204 ? new Response(null, { status: 204 }) : new Response(JSON.stringify(r?.fail ? {} : r), { status: r?.fail ?? 200 }); });
const ask = (body) => { calls = []; return handler(new Request("https://f.test", { method: "POST", body: JSON.stringify(body) })); };
const S = "/rest/v1/rpc/site_admin_code_start", L = "/auth/v1/admin/generate_link", M = "/rest/v1/rpc/site_admin_code_mail";

test("a team member gets a code by the salon's email, and the answer never holds it", async () => {
  replies = { [S]: "a@b.gr", [L]: { email_otp: "12345678" }, [M]: 204 };
  const r = await ask({ email: "A@b.gr" }); const text = await r.text();
  assert.equal(r.status, 200); assert.ok(!text.includes("1234"));
  assert.deepEqual(calls.at(-1), [M, { p_email: "a@b.gr", p_code: "12345678" }]);
});
test("someone else gets the same answer and no login is made", async () => {
  replies = { [S]: null };
  const r = await ask({ email: "x@y.gr" });
  assert.equal(await r.text(), '{"ok":true}'); assert.equal(calls.length, 1);
});
test("a fault is reported, so the page can use the general email", async () => {
  replies = { [S]: "a@b.gr", [L]: { fail: 500 } };
  assert.equal((await ask({ email: "a@b.gr" })).status, 500);
  assert.equal((await ask({})).status, 400);
});
