import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [app, output, address, receipt, contributor, total, share] = process.argv.slice(2);
assert(app && output && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(address ?? ''));
assert(/^[a-z0-9][a-z0-9-]{0,63}$/.test(receipt ?? ''));
assert(/^(?:fixture|fictional)-[a-z0-9-]{1,28}$/.test(contributor ?? ''));
assert([total, share].every(value => /^(?:0|[1-9][0-9]{0,35})\/[1-9][0-9]{0,35}$/.test(value ?? '')));
await mkdir(output, {recursive:true});
const {webkit} = createRequire(resolve(app,'package.json'))('playwright');
const browser = await webkit.launch({headless:true,timeout:15_000});
try {
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.route('**/*', route => new URL(route.request().url()).origin === address ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const enrolled = await page.request.get(address + '/api/recognition?' + new URLSearchParams({scope:'receipt',key:receipt}));
  assert.equal(enrolled.status(),200);
  assert.match(enrolled.headers()['cache-control'],/no-store/);
  const {status,records} = await enrolled.json();
  assert.equal(status,'current');
  assert.equal(records.length,1);
  const item = records[0];
  assert.equal(item.id,receipt);
  assert.equal(item.accounting,'unposted');
  assert.deepEqual(item.allocation,[]);
  assert.equal(item.valuation.amount,total);
  assert.equal(item.fictionalAccrual.amount,total);
  assert.equal(item.fictionalAccrual.allocation.find(line=>line.beneficiary===contributor)?.amount,share);
  const automatic = await page.request.get(address + '/api/recognition?scope=receipt&key=fictional-exact-support');
  assert.equal((await automatic.json()).status,'unavailable');

  await page.goto(address + '/a/' + contributor,{waitUntil:'domcontentloaded'});
  const view = page.locator('#recognition');
  const visibleShare = share.replace(/\/1$/,'');
  await view.getByText(`This account’s fictional share · ${visibleShare} proposed units`,{exact:true}).waitFor();
  await view.getByRole('link',{name:item.title,exact:true}).click();
  await page.waitForURL('**/contributions/' + receipt);
  const visibleTotal = total.replace(/\/1$/,'');
  await view.getByText(`${visibleTotal} exact proposed units in a disposable journal.`,{exact:true}).waitFor();
  assert.equal(await view.getByText('Posted award total',{exact:true}).count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path:resolve(output,'native-scorer-handoff-mobile.png')});
  const report = {browser:browser.version(),receipt,contributor,total,share,posting:false,
    actualNativeReceipt:true,ordinaryPortfolio:true,defaultTypedSeedUnavailable:true};
  await writeFile(resolve(output,'native-scorer-handoff-webkit.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally { await browser.close(); }
