import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import test from "node:test";

const fakeEnv = "data:text/javascript,export const env = {}";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return next(fakeEnv, context);
    if (specifier === "server-only") return next("data:text/javascript,export {}", context);
    if (specifier.startsWith("@/")) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});
const { env } = await import(fakeEnv);
env.CONTRIBUTION_POINTS_PREVIEW = "1";
const { GET } = await import("../app/api/historical-replay/route.ts");
const { utcSelection } = await import("../lib/native-history/contract.ts");
const read = (query = "") => GET(new Request(`http://local.invalid/api/historical-replay?${query}`));
assert.ok(process.env.LTS_HISTORICAL_COHORT && process.env.LTS_NATIVE_HISTORY_READER,
  "Set the paths to the detached historical cohort and repo/historical-replay/read.mjs");
const { loadRetainedCohort, serveHistoricalRead } = await import(pathToFileURL(process.env.LTS_NATIVE_HISTORY_READER).href);
const cohort = loadRetainedCohort(process.env.LTS_HISTORICAL_COHORT);

function bind(transform) {
  env.NATIVE_HISTORICAL_READ = { fetch: async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin + url.pathname, "https://history.internal/v1/timeline");
    assert.equal(options.method, "GET");
    assert.equal(options.cache, "no-store");
    const response = serveHistoricalRead(new Request(url), cohort);
    return transform && response.ok ? Response.json(transform(await response.json())) : response;
  } };
}

await test("historical read dispatches exact pinned engine results and stays private no-store", async () => {
  assert.equal((await read()).status, 503);
  bind();
  const response = await read();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /private, no-store/);
  const landed = await response.json();
  assert.equal(landed.counts.confirmed, 48);
  assert.equal(landed.counts.inWindow, 27);
  assert.equal(landed.counts.undatedOrUnresolved, 2);
  assert.equal(landed.coverage.valuation, null);
  assert.equal(landed.coverage.selectedPullRequests, 8);
  assert.equal(landed.coverage.retainedObservations, 50);
  assert.equal(landed.coverage.totalWindowPopulation, null);
  assert.ok(landed.held.every((event) => event.pullRequest === 6));
  const noKnown = await (await read("mode=as-known&asOf=2026-12-01T20:50:46.999")).json();
  assert.equal(noKnown.counts.confirmed, 0);
  assert.equal(noKnown.coverage.historicalComparison, "held");
  assert.equal(noKnown.coverage.retainedObservations, null);
  assert.deepEqual(noKnown.held, []);
});

await test("read refuses an echoed default cutoff or future archive rows in strict mode", async () => {
  bind((r) => ({ ...r, selection: { ...r.selection, observedBy: "2026-12-10T06:27:54Z" } }));
  assert.equal((await read()).status, 503);
  bind((r) => ({ ...r, coverage: { ...r.coverage, retainedObservations: 50 } }));
  assert.equal((await read("mode=as-known")).status, 503);
  bind((r) => ({ ...r, held: [{ id: "later-report", reason: "occurrence-time-unresolved", pullRequest: 6, sources: [] }] }));
  assert.equal((await read("mode=as-known")).status, 503);
});

await test("selection rejects open upper endpoint, ambiguous queries and calendar rollover", async () => {
  bind();
  assert.equal(utcSelection("2026-11-27T09:00"), "2026-11-27T09:00:00.000Z");
  assert.equal(utcSelection("2026-11-31T12:00"), null);
  for (const q of ["asOf=2026-12-01T20:50:47Z", "mode=as-known&mode=retrospective", "scope=full", "mode=official"]) {
    assert.equal((await read(q)).status, 400);
  }
  const start = await (await read("asOf=2026-11-26T20:50:47")).json();
  assert.equal(start.timeline.at(-1).chronology, "same-instant-no-priority-inference");
});

await test("read refuses wrong source pins, window or echo even with a valid-looking profile", async () => {
  for (const alter of [
    (r) => ({ ...r, provenance: { ...r.provenance, sourceSha256: "1".repeat(64) } }),
    (r) => ({ ...r, window: { ...r.window, end: "2026-12-02T20:50:47Z" } }),
    (r) => ({ ...r, selection: { ...r.selection, asOf: "2026-11-30T00:00:00Z" } }),
  ]) {
    bind(alter);
    assert.equal((await read("asOf=2026-11-26T20:50:47")).status, 503);
  }
});
