import assert from "node:assert/strict";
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
const { GET } = await import("../app/api/activation-review/route.ts");
const row = { item: "fixture:priority-replacement-ledger", receipt: "fictional-priority-replacement",
  disposition: "corrected", kind: "overlap", recognizedContributor: "fixture:priority-alpha",
  formerContributor: "fixture:priority-beta", originalAmount: "7/3", amount: "13/5" };
const generation = 5;
const active = () => ({ status: "current", generation, epoch: "fixture:launch-replacement-activated", manifest: "e".repeat(64),
  posting: false, expires: new Date(Date.now() + 120_000).toISOString(), summary: { corrected: 1 }, records: null,
  reconciliation: [{ ...row, privateNote: "outside review scope" }] });
function bind(value) {
  env.NATIVE_FICTIONAL_RECOGNITION_READ = { fetch: async () => Response.json(value) };
}
const read = (suffix = "") => GET(new Request(`http://local.invalid/api/activation-review${suffix}`));

await test("review only renders bounded fictional reconciliation from a live aggregate", async () => {
  bind(active());
  const response = await read();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const body = await response.json();
  assert.deepEqual(body.reconciliation, [row]);
  assert.ok(Date.parse(body.expires) <= Date.now() + 30_000);
  const stale = { status: "stale", generation };
  for (const result of [{ ...active(), ...stale }, { ...active(), expires: new Date(0).toISOString() }]) {
    bind(result);
    assert.deepEqual(await (await read()).json(), stale);
  }
});

await test("review rejects mixed generations, live posting, unsafe rows and misplaced reconciliation", async () => {
  bind(active());
  assert.equal((await read("?generation=4")).status, 503);
  bind({ ...active(), summary: null, records: [] });
  assert.equal((await read("?scope=profile&key=fixture:priority-alpha")).status, 503);
  for (const invalid of [{ posting: true }, { expires: false }, { reconciliation: [row, row] },
    { reconciliation: [{ ...row, receipt: "unreviewed-record" }] }, { reconciliation: [{ ...row, kind: "residual" }] },
    { reconciliation: [{ ...row, recognizedContributor: [row.recognizedContributor] }] }]) {
    bind({ ...active(), ...invalid });
    assert.equal((await read()).status, 503);
  }
});
