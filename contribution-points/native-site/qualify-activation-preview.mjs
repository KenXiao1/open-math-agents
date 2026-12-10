import assert from "node:assert/strict";
import { access, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const [app, origin, output] = process.argv.slice(2);
assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/);
const { webkit } = createRequire(resolve(app, "package.json"))("playwright");
await mkdir(output, { recursive: true });
const browser = await webkit.launch({ headless: true });
const detail = "/points/review", api = "/api/activation-review";
const person = encodeURIComponent("fixture:fixture-author");
const problem = encodeURIComponent("fixture:problem-erdos17.erdos_17");
const evidence = { browser: browser.version(), observations: [] };
const control = resolve(dirname(app), "recognition-transition");

async function signal(action) {
  await writeFile(resolve(control, `${action}.request`), "", { flag: "wx", mode: 0o600 });
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await access(resolve(control, `${action}.done`));
      return;
    } catch { await delay(50); }
  }
  throw new Error(`Missing owned activation acknowledgement for ${action}`);
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 950 }, serviceWorkers: "block" });
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  for (const context of [desktop, mobile]) await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await desktop.newPage();
  const narrow = await mobile.newPage();
  async function get(query = "") {
    const response = await page.request.get(origin + api + query);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["cache-control"], /no-store/);
    return response.json();
  }
  async function view(browserPage, query, expected) {
    await browserPage.goto(origin + detail + query, { waitUntil: "domcontentloaded" });
    const panel = browserPage.locator("[data-activation-projection]");
    await panel.getByRole("status").filter({ hasText: expected }).waitFor({ timeout: 10_000 });
    assert.ok(await browserPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    return panel;
  }

  const firstPanel = await view(page, "", "Candidate generation 1");
  const first = await get();
  assert.equal(first.posting, false);
  assert.deepEqual(first.summary, { held: 1, recognized: 12 });
  const initialProfile = await get(`?scope=profile&key=${person}&generation=1`);
  const initialProblem = await get(`?scope=problem&key=${problem}&generation=1`);
  assert.equal(initialProfile.manifest, first.manifest);
  assert.equal(initialProblem.manifest, first.manifest);
  assert.ok(initialProfile.records.length);
  assert.equal(initialProblem.records.length, 12);
  assert.ok(initialProblem.next);
  const second = await get(`?scope=problem&key=${problem}&generation=1&after=${encodeURIComponent(initialProblem.next)}`);
  assert.equal(second.records.length, 1);
  assert.equal(second.next, null);
  assert.equal(new Set([...initialProblem.records, ...second.records].map(({ item }) => item)).size, 13);
  assert.equal((await page.request.get(origin + api + `?scope=problem&key=${problem}&after=${encodeURIComponent(initialProblem.next)}`)).status(), 400);
  await firstPanel.getByLabel("Fictional key").fill("fixture:fixture-author");
  await Promise.all([page.waitForURL(/scope=profile/), firstPanel.getByRole("button", { name: "Read rehearsal records" }).click()]);
  await page.locator("[data-activation-projection]").getByRole("status").filter({ hasText: "Candidate generation 1" }).waitFor();
  assert.ok(new URL(page.url()).searchParams.get("generation") === "1");
  await page.locator("[data-activation-projection] li").first().waitFor();
  await view(page, `?scope=problem&key=${problem}&generation=1`, "Candidate generation 1");
  await Promise.all([page.waitForURL(/after=/), page.getByText("Next rehearsal records", { exact: true }).click()]);
  await page.locator("[data-activation-projection]").getByRole("status").filter({ hasText: "Candidate generation 1" }).waitFor();
  await page.locator("[data-activation-projection] li").first().waitFor();
  assert.equal(await page.locator("[data-activation-projection] li").count(), 1);
  evidence.observations.push("Initial desktop form and aggregate, profile and problem use one committed nonposting generation. Both pages account for all 13 problem records.");

  await signal("advance");
  const next = await get();
  assert.equal(next.generation, 2);
  assert.deepEqual(next.summary, { corrected: 1, recognized: 12 });
  assert.notEqual(first.manifest, next.manifest);
  await view(narrow, `?scope=problem&key=${problem}&generation=1`, "The rehearsal generation changed");
  const nextPanel = await view(narrow, `?scope=problem&key=${problem}&generation=2`, "Candidate generation 2");
  assert.match(await nextPanel.innerText(), /corrected/);
  await narrow.screenshot({ path: `${output}/activation-mobile.png`, fullPage: true });
  evidence.observations.push("New mobile problem reads the corrected generation while old generation returns changed.");

  await signal("rollback");
  const restored = await get();
  assert.equal(restored.generation, 3);
  assert.equal(restored.manifest, first.manifest);
  assert.deepEqual(restored.summary, first.summary);
  for (const cut of [1, 2]) assert.deepEqual(await get(`?generation=${cut}`), { status: "changed", generation: 3 });
  await view(page, "", "Candidate generation 3");
  await page.screenshot({ path: `${output}/activation-desktop.png`, fullPage: true });
  assert.equal((await page.request.post(origin + api)).status(), 405);
  assert.equal((await page.request.get(origin + api + "?scope=profile&key=genuine")).status(), 400);
  evidence.observations.push("Rollback restored prior values under a new generation and refused both stale cuts. Ordinary route refuses writes and nonfixture keys.");
  await signal("correct");
  assert.deepEqual(await get(), { status: "stale", generation: 3 });
  await view(narrow, "", "Current candidate records are withheld");
  await signal("publish");
  await signal("withdraw");
  evidence.observations.push("An actual exact journal correction in the same disposable database held the previous activation view for a new approved cut.");
  await writeFile(`${output}/activation-preview-results.json`, JSON.stringify({ ...evidence, first, next, restored }, null, 2) + "\n");
} finally { await browser.close(); }
