import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [app, origin, output] = process.argv.slice(2);
assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/);
const { webkit } = createRequire(resolve(app, "package.json"))("playwright");
await mkdir(output, { recursive: true });
const browser = await webkit.launch({ headless: true });
const evidence = { browser: browser.version(), routes: [], blockedOriginRequests: 0 };
const routes = ["/", "/points", "/points/simulator", "/p/Erdos165.erdos_165", "/a/fixture-priority-beta", "/contributions/fictional-priority-replacement", "/contributors"];
try {
  for (const viewport of [{ width: 1440, height: 950 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: "block" });
    await context.route("**/*", route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      evidence.blockedOriginRequests++;
      return route.abort();
    });
    const page = await context.newPage();
    const labels = new Set();
    for (const path of routes) {
      const fetched = [];
      const record = request => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/")) fetched.push(pathname);
      };
      page.on("request", record);
      const response = await page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 25_000 });
      assert.equal(response.status(), 200, path);
      const block = page.locator("[data-review-snapshot]");
      await block.locator("summary", { hasText: "Stale and incomplete archive" }).waitFor({ timeout: 10_000 });
      page.off("request", record);
      assert.equal(fetched.filter(path => path === "/api/review-coverage").length, 1, path);
      assert.ok(!fetched.includes("/api/historical-replay"), `${path} should not download the full replay`);
      labels.add(await block.locator("summary").innerText());
      await block.locator("summary").click();
      const info = await block.innerText();
      for (const expected of ["245,987", "11 partial source lanes", "Independently reconciled source cutoff", "Unestablished", "Last successful genuine refresh", "Unavailable", "Genuine valuation and the proposed leaderboard remain held", "category-additive-marginal-v2"]) assert.ok(info.includes(expected), `${path} lacks ${expected}`);
      assert.equal(Date.parse(await block.locator("time").last().getAttribute("datetime")), Date.parse("2026-12-06T20:34:27Z"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} overflow`);
      if (path === "/contributions/fictional-priority-replacement") {
        await page.screenshot({ path: `${output}/receipt-${viewport.width}.png`, fullPage: true });
      }
      evidence.routes.push({ path, viewport, label: await block.locator("summary").innerText() });
    }
    assert.equal(labels.size, 1, "scoring surfaces must disclose the same retained cut");
    await page.goto(`${origin}/points/history`);
    const timeline = page.getByRole("region", { name: "Observation timeline" });
    await timeline.getByText("48 dated observations", { exact: false }).waitFor();
    assert.ok(await timeline.getByRole("link", { name: "Jump to held observations" }).isVisible());
    await page.screenshot({ path: `${output}/history-${viewport.width}.png`, fullPage: false });
    await page.getByLabel("Evidence view").selectOption("as-known");
    await page.getByRole("button", { name: "Show timeline" }).click();
    await timeline.getByText("No retained observations qualify", { exact: false }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("mode"), "as-known");
    assert.doesNotMatch(await timeline.innerText(), /2026-12-10 06:27:55/);
    await page.goBack();
    await timeline.getByText("48 dated observations", { exact: false }).waitFor();
    await page.goto(`${origin}/points/history?asOf=2026-11-30T12%3A30&asOf=2026-11-30T12%3A31`);
    await timeline.getByText("Choose a valid UTC time", { exact: false }).waitFor();

    const archiveRoute = `${origin}/api/review-coverage`;
    await page.route(archiveRoute, route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(`${origin}/points/review`);
    const coverage = page.getByRole("region", { name: "Retained source coverage" });
    await coverage.getByText("The retained coverage manifest is unavailable", { exact: false }).waitFor();
    assert.equal(await coverage.locator("time").count(), 0);
    const reload = coverage.getByRole("button", { name: "Reload archive coverage" });
    await reload.focus();
    await page.keyboard.press("Enter");
    await coverage.getByText("Stale and incomplete documentary archive", { exact: false }).waitFor();
    assert.ok(await reload.evaluate(button => button === document.activeElement), "retry must retain focus");
    await coverage.getByText("Show source lanes and manifest commitment", { exact: true }).click();
    assert.ok(await coverage.getByText("Review-data revision", { exact: false }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "coverage overflow");
    await page.screenshot({ path: `${output}/coverage-${viewport.width}.png`, fullPage: true });
    await context.close();
  }
  evidence.strictNoLaterData = true;
  evidence.unavailableNoCutoff = true;
  evidence.recoveryRetainsFocus = true;
  evidence.replayUrlAndBack = true;
  await writeFile(`${output}/review-snapshot-results.json`, JSON.stringify(evidence, null, 2) + "\n");
} finally {
  await browser.close();
}
