import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Stub the deployment binding only. The native GET handler, validator and serialization are the staged code.
const fakeEnv = "data:text/javascript,export const env = {}";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return next(fakeEnv, context);
    if (specifier === "server-only") return next("data:text/javascript,export {}", context);
    if (specifier.startsWith("@/")) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    if (specifier === "./contract" || specifier === "./bounded-json") return next(new URL(`../lib/native-recognition/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});
const { env } = await import(fakeEnv);
env.CONTRIBUTION_POINTS_PREVIEW = "1";
const { GET } = await import("../app/api/recognition/route.ts");
const { formatAmount } = await import("../lib/native-recognition/contract.ts");
const read = (query) => GET(new Request(`http://local.invalid/api/recognition?${query}`));
const now = Date.now();
const date = (delta) => new Date(now + delta).toISOString();
const source = { label: "Checked toy proof", url: "https://github.com/lefttosolve2/open-math-agents/pull/42", version: "fixture-version" };
const posted = {
  id: "local-math-fixture", title: "A fictional result", occurrence: date(-100), target: "Local.Fixture",
  mathematicalSupport: "Independently checked statement under fixture assumptions", recognition: "recognized", additionalBenefit: "Exact scoped improvement",
  valuation: { state: "posted", amount: "10/1", policy: "fixture-policy" },
  attribution: [{ handle: "example-fixture", label: "Formalizer" }],
  allocation: [{ beneficiary: "example-fixture", amount: "7/1" }, { beneficiary: "another-fixture", amount: "3/1" }],
  accounting: "posted", allocationComplete: true, evidence: source,
  changes: [{ type: "allocation", date: date(-10), reason: "Fictional correction to the assigned share", previous: "5/1", current: "7/1", delta: "2/1", beneficiary: "example-fixture", role: null, evidence: source }],
};
const current = {
  schema: "native-recognition/v1", audience: "public", scope: "contributor", key: "example-fixture", status: "current",
  cutoff: date(-5), expires: date(60_000), complete: false, records: [posted], support: [], next: "next-fixture-cursor",
};
let calls = [];
function provider(body) {
  calls = [];
  env.NATIVE_RECOGNITION_READ = { fetch: async (url, options) => {
    calls.push({ url: new URL(url), options });
    return Response.json(body);
  } };
}

test("all preview APIs fail closed without the exact runtime opt-in, before service reads", async () => {
  const routes = [
    ["recognition?scope=contributor&key=example-fixture", GET],
    ["activation-review", (await import("../app/api/activation-review/route.ts")).GET],
    ["historical-replay", (await import("../app/api/historical-replay/route.ts")).GET],
    ["review-coverage", (await import("../app/api/review-coverage/route.ts")).GET],
  ];
  const unexpected = { fetch: async () => { calls.push("read"); throw new Error("Disabled service read"); } };
  env.NATIVE_RECOGNITION_READ = unexpected;
  env.NATIVE_FICTIONAL_RECOGNITION_READ = unexpected;
  env.NATIVE_HISTORICAL_READ = unexpected;
  try {
    calls = [];
    for (const setting of [undefined, "0", "true", 1, "1 "]) {
      if (setting === undefined) delete env.CONTRIBUTION_POINTS_PREVIEW;
      else env.CONTRIBUTION_POINTS_PREVIEW = setting;
      for (const [path, get] of routes) {
        const response = await get(new Request(`http://local.invalid/api/${path}`, {
          headers: { "CONTRIBUTION_POINTS_PREVIEW": "1", Cookie: "CONTRIBUTION_POINTS_PREVIEW=1" },
        }));
        assert.equal(response.status, 404, path);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.equal(await response.text(), "");
      }
    }
    assert.deepEqual(calls, []);
  } finally {
    env.CONTRIBUTION_POINTS_PREVIEW = "1";
    delete env.NATIVE_RECOGNITION_READ;
    delete env.NATIVE_FICTIONAL_RECOGNITION_READ;
    delete env.NATIVE_HISTORICAL_READ;
  }
});

test("no service or unsupported audience yields only public unavailable status", async () => {
  delete env.NATIVE_RECOGNITION_READ;
  assert.deepEqual(await (await read("scope=contributor&key=example-fixture")).json(), { status: "unavailable" });
  provider({ ...current, audience: "private", privateNote: "Do not serialize" });
  const response = await read("scope=contributor&key=example-fixture");
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await response.json(), { status: "unavailable" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].url.searchParams.get("audience"), "public");
  assert.equal(calls[0].url.searchParams.get("limit"), "12");
  assert.equal((await read("scope=contributor&key=example-fixture&audience=private")).status, 400);
  assert.equal((await read("scope=contributor&key=Example-Fixture")).status, 400);
  assert.equal(calls.length, 1);
});

test("current record only serializes reviewed public fields and exact revision values", async () => {
  provider({ ...current, records: [{ ...posted, internalNote: "Do not serialize", evidence: { ...source, private: "Do not serialize" } }] });
  const result = await (await read("scope=contributor&key=example-fixture&cursor=first-fixture-page")).json();
  assert.equal(result.status, "current");
  assert.equal(result.complete, false);
  assert.equal(result.next, "next-fixture-cursor");
  assert.equal(calls[0].url.searchParams.get("cursor"), "first-fixture-page");
  assert.deepEqual(result.records, [posted]);
  assert.equal(formatAmount(posted.valuation.amount), "10");
  assert.equal(formatAmount("-14/9"), "-14/9");
  assert.equal(formatAmount(null), "Unavailable");
  assert(Date.parse(result.expires) <= Date.now() + 30_000);
});

test("the verified local binding marks unpriced recognition as fictional and cannot present a posted award", async () => {
  const query = "scope=contributor&key=example-fixture";
  const unpriced = { ...posted, valuation: { state: "unpriced", amount: null, policy: null },
    accounting: "unposted", allocationComplete: false, allocation: [], changes: [] };
  provider({ ...current, fictional: false, records: [unpriced] });
  env.NATIVE_FICTIONAL_RECOGNITION_READ = env.NATIVE_RECOGNITION_READ;
  delete env.NATIVE_RECOGNITION_READ;
  try {
    const local = await (await read(query)).json();
    assert.equal(local.fictional, true);
    assert.equal(local.records[0].valuation.state, "unpriced");
    env.NATIVE_FICTIONAL_RECOGNITION_READ = { fetch: async () => Response.json(current) };
    assert.deepEqual(await (await read(query)).json(), { status: "unavailable" });
    provider({ ...current, fictional: true });
    const published = await (await read(query)).json();
    assert.equal(published.fictional, undefined);
    assert.equal(published.records[0].accounting, "posted");
  } finally {
    delete env.NATIVE_FICTIONAL_RECOGNITION_READ;
  }
});

test("missing identity, changed cursor, stale and withdrawn data reveal no prior values", async () => {
  for (const [body, status] of [
    [{ ...current, key: "somebody-else" }, "unavailable"],
    [{ ...current, records: [{ ...posted, attribution: [], allocation: [] }] }, "unavailable"],
    [{ ...current, expires: date(-1) }, "stale"],
    [{ ...current, status: "withdrawn" }, "withdrawn"],
    [{ ...current, status: "changed" }, "changed"],
    [current, "unavailable"], // repeating the supplied cursor would keep the user on the same page
  ]) {
    provider(body);
    const cursor = body === current ? "&cursor=next-fixture-cursor" : "";
    assert.deepEqual(await (await read(`scope=contributor&key=example-fixture${cursor}`)).json(), { status });
  }
});

test("authorized contributor history retains former beneficiaries and removed roles", async () => {
  const oldShare = { ...posted.changes[0], previous: "7/1", current: "0/1", delta: "-7/1" };
  const oldRole = { type: "attribution", date: date(-10), reason: "Fictional former role", previous: null, current: null,
    delta: null, beneficiary: null, role: { handle: "former-formalizer", label: "Formalizer" }, evidence: source };
  const reassigned = { ...posted, attribution: [{ handle: "another-fixture", label: "Formalizer" }],
    allocation: [{ beneficiary: "another-fixture", amount: "10/1" }], changes: [oldShare, oldRole] };
  for (const [key, expected] of [["example-fixture", [oldShare]], ["former-formalizer", [oldRole]], ["another-fixture", []]]) {
    provider({ ...current, key, records: [reassigned] });
    const body = await (await read(`scope=contributor&key=${key}`)).json();
    assert.equal(body.status, "current");
    assert.deepEqual(body.records[0].changes, expected);
    assert.deepEqual(body.records[0].allocation, reassigned.allocation);
  }
  provider({ ...current, key: "unrelated-fixture", records: [reassigned] });
  assert.deepEqual(await (await read("scope=contributor&key=unrelated-fixture")).json(), { status: "unavailable" });
  provider({ ...current, status: "withdrawn", records: [reassigned] });
  assert.deepEqual(await (await read("scope=contributor&key=example-fixture")).json(), { status: "withdrawn" });
});

test("a proposed or unpriced receipt cannot present posted accounting or fictional allocations", async () => {
  const receipt = { ...current, scope: "receipt", key: posted.id, complete: true, next: null };
  const proposed = { ...posted, valuation: { state: "proposed", amount: "7/3", policy: "fixture-policy" }, accounting: "unposted", allocationComplete: false, allocation: [], changes: [] };
  provider({ ...receipt, records: [proposed] });
  assert.equal((await (await read(`scope=receipt&key=${posted.id}`)).json()).records[0].valuation.amount, "7/3");
  const maximumPolicy = "f".repeat(136);
  provider({ ...receipt, records: [{ ...proposed, valuation: { ...proposed.valuation, policy: maximumPolicy } }] });
  assert.equal((await (await read(`scope=receipt&key=${posted.id}`)).json()).records[0].valuation.policy, maximumPolicy);
  provider({ ...receipt, records: [{ ...proposed, allocation: posted.allocation }] });
  assert.deepEqual(await (await read(`scope=receipt&key=${posted.id}`)).json(), { status: "unavailable" });
  provider({ ...receipt, records: [{ ...proposed, valuation: { state: "unpriced", amount: null, policy: null } }] });
  assert.equal((await (await read(`scope=receipt&key=${posted.id}`)).json()).records[0].valuation.amount, null);
});

test("typed support only enters the associated exact problem", async () => {
  const support = { title: "A possible route", relation: "alternative", status: "candidate", detail: "Exact closure remains open", evidence: source };
  provider({ ...current, scope: "problem", key: posted.target, support: [support] });
  const response = await (await read(`scope=problem&key=${posted.target}`)).json();
  assert.deepEqual(response.support, [support]);
  provider({ ...current, scope: "problem", key: "Unrelated.Fixture", support: [support] });
  assert.deepEqual(await (await read("scope=problem&key=Unrelated.Fixture")).json(), { status: "unavailable" });
});

test("receipt continuation stays on the exact authorized fictional receipt", async () => {
  const record = { ...posted, valuation: { state: "unpriced", amount: null, policy: null }, accounting: "unposted",
    allocation: [], allocationComplete: false, changes: [{ ...posted.changes[0], type: "support", previous: null, current: null, delta: null, beneficiary: null }] };
  const page = { ...current, scope: "receipt", key: record.id, records: [record] };
  const query = `scope=receipt&key=${record.id}`;
  provider(page);
  assert.deepEqual(await (await read(`${query}&cursor=${page.next}`)).json(), { status: "unavailable" });
  assert.equal(calls.length, 0);
  env.NATIVE_FICTIONAL_RECOGNITION_READ = env.NATIVE_RECOGNITION_READ;
  delete env.NATIVE_RECOGNITION_READ;
  try {
    assert.equal((await (await read(query)).json()).next, page.next);
    assert.deepEqual(await (await read(`${query}&cursor=${page.next}`)).json(), { status: "unavailable" });
    env.NATIVE_FICTIONAL_RECOGNITION_READ = { fetch: async (url) => {
      assert.equal(new URL(url).searchParams.get("cursor"), page.next);
      return Response.json({ ...page, next: null, complete: true });
    } };
    assert.deepEqual((await (await read(`${query}&cursor=${page.next}`)).json()).records, [record]);
  } finally {
    delete env.NATIVE_FICTIONAL_RECOGNITION_READ;
  }
});

test("support receipt links must identify a receipt on the same authorized page", async () => {
  const support = { title: "A verified result", relation: "independent", status: "checked", detail: "Exact scoped conclusion", evidence: source };
  const page = { ...current, scope: "problem", key: posted.target };
  const query = `scope=problem&key=${posted.target}`;
  provider({ ...page, support: [{ ...support, receipt: posted.id }] });
  assert.deepEqual((await (await read(query)).json()).support, [{ ...support, receipt: posted.id }]);
  provider({ ...page, support: [{ ...support, receipt: "other-public-receipt" }] });
  assert.deepEqual(await (await read(query)).json(), { status: "unavailable" });
});

test("posted totals conserve exact public allocations and respect the source cutoff", async () => {
  for (const [fixture, expected] of [
    [{ ...posted, allocation: [{ beneficiary: "example-fixture", amount: "3/1" }], valuation: { ...posted.valuation, amount: "2/1" } }, "unavailable"],
    [{ ...posted, allocationComplete: false, allocation: [{ beneficiary: "example-fixture", amount: "3/1" }], valuation: { ...posted.valuation, amount: "2/1" } }, "unavailable"],
    [{ ...posted, allocation: [posted.allocation[0]] }, "unavailable"],
    [{ ...posted, allocationComplete: false, allocation: [posted.allocation[0]] }, "current"],
    [{ ...posted, occurrence: date(-1) }, "unavailable"],
    [{ ...posted, allocation: [posted.allocation[0], { ...posted.allocation[1], beneficiary: "EXAMPLE-FIXTURE" }] }, "unavailable"],
    [{ ...posted, allocation: [posted.allocation[0], { ...posted.allocation[1], amount: "6/2" }] }, "unavailable"],
    [{ ...posted, changes: [{ ...posted.changes[0], date: date(-101) }] }, "unavailable"],
    [{ ...posted, changes: [{ ...posted.changes[0], date: date(-1) }] }, "unavailable"],
    [{ ...posted, changes: [{ ...posted.changes[0], delta: "3/1" }] }, "unavailable"],
    [{ ...posted, changes: [{ ...posted.changes[0], beneficiary: null }] }, "unavailable"],
  ]) {
    provider({ ...current, records: [fixture] });
    assert.equal((await (await read("scope=contributor&key=example-fixture")).json()).status, expected, JSON.stringify(fixture));
  }
});
