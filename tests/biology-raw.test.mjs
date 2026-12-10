// Reading the PRIVATE biology repository's files at run time (lib/biology-raw.ts): the read token goes only to
// https://raw.githubusercontent.com, never elsewhere; a failed read is logged once. Tokens are EXAMPLES. No network.
// Run: node --experimental-strip-types --no-warnings --test tests/biology-raw.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});
const { biologyRawHeaders, warnBiologyRead } = await import("../lib/biology-raw.ts");
const TOKEN = "github_pat_EXAMPLE0123456789abcdefABCDEF";
const RAW = "https://raw.githubusercontent.com/example-org/example-bio/desk-index/open-prs.json";

test("the token goes to raw.githubusercontent.com over https only", () => {
  assert.deepEqual(biologyRawHeaders(RAW, TOKEN), { Accept: "application/json", Authorization: `token ${TOKEN}` });
  assert.deepEqual(biologyRawHeaders("https://RAW.githubusercontent.com/x/y/main/results.json", TOKEN).Authorization, `token ${TOKEN}`);
  for (const url of [
    "http://raw.githubusercontent.com/x/y/main/results.json",          // not https
    "https://raw.githubusercontent.com.evil.example/x/y/results.json",  // look-alike host
    "https://example.invalid/desk-index/open-prs.json",                 // an override URL on another host
    "https://evil.example/?u=https://raw.githubusercontent.com/x",
    "not a url",
  ]) assert.deepEqual(biologyRawHeaders(url, TOKEN), { Accept: "application/json" }, url);
});

test("no token, or a malformed one: an anonymous read, as before", () => {
  assert.deepEqual(biologyRawHeaders(RAW, undefined), { Accept: "application/json" });
  assert.deepEqual(biologyRawHeaders(RAW, ""), { Accept: "application/json" });
  assert.deepEqual(biologyRawHeaders(RAW, "short"), { Accept: "application/json" });
  assert.deepEqual(biologyRawHeaders(RAW, "has spaces in it, 1234567890 abc"), { Accept: "application/json" });
  assert.deepEqual(biologyRawHeaders(RAW, `${TOKEN}\r\nX-Evil: 1`), { Accept: "application/json" });
});

test("a failed read is logged once per status and url, without the token", () => {
  const seen = [];
  const real = console.error;
  console.error = (...a) => seen.push(a.join(" "));
  try {
    assert.equal(warnBiologyRead(RAW, 404), true);
    assert.equal(warnBiologyRead(RAW, 404), false);
    assert.equal(warnBiologyRead(RAW, 500), true);
  } finally { console.error = real; }
  assert.equal(seen.length, 2);
  assert.match(seen[0], /404 .*BIOLOGY_READ_TOKEN/);
  assert.ok(seen.every((s) => !s.includes(TOKEN)));
});

test("the open pull requests index is read with the token (lib/biology-openprs.ts)", async () => {
  const real = globalThis.fetch;
  const prevUrl = process.env.BIOLOGY_OPEN_INDEX_URL, prevTok = process.env.BIOLOGY_READ_TOKEN;
  const got = [];
  try {
    delete process.env.BIOLOGY_OPEN_INDEX_URL;
    process.env.BIOLOGY_READ_TOKEN = TOKEN;
    globalThis.fetch = async (url, init) => { got.push({ url: String(url), auth: init?.headers?.Authorization }); return new Response("", { status: 404 }); };
    const mod = await import(`../lib/biology-openprs.ts?tok=${Date.now()}`);
    const idx = await mod.getOpenIndex();
    assert.equal(idx.ok, false);
    assert.equal(got.length, 1);
    assert.match(got[0].url, /^https:\/\/raw\.githubusercontent\.com\//);
    assert.equal(got[0].auth, `token ${TOKEN}`);
    // an override URL on another host never receives it
    process.env.BIOLOGY_OPEN_INDEX_URL = "https://example.invalid/desk-index/open-prs.json";
    const mod2 = await import(`../lib/biology-openprs.ts?other=${Date.now()}`);
    await mod2.getOpenIndex();
    assert.equal(got[1].url, "https://example.invalid/desk-index/open-prs.json");
    assert.equal(got[1].auth, undefined);
  } finally {
    globalThis.fetch = real;
    if (prevUrl === undefined) delete process.env.BIOLOGY_OPEN_INDEX_URL; else process.env.BIOLOGY_OPEN_INDEX_URL = prevUrl;
    if (prevTok === undefined) delete process.env.BIOLOGY_READ_TOKEN; else process.env.BIOLOGY_READ_TOKEN = prevTok;
  }
});
