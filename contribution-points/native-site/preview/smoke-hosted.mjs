import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { passwordPattern } from "./boundary.mjs";

const host = process.env.CONTRIBUTION_PREVIEW_HOSTNAME ?? "";
const password = process.env.PREVIEW_PASSWORD ?? "";
assert.match(host, /^lts-contribution-points-preview\.[a-z0-9-]+\.workers\.dev$/);
if (!passwordPattern.test(password)) throw new Error("A preview-specific password is required");
const snapshot = JSON.parse(await readFile(new URL("../../team-history/SNAPSHOT.json", import.meta.url), "utf8"));
const auth = "Basic " + Buffer.from("reviewer:" + password).toString("base64");

async function probe(path, status, { authenticate = true, method = "GET" } = {}) {
  const response = await fetch("https://" + host + path, {
    method,
    headers: authenticate ? { Authorization: auth } : {},
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  assert.equal(response.status, status, path);
  assert.match(response.headers.get("cache-control") ?? "", /\bprivate\b.*\bno-store\b/i, path);
  if (!authenticate) assert.match(response.headers.get("www-authenticate") ?? "", /^Basic /, path);
  return response;
}

await probe("/", 401, { authenticate: false });
await probe("/api/public-reconstruction", 401, { authenticate: false });
await probe("/api/recognition", 401, { authenticate: false });
await probe("/api/public-reconstruction", 405, { method: "POST" });
await probe("/api/submissions", 404);

const home = await (await probe("/", 200)).text();
const asset = home.match(/(?:src|href)="(\/_next\/[^"?# ]+\.(?:css|js))(?:\?[^" ]*)?"/)?.[1];
assert.ok(asset, "Expected a native asset linked from the homepage");
await probe(asset, 401, { authenticate: false });
await probe(asset, 200);

for (const [path, marker] of [
  ["/points", /Points Guide/i],
  ["/points/simulator", /Proposed values/i],
  ["/points/review", /Open reconciliation items/i],
  ["/points/reconstruction", /79,271/],
  ["/a/fixture-priority-alpha", /13\/5/],
  ["/a/fixture-priority-beta", /5\/7/],
  ["/contributions/fictional-priority-replacement", /13\/5/],
]) {
  assert.match(await (await probe(path, 200)).text(), marker, path);
}

const history = await (await probe("/api/public-reconstruction?view=comparisons", 200)).json();
assert.equal(history.revision, snapshot.revision);
assert.equal(history.nonposting, true);
assert.equal(history.receiptCut.sequence, snapshot.receiptCut.sequence);
assert.equal(history.receiptCut.hash, snapshot.receiptCut.hash);
assert.equal(history.gitCut.commit, snapshot.gitCut.commit);
assert.equal(history.counts.reportedOutcomes, snapshot.counts.reportedOutcomes);
assert.equal(history.counts.provisionallyPriced, 0);
assert.equal(history.records.length, snapshot.counts.rateFreeComparisons);

const fiction = await (await probe("/api/activation-review", 200)).json();
assert.equal(fiction.status, "current");
assert.equal(fiction.posting, false);
assert.ok(fiction.reconciliation.some(row => row.originalAmount === "7/3" && row.amount === "13/5"));
assert.ok(fiction.reconciliation.some(row => row.kind === "residual" && row.amount === "5/7"));
console.log("Authenticated preview verified with the pinned public history and nonposting fictional correction.");
