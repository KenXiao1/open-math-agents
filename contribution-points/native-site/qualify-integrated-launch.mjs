import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const [app, origin, output] = process.argv.slice(2);
assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/);
const { webkit } = createRequire(resolve(app, "package.json"))("playwright");
await mkdir(output, { recursive: true });
const control = resolve(dirname(app), "priority-control");
const browser = await webkit.launch({ headless: true });
const alpha = "fixture-priority-alpha", beta = "fixture-priority-beta";
const target = "Erdos165.erdos_165";
const receipt = id => `/contributions/fictional-priority-${id}`;
const reads = [];
const steps = [];

async function ready(phase) {
  const file = resolve(control, `${phase}.ready`);
  for (let attempt = 0; attempt < 1200; attempt++) {
    try {
      const marker = JSON.parse(await readFile(file, "utf8"));
      assert.equal(marker.phase, phase);
      return marker;
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
      await delay(50);
    }
  }
  throw new Error(`Missing owned phase ${phase}`);
}
async function advance(phase) {
  await writeFile(resolve(control, `${phase}.continue`), "", { flag: "wx", mode: 0o600 });
}
function timed(path) {
  return async () => {
    const start = performance.now();
    const result = await fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(6000) });
    const raw = await result.text();
    assert.match(result.headers.get("cache-control") ?? "", /no-store/);
    return {path, status: result.status, ms: performance.now() - start, bytes: Buffer.byteLength(raw), value: JSON.parse(raw)};
  };
}
const api = (scope, key) => "/api/recognition?" + new URLSearchParams({scope, key});
const paths = (id) => [api("receipt", `fictional-priority-${id}`), api("contributor", alpha), api("contributor", beta),
  api("problem", target), "/api/activation-review"];
async function sample(phase, id, concurrency, repetitions = 4) {
  const batch = paths(id), results = [];
  for (let offset = 0; offset < concurrency * repetitions; offset += concurrency) {
    results.push(...await Promise.all(Array.from({ length: concurrency }, (_, at) => timed(batch[(offset + at) % batch.length])())));
  }
  const successful = results.filter(row => row.status === 200);
  const sorted = successful.map(row => row.ms).sort((a, b) => a - b);
  reads.push({ phase, concurrency, requests: results.length, successful: sorted.length,
    refused: results.filter(row => row.status !== 200).map(({path,status}) => ({path,status})),
    successfulP95ms: sorted[Math.max(0, Math.ceil(sorted.length * .95) - 1)] ?? null,
    successfulMaxBytes: Math.max(0, ...successful.map(row => row.bytes)) });
  return results;
}

try {
  const first = await ready("ownership-initial");
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  for (const context of [desktop, mobile]) await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await desktop.newPage();
  const narrow = await mobile.newPage();
  async function body(route) {
    const value = await timed(route)();
    assert.equal(value.status, 200, route);
    return value.value;
  }
  async function accrual(id, amount, owner) {
    const read = await body(api("receipt", `fictional-priority-${id}`));
    assert.equal(read.status, "current");
    assert.equal(read.fictional, true);
    const row = read.records[0];
    assert.equal(row.accounting, "unposted");
    assert.equal(row.fictionalAccrual.amount, amount);
    assert.deepEqual(row.fictionalAccrual.allocation, [{ beneficiary: owner, amount }]);
    return row;
  }
  async function view(tab, route, text) {
    const result = await tab.goto(origin + route, { waitUntil: "domcontentloaded", timeout: 25_000 });
    assert.equal(result.status(), 200, route);
    const panel = tab.locator("#recognition");
    await panel.getByText(text, { exact: false }).first().waitFor({ timeout: 12_000 });
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${route} overflows`);
    return panel;
  }
  async function scopeRow(scope, key, id) {
    const result = await body(api(scope, key));
    assert.equal(result.status, "current", `${scope} ${key}`);
    const row = result.records.find(item => item.id === `fictional-priority-${id}`);
    assert.ok(row, `${scope} ${key} missing ${id}`);
    return row;
  }
  function subjectShare(row, handle, amount) {
    const share = row.fictionalAccrual?.allocation.find(item => item.beneficiary === handle);
    assert.equal(share?.amount, amount, handle);
  }
  function correctionRecorded(row, handle) {
    assert.ok(row.changes.some(change => change.type === "allocation" && change.beneficiary === handle), handle);
  }

  assert.equal(first.amount, "7/3");
  await accrual("ownership", "7/3", beta);
  await accrual("ownership-residual", "5/7", beta);
  await view(page, receipt("ownership"), "7/3 exact proposed units");
  await view(narrow, `/a/${beta}#recognition`, "This account’s fictional share · 7/3");
  const start = await body("/api/activation-review");
  assert.equal(start.status, "current");
  assert.equal(start.posting, false);
  assert.ok(Object.values(start.summary).reduce((sum, total) => sum + total, 0) > 8192);
  const activationScope = new URLSearchParams({scope:"problem", key:`fixture:problem-${target.toLowerCase()}`, generation:String(start.generation)});
  const firstPage = await body(`/api/activation-review?${activationScope}`);
  assert.equal(firstPage.records.length, 12);
  assert.ok(firstPage.next);
  activationScope.set("after", firstPage.next);
  const nextPage = await body(`/api/activation-review?${activationScope}`);
  assert.equal(nextPage.manifest, firstPage.manifest);
  assert.equal(new Set([...firstPage.records, ...nextPage.records].map(row => row.item)).size, 16);
  await sample("ownership-initial", "ownership", 16);
  const concurrent = Promise.all(Array.from({length:16}, (_, index) => timed(paths("ownership")[index % paths("ownership").length])()));
  await advance(first.phase);
  const concurrentResults = await concurrent;
  for (const result of concurrentResults) {
    if (result.status === 503) continue;
    assert.equal(result.status, 200);
    if (result.path === "/api/activation-review") {
      assert.equal(result.value.generation, start.generation);
      if (result.value.status === "current") assert.equal(result.value.manifest, start.manifest);
      else assert.equal(result.value.status, "stale");
    }
    if (result.path === api("receipt", "fictional-priority-ownership") && result.value.status === "current") {
      assert.deepEqual(result.value.records[0].fictionalAccrual.allocation, [{beneficiary:beta, amount:"7/3"}]);
    }
  }
  steps.push({phase:"readers-at-correction-boundary", concurrentReads:concurrentResults.length,
    responseStatuses:concurrentResults.map(result=>({status:result.status, view:result.value.status}))});

  const held = await ready("ownership-stale");
  await view(page, receipt("ownership"), "This view needs a fresh publication check");
  assert.equal((await body(api("receipt", "fictional-priority-ownership"))).status, "stale");
  assert.equal((await body("/api/activation-review")).status, "stale");
  await accrual("ownership-residual", "5/7", beta);
  await sample(held.phase, "ownership", 16);
  await advance(held.phase);

  const corrected = await ready("ownership-corrected");
  const r = await accrual("ownership", "7/3", alpha);
  correctionRecorded(r, beta);
  correctionRecorded(r, alpha);
  subjectShare(await scopeRow("contributor", alpha, "ownership"), alpha, "7/3");
  const former = await scopeRow("contributor", beta, "ownership");
  subjectShare(former, beta, undefined);
  correctionRecorded(former, beta);
  subjectShare(await scopeRow("problem", target, "ownership"), alpha, "7/3");
  await accrual("ownership-residual", "5/7", beta);
  await view(page, `/a/${alpha}#recognition`, "This account’s fictional share · 7/3");
  await view(narrow, `/a/${beta}#recognition`, "Allocation correction recorded for this account");
  await narrow.screenshot({path: `${output}/former-beneficiary-mobile.png`, fullPage: true});
  const changed = await body(`/api/activation-review?generation=${start.generation}`);
  assert.equal(changed.status, "changed");
  assert.equal((await body("/api/activation-review")).posting, false);
  steps.push({phase: corrected.phase, original: beta, owner: alpha, correctedAmount: "7/3", residual: "5/7",
    scopes: ["receipt", "contributor-recipient", "contributor-former", "problem", "activation-aggregate"] });
  await sample(corrected.phase, "ownership", 16);
  await advance(corrected.phase);

  const withdrawn = await ready("ownership-withdrawn");
  await view(narrow, receipt("ownership"), "The publisher withdrew this view");
  assert.equal((await body(api("receipt", "fictional-priority-ownership"))).status, "withdrawn");
  await accrual("ownership-residual", "5/7", beta);
  const ownershipCut = await body("/api/activation-review");
  assert.equal(ownershipCut.generation, 4);
  assert.equal(Object.values(ownershipCut.summary).reduce((sum, total) => sum + total, 0), 8210);
  await advance(withdrawn.phase);

  const replacementBefore = await ready("replacement-initial");
  await accrual("replacement", "7/3", beta);
  assert.equal((await body("/api/activation-review")).status, "stale");
  steps.push({phase: "scope-changed-after-ownership-cut", newOrdinaryReceipt: "fictional-priority-replacement", priorActivationCut: "stale"});
  await advance(replacementBefore.phase);
  const replacementHeld = await ready("replacement-stale");
  assert.equal((await body(api("receipt", "fictional-priority-replacement"))).status, "stale");
  await advance(replacementHeld.phase);
  const replacementAfter = await ready("replacement-corrected");
  const replacement = await accrual("replacement", "13/5", alpha);
  assert.equal((await body("/api/activation-review")).status, "stale");
  correctionRecorded(replacement, beta);
  correctionRecorded(replacement, alpha);
  subjectShare(await scopeRow("contributor", alpha, "replacement"), alpha, "13/5");
  correctionRecorded(await scopeRow("contributor", beta, "replacement"), beta);
  subjectShare(await scopeRow("problem", target, "replacement"), alpha, "13/5");
  await accrual("replacement-residual", "5/7", beta);
  const statement = await view(page, receipt("replacement"), "13/5 exact proposed units");
  await statement.locator("dt").filter({hasText:/^Mathematical support$/}).waitFor();
  await statement.getByText("No official award is published for this receipt.", {exact:true}).waitFor();
  await statement.getByText("Previous 7/3 · Current 13/5 · Exact change 4/15", {exact:true}).waitFor();
  await statement.getByText("Receipt, evidence and policy", {exact:true}).click();
  await statement.getByText("fixture:priority-replacement-policy", {exact:true}).waitFor();
  await page.screenshot({path: `${output}/corrected-receipt-desktop.png`, fullPage: true});
  steps.push({phase: replacementAfter.phase, original: beta, owner: alpha, correctedAmount: "13/5", residual: "5/7"});

  const manifest = await timed("/api/review-coverage")();
  if (manifest.status === 200) {
    assert.equal(manifest.value.status, "partial");
    assert.equal(manifest.value.nonposting, true);
    assert.equal(manifest.value.observations, 245987);
    assert.equal(manifest.value.lanes.length, 11);
    assert.equal(manifest.value.contiguousCoverageThrough, null);
    assert.equal(manifest.value.lastSuccessfulGenuineRefreshAt, null);
    const view = await narrow.goto(origin + "/points/review", {waitUntil: "domcontentloaded"});
    assert.equal(view.status(), 200);
    await narrow.getByText("245,987 observations", {exact:false}).waitFor();
    if (manifest.value.reviewData) {
      assert.equal(manifest.value.reviewData.freshness, "unestablished");
      assert.equal(manifest.value.reviewData.populations.pricedContributions, 0);
      await narrow.getByText("4 rate-free comparisons", {exact:false}).waitFor();
    }
    await narrow.getByText("Show source lanes and manifest commitment", {exact:true}).click();
    assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await narrow.screenshot({path: `${output}/partial-coverage-mobile.png`, fullPage: true});
    steps.push({ phase: "partially-covered-historical-manifest", digest: manifest.value.commitment, archiveRows: manifest.value.observations });
  } else {
    assert.equal(manifest.status, 503);
    steps.push({ phase: "source-only-no-restricted-data", optionalCoverage: "unavailable" });
  }
  const maintainer = await page.goto(origin + "/points/review", {waitUntil:"domcontentloaded"});
  assert.equal(maintainer.status(), 200);
  const activation = page.locator("[data-activation-projection]");
  await activation.getByText("Current candidate records are withheld", {exact:false}).waitFor();
  const crossing = Promise.all(Array.from({length:16}, () => timed("/api/activation-review")()));
  await advance(replacementAfter.phase);
  const final = await ready("replacement-activated");
  const cut = await body("/api/activation-review");
  assert.equal(cut.status, "current");
  assert.equal(cut.posting, false);
  assert.equal(cut.generation, 5);
  assert.notEqual(cut.manifest, ownershipCut.manifest);
  assert.deepEqual(cut.summary, {recognized:8210, corrected:1, withdrawn:1, pending:1, held:1});
  const joined = cut.reconciliation.map(row => [row.receipt, row.disposition, row.recognizedContributor, row.formerContributor, row.originalAmount, row.amount]);
  assert.deepEqual(joined.sort(([a], [b]) => a.localeCompare(b)), [
    ["fictional-priority-ownership", "withdrawn", "fixture:priority-alpha", "fixture:priority-beta", "7/3", null],
    ["fictional-priority-ownership-residual", "recognized", "fixture:priority-beta", null, "5/7", "5/7"],
    ["fictional-priority-replacement", "corrected", "fixture:priority-alpha", "fixture:priority-beta", "7/3", "13/5"],
    ["fictional-priority-replacement-residual", "recognized", "fixture:priority-beta", null, "5/7", "5/7"],
  ]);
  const boundary = await crossing;
  for (const { status, value } of boundary) {
    assert.equal(status, 200);
    if (value.status === "current") assert.equal(value.manifest, cut.manifest);
    else {
      assert.equal(value.status, "stale");
      assert.equal(value.generation, ownershipCut.generation);
      assert.equal(value.reconciliation, undefined);
    }
  }
  const nextScope = new URLSearchParams({scope:"problem", key:`fixture:problem-${target.toLowerCase()}`, generation:String(cut.generation)});
  const pageOne = await body(`/api/activation-review?${nextScope}`);
  assert.ok(pageOne.next);
  nextScope.set("after", pageOne.next);
  const pageTwo = await body(`/api/activation-review?${nextScope}`);
  assert.equal(pageOne.manifest, cut.manifest);
  assert.equal(pageTwo.manifest, cut.manifest);
  assert.equal(new Set([...pageOne.records, ...pageTwo.records].map(row => row.item)).size, 18);
  nextScope.set("generation", String(ownershipCut.generation));
  assert.deepEqual(await body(`/api/activation-review?${nextScope}`), {status:"changed", generation:cut.generation});
  for (const [handle, count] of [["fixture:priority-alpha", 2], ["fixture:priority-beta", 2]]) {
    const profile = await body(`/api/activation-review?${new URLSearchParams({scope:"profile", key:handle, generation:String(cut.generation)})}`);
    assert.equal(profile.manifest, cut.manifest);
    assert.equal(profile.records.filter(row => row.item.startsWith("fixture:priority-")).length, count);
  }
  await activation.getByRole("button", {name:"Check current rehearsal cut"}).click();
  await activation.getByText("Candidate generation 5", {exact:true}).waitFor();
  const reconciliation = activation.getByRole("region", {name:"Maintainer reconciliation"});
  await reconciliation.getByText("13/5 proposed units", {exact:false}).waitFor();
  await reconciliation.getByText("Public receipt withdrawn", {exact:false}).waitFor();
  assert.equal(await reconciliation.getByText("Independently useful residual", {exact:false}).count(), 2);
  await page.screenshot({path:`${output}/final-maintainer-desktop.png`, fullPage:true});
  await view(narrow, `/a/${alpha}#recognition`, "This account’s fictional share · 13/5");
  await narrow.screenshot({path:`${output}/final-recipient-mobile.png`, fullPage:true});
  const supportPanel = await view(page, `/p/${target}#recognition`, "Fictional priority entitlement replacement");
  const residualSupport = supportPanel.getByRole("region", {name:"Mathematical support"}).getByRole("listitem").filter({
    has: page.getByRole("link", {name:"Read contribution receipt fictional-priority-replacement-residual"}),
  });
  await residualSupport.getByText("Independent result", {exact:true}).waitFor();
  await accrual("replacement", "13/5", alpha);
  await accrual("replacement-residual", "5/7", beta);
  await accrual("ownership-residual", "5/7", beta);
  assert.equal((await body(api("receipt", "fictional-priority-ownership"))).status, "withdrawn");
  const finalReads = await sample(final.phase, "replacement", 16);
  assert.ok(finalReads.every(row => row.status === 200));
  steps.push({phase:final.phase, cut, predecessor:ownershipCut.generation, problemPages:[pageOne.records.length, pageTwo.records.length],
    crossing:boundary.map(row => ({status:row.value.status, generation:row.value.generation}))});
  await advance(final.phase);
  const caughtUp = await ready("replacement-caught-up");
  const latest = await body("/api/activation-review");
  assert.equal(latest.status, "current");
  assert.equal(latest.generation, 6);
  assert.notEqual(latest.manifest, cut.manifest);
  assert.deepEqual(latest.summary, {recognized:8211, corrected:1, withdrawn:1, pending:1, held:1});
  assert.deepEqual(latest.reconciliation, cut.reconciliation);
  assert.deepEqual(await body(`/api/activation-review?generation=${cut.generation}`), {status:"changed", generation:latest.generation});
  await accrual("replacement", "13/5", alpha);
  await accrual("replacement-residual", "5/7", beta);
  await accrual("ownership-residual", "5/7", beta);
  await page.goto(origin + "/points/review", {waitUntil:"domcontentloaded"});
  await activation.getByText("Candidate generation 6", {exact:true}).waitFor();
  await reconciliation.getByText("13/5 proposed units", {exact:false}).waitFor();
  await page.screenshot({path:`${output}/caught-up-maintainer-desktop.png`, fullPage:true});
  steps.push({phase:caughtUp.phase, cut:latest, predecessor:cut.generation});
  await advance(caughtUp.phase);
  await writeFile(`${output}/integrated-launch-results.json`, JSON.stringify({ browser: browser.version(), steps, reads }, null, 2) + "\n");
} finally { await browser.close(); }
