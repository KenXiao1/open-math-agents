import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [app, address, oraclePath, query, output, mode] = process.argv.slice(2);
assert(app && oraclePath && query && output && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(address ?? ''));
assert(mode === undefined || mode === '--typed-control');
const typedControl = mode === '--typed-control';
const oracle = JSON.parse(await readFile(oraclePath, 'utf8'));
if (!typedControl) assert.equal(oracle.case, 'A06-new-origin-pair');
const {receipt, target, collective, allocation, title} = oracle.nativeOracle;
assert(/^[a-z0-9][a-z0-9-]{0,63}$/.test(receipt));
assert(/^[A-Za-z0-9_.'-]{1,300}$/.test(target));
const shares = Object.entries(allocation).map(([beneficiary, amount]) => ({beneficiary, amount}));
assert(shares.length >= 2 && shares.every(({beneficiary, amount}) =>
  /^(?:fixture|fictional)-[a-z0-9][a-z0-9-]*$/.test(beneficiary) && /^\d+\/[1-9]\d*$/.test(amount)));
const [{beneficiary, amount: share}] = shares;
const format = exact => exact.replace(/\/1$/, '');

const {webkit} = createRequire(resolve(app, 'package.json'))('playwright');
await mkdir(output, {recursive:true});
const browser = await webkit.launch({headless:true, timeout:15_000});
try {
  const screen = [];
  for (const [view, width, height] of [['desktop', 1440, 950], ['mobile', 390, 844]]) {
    const context = await browser.newContext({viewport:{width,height}, isMobile:view==='mobile',
      hasTouch:view==='mobile', serviceWorkers:'block'});
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === address ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      async function recognition(scope, key) {
        const response = await page.request.get(address + '/api/recognition?' + new URLSearchParams({scope,key}));
        assert.equal(response.status(), 200);
        assert.match(response.headers()['cache-control'], /no-store/);
        return response.json();
      }
      const record = (await recognition('receipt', receipt)).records[0];
      assert.equal(record.id, receipt);
      assert.equal(record.target, target);
      assert.equal(record.accounting, 'unposted');
      assert.deepEqual(record.allocation, []);
      assert.equal(record.valuation.amount, collective);
      assert.equal(record.fictionalAccrual.amount, collective);
      assert.deepEqual(record.fictionalAccrual.allocation.toSorted((a,b) => a.beneficiary.localeCompare(b.beneficiary)),
        shares.toSorted((a,b) => a.beneficiary.localeCompare(b.beneficiary)));
      if (!typedControl) assert.equal((await recognition('receipt','fictional-exact-support')).status,'unavailable');

      await page.goto(address + '/', {waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => Object.keys(document.querySelector('input[aria-label="Search problems"]') ?? {})
        .some(key => key.startsWith('__reactProps$')));
      await page.getByRole('searchbox',{name:'Search problems'}).fill(query);
      const problemPath = '/p/' + encodeURIComponent(target);
      await page.locator(`a[href="${problemPath}"]`).last().click();
      await page.waitForURL(address + problemPath);
      assert(await page.locator('math').count() > 0);
      const panel = page.locator('#recognition');
      await panel.getByRole('heading',{name:'Research support and recognition'}).waitFor();
      await panel.getByText('Checked for this scope', {exact:false}).first().waitFor();
      await panel.getByRole('link',{name:title,exact:true}).click();
      await page.waitForURL(address + '/contributions/' + receipt);
      await panel.getByText(`${format(collective)} exact proposed units in a disposable journal.`,{exact:true}).waitFor();
      await panel.getByText('Policy version',{exact:true}).click();
      await panel.getByText('Fictional exact accrual',{exact:true}).waitFor();
      assert.equal(await panel.getByText('Posted award total',{exact:true}).count(),0);
      await panel.getByRole('link',{name:'@' + beneficiary,exact:true}).last().click();
      await page.waitForURL(address + '/a/' + beneficiary);
      await panel.getByText(`This account’s fictional share · ${format(share)} proposed units`,{exact:true}).waitFor();
      await panel.getByText('The source covers only part of the available history on this page.',{exact:false}).waitFor();
      const scoped = (await recognition('contributor', beneficiary)).records.find(row=>row.id === receipt);
      assert.deepEqual(scoped.fictionalAccrual.allocation,[{beneficiary,amount:share}]);
      assert.equal(scoped.fictionalAccrual.allocationComplete,false);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path:resolve(output,`${view}-contributor.png`)});
      if (!typedControl) {
        const guide = await page.goto(address + '/points?example=current-category#comparison', {waitUntil:'domcontentloaded'});
        assert.equal(guide?.status(), 200);
        const comparison = page.getByRole('region',{name:'Proposed policy comparison'});
        const additive = comparison.getByRole('row',{name:/Category additive proposal/});
        const nonlinear = comparison.getByRole('row',{name:/Category nonlinear challenger/});
        await additive.waitFor();
        assert.deepEqual(await additive.getByRole('cell').allTextContents(), ['5/3','10/3','5/3']);
        assert.deepEqual(await nonlinear.getByRole('cell').allTextContents(), ['5/3','5','10/3']);
        await page.screenshot({path:resolve(output,`${view}-current-category.png`)});
      }
      screen.push({view,width,height,homeToProblemToReceiptToPolicyToProfile:true,currentCategoryGuide:!typedControl});
    } finally { await context.close(); }
  }
  const result = {browser:browser.version(), realm:'fictional-only', typedControl, posting:false, receipt, collective, allocation, screen};
  await writeFile(resolve(output,'journey.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
