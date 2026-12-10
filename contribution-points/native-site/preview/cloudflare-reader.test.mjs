import assert from "node:assert/strict";
import { test } from "node:test";
import snapshot from "../../team-history/SNAPSHOT.json" with { type:"json" };
import adapter from "./cloudflare-reader.mjs";

const env = {
  PREVIEW_READER_HOSTNAME:"lts-contribution-points-reader.preview.example",
  PREVIEW_READER_TOKEN:"fictional-test-token-1234567890123456",
  PREVIEW_HISTORY_TOKEN:"ab".repeat(32),
  PREVIEW_ACCESS_CLIENT_ID:"test-client-id",
  PREVIEW_ACCESS_CLIENT_SECRET:"test-client-secret",
};
const history = "https://history.internal/v1/reconstruction";
const fiction = "https://recognition.internal/v1/public-view";
const activation = "https://recognition.internal/v1/activation-review";
const page = {profile:"lts-public-reconstruction/1", revision:snapshot.revision, nonposting:true, records:[]};
const read = (url, bindings = env, options) => adapter.fetch(new Request(url, options), bindings);

test("forwards only bound GET paths and caps each query before outbound fetch", async t => {
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected fetch"); });
  for (const [url, options] of [
    [history, {method:"HEAD"}], [fiction, {method:"POST"}],
    ["https://recognition.internal/v1/reconstruction"], ["https://history.internal/v1/public-view"],
    ["https://history.internal/v1/timeline"], ["https://history.internal/v1/review-coverage"],
    ["https://other.invalid/v1/reconstruction"], [history + "/child"],
    [history + "?q=" + "a".repeat(418)], [fiction + "?q=" + "a".repeat(1022)],
  ]) assert.equal((await read(url, env, options)).status, 404, url);
  assert.equal(outbound.mock.callCount(), 0);
});

test("credentials are required for each route with no authorization fallback", async t => {
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected fetch"); });
  for (const overrides of [
    {PREVIEW_HISTORY_TOKEN:undefined}, {PREVIEW_HISTORY_TOKEN:"x".repeat(64)},
    {PREVIEW_READER_HOSTNAME:"lefttosolve.com"}, {PREVIEW_ACCESS_CLIENT_ID:""}, {PREVIEW_ACCESS_CLIENT_SECRET:""},
  ]) assert.equal((await read(history, {...env, ...overrides})).status, 503);
  assert.equal((await read(fiction, {...env,PREVIEW_READER_TOKEN:""})).status, 503);
  assert.equal(outbound.mock.callCount(), 0);
});

test("preserves history bytes and fictional read routes while replacing caller credentials", async t => {
  const historyBody = JSON.stringify({...page, receiptCut:snapshot.receiptCut, gitCut:snapshot.gitCut});
  const checks = [
    [history+"?view=outcomes&query=x%20y", {Authorization:"Bearer "+env.PREVIEW_HISTORY_TOKEN}, historyBody],
    [fiction+"?generation=6", {"x-lts-local-recognition":env.PREVIEW_READER_TOKEN}, '{"version":1}'],
    [activation, {"x-lts-local-recognition":env.PREVIEW_READER_TOKEN}, '{"version":1}'],
  ];
  for (const [url, expectedAuth, body] of checks) {
    const outbound = t.mock.method(globalThis, "fetch", (target, options) => {
      assert.equal(target, url.replace(new URL(url).hostname,env.PREVIEW_READER_HOSTNAME));
      assert.equal(options.method, "GET");
      assert.equal(options.cache, "no-store");
      assert.equal(options.redirect, "manual");
      assert.ok(options.signal instanceof AbortSignal);
      assert.deepEqual(options.headers, {
        Accept:"application/json", ...expectedAuth,
        "CF-Access-Client-Id":env.PREVIEW_ACCESS_CLIENT_ID,
        "CF-Access-Client-Secret":env.PREVIEW_ACCESS_CLIENT_SECRET,
      });
      const split = Math.floor(body.length / 2);
      const encoder = new TextEncoder();
      const content = new ReadableStream({start(controller) {
        controller.enqueue(encoder.encode(body.slice(0,split)));
        controller.enqueue(encoder.encode(body.slice(split)));
        controller.close();
      }});
      return new Response(content, {headers:{
        "Content-Type":"application/json; charset=utf-8", "Cache-Control":"public", "Set-Cookie":"test=1",
      }});
    });
    const response = await read(url, env, {headers:{Authorization:"caller secret", "x-lts-local-recognition":"caller secret"}});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
    assert.equal(response.headers.get("Set-Cookie"), null);
    assert.equal(await response.text(), body);
    assert.equal(outbound.mock.callCount(), 1);
    outbound.mock.restore();
  }
});

test("history forwards only the invalid-query status from its read origin", async t => {
  t.mock.method(globalThis, "fetch", () => new Response("private HTML error", {status:400}));
  const invalid = await read(history+"?view=unknown");
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get("Cache-Control"), "private, no-store");
  assert.equal(await invalid.text(), "");
  assert.equal((await read(fiction)).status, 503);
});

test("withholds redirects, errors, bad projections and oversized or invalid response bodies", async t => {
  const jsonHeaders = {"Content-Type":"application/json"};
  const encoder = new TextEncoder();
  const large = new ReadableStream({start(controller) {
    controller.enqueue(encoder.encode(" ".repeat(40000)));
    controller.enqueue(encoder.encode(" ".repeat(40000)));
    controller.close();
  }});
  for (const reply of [
    () => new Response(null,{status:302, headers:{Location:"https://other.invalid"}}),
    () => new Response("forbidden",{status:403}),
    () => new Response("unavailable",{status:503}),
    () => new Response("<p>Wrong origin</p>",{headers:{"Content-Type":"text/html"}}),
    () => new Response(null,{headers:jsonHeaders}),
    () => new Response("broken JSON",{headers:jsonHeaders}),
    () => new Response(Uint8Array.of(0xff),{headers:jsonHeaders}),
    () => new Response(large,{headers:jsonHeaders}),
    () => Response.json({...page,profile:"unrecognized"}),
    () => Response.json({...page,revision:"0".repeat(64)}),
    () => Response.json({...page,nonposting:false}),
    () => Response.json({...page,records:null}),
    () => Response.json({...page,records:Array(26).fill(null)}),
    () => { throw new Error("fixture host unavailable"); },
  ]) {
    const outbound = t.mock.method(globalThis, "fetch", reply);
    const response = await read(history);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("Location"), null);
    assert.deepEqual(await response.json(), {status:"unavailable"});
    outbound.mock.restore();
  }
});
