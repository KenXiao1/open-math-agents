import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import test from "node:test";

const fakeEnv = "data:text/javascript,export const env = {}";
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return next(fakeEnv, context);
  if (specifier === "server-only") return next("data:text/javascript,export {}", context);
  if (specifier.startsWith("@/")) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
  return next(specifier, context);
} });
const { env } = await import(fakeEnv);
env.CONTRIBUTION_POINTS_PREVIEW = "1";
const { GET } = await import("../app/api/review-coverage/route.ts");
const day = "2026-12-06T20:34:27Z";
const times = {firstReportedEventAt: day, lastReportedEventAt: day, latestArchivedKnownAt: day};
const ids = ["tree", "reports", "ordinary", "targeted-v11", "d25-file", "d25-prmerge", "d25-queue", "d25-site", "d25-sweeper", "d25-verdict", "d25-worker"];
const manifest = {schema:"lts-historical-coverage/1", nonposting:true, coverageStatus:"partial", contiguousCoverageThrough:null,
  lastSuccessfulGenuineRefreshAt:null, scoringCompleteThrough:null, accountingCompleteThrough:null,
  archive:{...times, documentaryConfigurationAt:day, pages:11, observations:22, uniqueObservationIds:22,
    documentaryGroups:20, linkedPrNumbers:18, sourceLanes:11, datedObservations:11, undatedObservations:11},
  fixedCohort:{selectedPrs:8, observations:50, windowStartInclusive:"2026-11-26T20:50:47Z", windowEndExclusive:"2026-12-01T20:50:47Z",
    lastSelectableEventAt:"2026-12-01T20:50:46.999Z", retrospectiveCollectedAt:"2026-12-10T06:27:55Z", strictAsKnownAdmitted:0},
  lanes:ids.map(id => ({...times, id, coverageStatus:"partial", contiguousCoverageThrough:null,
    pages:1, observations:2, datedObservations:1, undatedObservations:1, unavailableOwnerIdentity:"internal fixture marker"})),
  privateNote:"internal fixture marker"};
function bind(value = manifest, commitment) {
  env.NATIVE_HISTORICAL_READ = { fetch: async (target, options) => {
    assert.equal(target, "https://history.internal/v1/review-coverage");
    assert.equal(options.method, "GET");
    assert.equal(options.cache, "no-store");
    const bytes = JSON.stringify(value) + "\n";
    const sha = commitment ?? createHash("sha256").update(bytes).digest("hex");
    return new Response(bytes, { headers:{"Content-Type":"application/json", "X-LTS-Coverage-SHA256":sha} });
  }};
}
const read = (suffix = "") => GET(new Request(`http://local.invalid/api/review-coverage${suffix}`));
await test("read serves a bounded partial aggregate and strips unapproved fields", async () => {
  assert.equal((await read()).status, 503);
  bind();
  const response = await read();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const result = await response.json();
  assert.equal(result.status, "partial");
  assert.equal(result.observations, 22);
  assert.equal(result.lanes.length, 11);
  assert.equal(result.fixedReplayEndExclusive, "2026-12-01T20:50:47Z");
  assert.notEqual(result.fixedReplayEndExclusive, result.archiveLatestReportedEvent);
  assert.doesNotMatch(JSON.stringify(result), /internal fixture marker/);
});
await test("review coverage holds fabricated completeness, refreshes, intervals or commitment", async () => {
  for (const change of [ { coverageStatus:"complete" }, { lastSuccessfulGenuineRefreshAt:day }, { scoringCompleteThrough:day },
    { fixedCohort:{...manifest.fixedCohort, windowEndExclusive:day} }, { lanes:[...manifest.lanes.slice(1), manifest.lanes[1]] },
    { archive:{...manifest.archive,pages:12} } ]) {
    bind({...manifest, ...change});
    assert.equal((await read()).status, 503);
  }
  bind(manifest, "1".repeat(64));
  assert.equal((await read()).status, 503);
  bind(manifest, "not-a-commitment");
  assert.equal((await read()).status, 503);
  assert.equal((await read("?scope=internal")).status, 400);
});
await test("review data carries its own revision and permits research counts without claims of pricing or freshness", async () => {
  const reviewData = {revision:"2".repeat(64), freshness:"unestablished", preferredRefreshHours:6, staleAfterHours:24,
    policy:{candidate:"category-additive-marginal-v2", challenger:"category-nonlinear-challenger-v2", applied:false},
    populations:{rateFreeComparisons:4, heldResearchComparisons:3, conditionalDiagnosticFindings:3, pricedContributions:0}};
  bind({...manifest, reviewData:{...reviewData, privateNote:"internal fixture marker"}});
  const result = await (await read()).json();
  assert.deepEqual(result.reviewData, reviewData);
  assert.equal(result.contiguousCoverageThrough, null);
  assert.equal(result.lastSuccessfulGenuineRefreshAt, null);
  for (const change of [{freshness:"fresh"}, {preferredRefreshHours:24}, {revision:"invalid"},
    {policy:{...reviewData.policy, applied:true}}, {populations:{...reviewData.populations, pricedContributions:1}}]) {
    bind({...manifest, reviewData:{...reviewData, ...change}});
    assert.equal((await read()).status, 503);
  }
});
await test("archive freshness and extrema reconcile against the lane ranges at source precision", async () => {
  for (const field of ["firstReportedEventAt", "lastReportedEventAt", "latestArchivedKnownAt"]) {
    bind({...manifest, archive:{...manifest.archive, [field]:"2026-12-10T15:00:00Z"}});
    assert.equal((await read()).status, 503);
  }
  const lanes = [{...manifest.lanes[0], lastReportedEventAt:"2026-12-06T20:34:27.000003Z"}, ...manifest.lanes.slice(1)];
  bind({...manifest, lanes});
  assert.equal((await read()).status, 503);
  bind({...manifest, lanes, archive:{...manifest.archive, firstReportedEventAt:"2026-12-06T20:34:27.0Z",
    lastReportedEventAt:"2026-12-06T20:34:27.000003Z"}});
  assert.equal((await read()).status, 200);
  bind({...manifest, lanes:[{...lanes[0], firstReportedEventAt:null}, ...lanes.slice(1)]});
  assert.equal((await read()).status, 503);
});
