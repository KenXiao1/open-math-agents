import assert from 'node:assert/strict';
import {access, mkdir, writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {dirname, resolve} from 'node:path';
import {createRequire} from 'node:module';

const [nativeRoot, output, address, historyMode] = process.argv.slice(2);
if (!nativeRoot || !output || !/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(address ?? '')) {
  throw new Error('Provide the staged native root, output directory and exact loopback origin');
}
const {webkit} = createRequire(resolve(nativeRoot, 'package.json'))('playwright');
const transitions = historyMode === 'transition';
const integrated = historyMode === 'integrated' || transitions;
await mkdir(output, {recursive: true});
const browser = await webkit.launch({headless: true, timeout: 15_000});
const evidence = {browser: browser.version(), checks: [], searchCycles: []};

async function measured(name, check) {
  const started = performance.now();
  try {
    await check();
    evidence.checks.push({name, passed: true, elapsedMs: Math.round(performance.now()-started)});
  } catch (error) {
    evidence.checks.push({name, passed: false, error: String(error), elapsedMs: Math.round(performance.now()-started)});
  }
}

async function go(page, path) {
  const result = await page.goto(address + path, {waitUntil:'domcontentloaded'});
  assert.equal(result?.status(), 200);
}
const screenshot = (page, label) => page.screenshot({path:resolve(output, `${label}.png`)});
const waitText = (page, text) => page.getByText(text, {exact:false}).first().waitFor({timeout:10_000});
// Dev mode streams server HTML before React attaches the input's client events.
const waitForInputHydration = (page, selector) => page.waitForFunction(selector =>
  Object.keys(document.querySelector(selector) ?? {}).some(key => key.startsWith('__reactProps$')), selector);

try {
  const desktop = await browser.newPage({viewport:{width:1440,height:950}});
  desktop.setDefaultTimeout(10_000);
  desktop.context().on('page', page => {
    if (page !== desktop) page.close().catch(() => {});
  });
  await desktop.context().route('**/*', route =>
    new URL(route.request().url()).origin === address ? route.continue() : route.abort());
  await measured('Unavailable desk does not establish an empty calendar', async () => {
    await go(desktop, '/calendar');
    await waitText(desktop,'Calendar data is temporarily unavailable');
    assert.equal(await desktop.getByText('Day one has not started yet').count(),0);
    await screenshot(desktop,'native-calendar-desktop');
  });
  await measured('Keyboard reaches the actual certificate picker and announces invalid input', async () => {
    await go(desktop,'/verify');
    await waitForInputHydration(desktop,'textarea[aria-label="Signed certificate JSON"]');
    await desktop.getByRole('textbox',{name:'Signed certificate JSON'}).focus();
    // macOS WebKit uses Option-Tab to include every interactive element.
    await desktop.keyboard.press('Alt+Tab');
    const button = desktop.getByRole('button',{name:'Open a file'});
    assert(await button.evaluate(element => element === document.activeElement));
    const chooser = desktop.waitForEvent('filechooser');
    await desktop.keyboard.press('Enter');
    await (await chooser).setFiles({name:'invalid-certificate.json',mimeType:'application/json',buffer:Buffer.from('{')});
    await waitText(desktop,'This file needs a certificate object and signature');
    assert(await button.evaluate(element => element === document.activeElement));
    await screenshot(desktop,'native-verify-desktop');
  });
  await measured('Sample ordinary problem contains readable mathematics semantics', async () => {
    await go(desktop,'/p/Erdos165.erdos_165');
    await desktop.getByRole('heading',{name:'Erdős Problem 165',level:1}).waitFor();
    assert(await desktop.locator('math').count() > 0);
    await screenshot(desktop,'native-problem-desktop');
  });
  await measured('Native research handoff copies a versioned target and bounded coverage', async () => {
    await go(desktop,'/p/Erdos165.erdos_165');
    const handoff = desktop.locator('#research-handoff');
    await handoff.locator('summary').click();
    const text = await handoff.locator('.prompt code').innerText();
    assert.match(text,/Exact target Erdos165\.erdos_165/);
    assert.match(text,/Lean statement text SHA-256 [0-9a-f]{64}/);
    assert.match(text,/Check the current problem page and each prerequisite/);
    assert(await handoff.getByRole('button',{name:'Copy research handoff'}).isVisible());
    await screenshot(desktop,'native-research-handoff');
  });
  await measured('Board distinguishes missing live results from a measured zero', async () => {
    await go(desktop, '/board');
    await desktop.locator('.callout').filter({hasText:'Result counts are unavailable'}).waitFor();
    await desktop.getByRole('heading', {name:'Board', level:1}).waitFor();
    await screenshot(desktop, 'native-board-desktop');
  });
  await measured('Review filters retain their scope and reject an obsolete queue page', async () => {
    await go(desktop, '/review?section=flags');
    const filter = desktop.getByLabel('Review section');
    assert.equal(await filter.inputValue(), 'flags');
    await desktop.getByRole('heading', {name:'Browse review cases'}).waitFor();
    await go(desktop, '/review?section=flags&flags=2&cut=' + '0'.repeat(64));
    await waitText(desktop, 'The requested queue page has expired or its source records have changed.');
    const restart = desktop.getByRole('link',{name:'Restart browsing from the first page'});
    assert.match(await restart.getAttribute('href'), /section=flags/);
    await restart.click();
    await desktop.waitForURL('**/review?section=flags#queue-results');
    await desktop.getByText('The requested queue page has expired or its source records have changed.',{exact:true}).waitFor({state:'hidden'});
    await screenshot(desktop,'native-review-queue');
  });
  await measured('Points Guide displays all category groups and the checked fictional comparison', async () => {
    await go(desktop, '/points');
    await desktop.getByRole('heading', {name:'Points Guide', level:1}).waitFor();
    const table = desktop.getByRole('region', {name:'Proposed policy comparison'});
    await table.waitFor();
    assert.match(await table.innerText(), /14\/3/);
    assert.equal(await desktop.locator('#categories details').count(), 6);
    await desktop.waitForFunction(() => document.querySelectorAll('#categories li').length === 52);
    await screenshot(desktop, 'native-guide-desktop');
    await desktop.getByLabel('Category, code or task').fill('shorter proof');
    await desktop.getByLabel('Type of work').selectOption('E');
    await desktop.getByRole('button', {name:'Find categories'}).click();
    await desktop.waitForURL('**/points?q=shorter+proof&family=E#categories');
    const category = desktop.getByRole('link',{name:'E01 Meaningfully shorter proof'});
    await category.click();
    await desktop.waitForURL('**/points?q=shorter+proof&family=E&category=E01#category-E01');
    await desktop.locator('#category-E01').getByText('Evidence needed', {exact:true}).waitFor();
    await desktop.getByText('Fictional comparator used for review', {exact:true}).click();
    await desktop.getByText('matched-proof-encoding/v2', {exact:true}).waitFor();
    await desktop.reload({waitUntil:'domcontentloaded'});
    await desktop.locator('#category-E01').getByText('When evidence changes', {exact:true}).waitFor();
    await desktop.goBack({waitUntil:'domcontentloaded'});
    await category.waitFor();
    assert.equal(await desktop.locator('#category-E01').getByText('Evidence needed', {exact:true}).count(), 0);
    await desktop.goForward({waitUntil:'domcontentloaded'});
    await desktop.locator('#category-E01').getByText('Evidence needed', {exact:true}).waitFor();
    await screenshot(desktop, 'native-guide-category-desktop');
    await desktop.getByLabel('Category, code or task').fill('absent-category-935');
    await desktop.getByRole('button', {name:'Find categories'}).click();
    await waitText(desktop, 'No matching categories.');
    await desktop.getByRole('link', {name:'Clear filters'}).click();
    await desktop.waitForURL('**/points#categories');
    await desktop.waitForFunction(() => document.querySelectorAll('#categories li').length === 52);
  });
  await measured('Homepage and Guide lead to the shareable policy simulator with exact engine results', async () => {
    await go(desktop, '/');
    await desktop.locator('#contribution-points').getByRole('link', {name:'Points Guide'}).click();
    await desktop.waitForURL('**/points');
    await desktop.getByRole('navigation', {name:'Points Guide sections'}).getByRole('link', {name:'Policy simulator'}).click();
    await desktop.waitForURL('**/points/simulator');
    const table = desktop.getByRole('region', {name:'Proposed policy comparison'});
    assert.match(await table.getByRole('row', {name:/Category additive proposal/}).innerText(), /5\/3\s+10\/3\s+5\/3/);
    assert.match(await table.getByRole('row', {name:/Category nonlinear challenger/}).innerText(), /5\/3\s+5\s+10\/3/);
    await desktop.getByLabel('Evidence change').selectOption('repeat');
    await desktop.getByLabel('Rule set').selectOption('illustrative');
    await desktop.getByRole('button', {name:'Run comparison'}).click();
    await desktop.waitForURL('**/points/simulator?example=repeat&rules=illustrative#comparison');
    assert.equal(await table.getByRole('cell', {name:'0', exact:true}).count(), 2);
    await desktop.getByLabel('Evidence change').selectOption('outside-window');
    await desktop.getByRole('button', {name:'Run comparison'}).click();
    await table.getByRole('cell', {name:'Held', exact:true}).first().waitFor();
    assert.equal(await table.getByRole('cell', {name:'Held', exact:true}).count(), 2);
    await screenshot(desktop, 'native-simulator-desktop');
    await go(desktop, '/points/simulator?rules=unknown');
    assert.equal(await table.count(), 0);
    await waitText(desktop,'Choose an available rule set and evidence change');

    await go(desktop, '/points/simulator?example=partition&rules=current');
    const filing = desktop.getByRole('region', {name:'One filing compared with two'});
    assert.match(await filing.getByRole('row', {name:/Category additive proposal/}).innerText(), /10\/3\s+5\/3\s+5\/3\s+10\/3/);
    assert.match(await filing.getByRole('row', {name:/Category nonlinear challenger/}).innerText(), /5\s+5\/3\s+10\/3\s+5/);

    await go(desktop, '/points/simulator?example=collaboration&rules=current');
    const shared = desktop.getByRole('region', {name:'Exact fictional shares'});
    assert.match(await shared.getByRole('row', {name:/Category additive proposal/}).innerText(), /10\/9\s+5\/9\s+5\/3/);
    assert.match(await shared.getByRole('row', {name:/Category nonlinear challenger/}).innerText(), /20\/9\s+10\/9\s+10\/3/);
    await screenshot(desktop, 'native-simulator-collaboration');

    await go(desktop, '/points/simulator?example=exceptional&rules=current');
    assert.match(await table.getByRole('row', {name:/Category additive proposal/}).innerText(), /0\s+65\/3\s+65\/3/);
    await waitText(desktop, 'Earlier pricing range held at 13 cases.');
    const corrections = desktop.locator('#corrections');
    assert.match(await corrections.innerText(), /7\/3[\s\S]*13\/5[\s\S]*5\/7/);
  });
  await measured('Historical timeline keeps retrospective observations separate from as-known evidence', async () => {
    await go(desktop, '/points/history');
    if (historyMode !== 'retained' && !integrated) {
      await waitText(desktop, 'The retained historical projection is unavailable');
      return;
    }
    await waitText(desktop, '48 dated observations (21 earlier context, 27 inside the window)');
    await waitText(desktop, '8 selected GitHub pull requests and contains 50 retained observations');
    await waitText(desktop, 'Historical comparison and valuation are held');
    await screenshot(desktop, 'native-history-desktop');
    await go(desktop, '/points/history?mode=as-known');
    await waitText(desktop, 'No retained observations qualify for this selection');
    const api = await desktop.request.get(address + '/api/historical-replay?mode=as-known');
    assert.equal(api.status(), 200);
    assert.equal((await api.json()).counts.confirmed, 0);
    assert.match(api.headers()['cache-control'], /no-store/);
  });
  await measured('A transient catalogue failure offers retry and the real D1 query recovers', async () => {
    await go(desktop,'/');
    await waitForInputHydration(desktop,'input[aria-label="Search problems"]');
    const field = desktop.getByRole('searchbox',{name:'Search problems'});
    let failed = false;
    await desktop.route('**/api/problems?**',async route => {
      const query = new URL(route.request().url()).searchParams;
      if(query.get('q')==='Ramsey' && !failed) {
        failed = true;
        await route.fulfill({status:503,contentType:'application/json',body:'{}'});
      } else await route.continue();
    });
    try {
      await field.fill('Ramsey');
      await waitText(desktop,'Search is temporarily unavailable');
      const retry=desktop.getByRole('button',{name:'Retry search'});
      await retry.click();
      await waitText(desktop,'results in the catalogue search');
      assert.match(new URL(desktop.url()).search,/q=Ramsey/);
      assert.equal(await desktop.getByText('Search is temporarily unavailable').count(),0);
      await screenshot(desktop,'native-search-desktop');
    } finally { await desktop.unroute('**/api/problems?**'); }
  });
  await measured('A superseded page cannot overwrite the latest native catalogue results', async () => {
    await go(desktop,'/');
    await waitForInputHydration(desktop,'input[aria-label="Search problems"]');
    const reference=await desktop.request.get(address+'/api/problems?q=Erdos&limit=1');
    assert.equal(reference.status(),200);
    const oldPage=await reference.json();
    oldPage.items[0].title='Superseded review fixture';
    let acknowledge, release, settle;
    const began=new Promise(resolve => { acknowledge=resolve; });
    const resume=new Promise(resolve => { release=resolve; });
    const settled=new Promise(resolve => { settle=resolve; });
    await desktop.route('**/api/problems?**',async route => {
      const query=new URL(route.request().url()).searchParams;
      if(query.get('q')==='Erdos'){
        acknowledge();
        await resume;
        try { await route.fulfill({json:oldPage}); }
        catch (error) {
          if (!/cancel|abort|intercept|handled/i.test(String(error))) throw error;
        } finally { settle(); }
      } else await route.continue();
    });
    try {
      const field=desktop.getByRole('searchbox',{name:'Search problems'});
      await field.fill('Erdos');
      await Promise.race([began,new Promise((_,reject)=>setTimeout(()=>reject(new Error('older request never started')),6500))]);
      await field.fill('Ramsey');
      await waitText(desktop,'results in the catalogue search');
      release();
      await Promise.race([settled, new Promise((_,reject)=>setTimeout(()=>reject(new Error('older route did not settle')),6500))]);
      await desktop.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await field.inputValue(), 'Ramsey');
      assert.equal(await desktop.getByText('Superseded review fixture').count(),0);
    } finally {
      release();
      await desktop.unroute('**/api/problems?**');
    }
  });
  if (integrated) {
    await measured('A real disposable journal supplies the ordinary profile and linked receipt', async () => {
      await go(desktop, '/a/fixture-author');
      const view = desktop.locator('#recognition');
      await view.getByText('This account’s fictional share · 5/3 proposed units').waitFor();
      await view.getByRole('link',{name:'Fictional exact support example'}).click();
      await desktop.waitForURL('**/contributions/fictional-exact-support');
      await view.getByText('Fictional journal', {exact:true}).waitFor();
      assert.match(await view.innerText(),/7\/3 exact proposed units in a disposable journal/);
      assert.match(await view.innerText(),/fixture-reviewer.*2\/3 proposed units/);
      assert.equal(await view.getByText('Posted award total',{exact:true}).count(),0);
      await view.getByText('Receipt, evidence and policy', {exact:true}).click();
      await view.getByText('Private review fixture', {exact:true}).waitFor();
      await screenshot(desktop,'native-journal-receipt');
      await go(desktop,'/a/fixture-former');
      await view.getByText('Allocation correction recorded for this account.',{exact:false}).waitFor();
      await view.getByText('Role correction recorded for this account.',{exact:false}).first().waitFor();
      assert.equal(await view.getByText('This account’s fictional share',{exact:false}).count(),0);
      const portfolio = view.getByLabel('Filter this page');
      await portfolio.selectOption('pending');
      await view.getByText('Showing 0 of 2 records on this page.', {exact:true}).waitFor();
      await portfolio.selectOption('changed');
      await view.getByText('Showing 2 of 2 records on this page.', {exact:true}).waitFor();
      await screenshot(desktop,'native-journal-former');
    });
    await measured('Native problem and unpriced receipt keep support separate from journal and award', async () => {
      await go(desktop,'/p/Erdos165.erdos_165');
      const view = desktop.locator('#recognition');
      const filter = view.getByLabel('Relationship');
      await filter.selectOption('prerequisite');
      await view.getByText('Fictional review data.', {exact:false}).waitFor();
      const explorer = view.getByRole('region', {name:'Mathematical support'});
      assert.equal(await explorer.locator('strong', {hasText:'Alternative route'}).count(), 0);
      assert.equal(await explorer.locator('strong', {hasText:'Complementary prerequisite'}).count(), 1);
      await filter.selectOption('');
      assert.equal(await explorer.locator('strong', {hasText:'Alternative route'}).count(), 1);
      const status = explorer.getByLabel('Check status');
      await status.selectOption('candidate');
      await explorer.getByText('0 of 2 relationships on this page.', {exact:false}).waitFor();
      await status.selectOption('');
      await explorer.getByText('Fictional example of independently surviving support',{exact:true}).click();
      await explorer.getByText('25 remains supported.',{exact:true}).waitFor();
      await explorer.getByText('65 loses checked support at that cut.',{exact:true}).waitFor();
      await screenshot(desktop,'native-support-explorer');
      await explorer.getByRole('link',{name:'Read contribution receipt fictional-unpriced-support'}).click();
      await view.getByText('Unpriced',{exact:true}).waitFor();
      await view.getByText('Fictional review data.', {exact:false}).waitFor();
      assert.equal(await view.getByText('Fictional journal',{exact:true}).count(),0);
      assert.equal(await view.getByText('Posted award total',{exact:true}).count(),0);
      await screenshot(desktop,'native-unpriced-receipt');
    });
    await measured('An unavailable legacy profile leaves the recognition and submission scopes independent', async () => {
      await go(desktop, '/a/fixture-author');
      assert.equal(await desktop.getByText('No activity yet for this GitHub account.',{exact:false}).count(), 0);
      await desktop.getByRole('navigation',{name:'Profile sections'}).getByRole('link',{name:'Submissions',exact:true}).click();
      await desktop.waitForURL('**/a/fixture-author#submissions');
      await desktop.locator('#submissions').getByRole('heading', {name:'Submissions', exact:true}).waitFor();
      await desktop.locator('#recognition').getByRole('link',{name:'Fictional exact support example'}).waitFor();
    });
    await measured('Selectable policy examples distinguish exact zero from held value', async () => {
      await go(desktop,'/points?example=repeat');
      const table = desktop.getByRole('region',{name:'Proposed policy comparison'});
      assert.equal(await table.getByRole('cell',{name:'0',exact:true}).count(),2);
      await desktop.getByRole('link',{name:'Unresolved receipt window'}).click();
      await table.getByRole('cell',{name:'Held',exact:true}).first().waitFor();
      assert.equal(await table.getByRole('cell',{name:'Held',exact:true}).count(),2);
      await screenshot(desktop,'native-policy-held');
    });
  }
  if (transitions) await measured('Portfolio pending state and forward/backward pagination use real PostgreSQL reads', async () => {
    await go(desktop, '/a/fixture-pager#recognition');
    const view = desktop.locator('#recognition');
    const pending = view.getByRole('link', {name:'Fictional portfolio record 00'});
    await pending.waitFor();
    await view.getByText('Fictional review data.', {exact:false}).waitFor();
    assert.equal(await view.getByText('Recognition review pending · No valuation available', {exact:true}).count(), 1);
    assert.equal(await view.getByRole('listitem').count(), 12);
    const next = view.getByRole('button', {name:'Next contributions'});
    await next.focus();
    await desktop.keyboard.press('Enter');
    await view.getByRole('link', {name:'Fictional portfolio record 12'}).waitFor();
    assert(await next.evaluate(element => element === document.activeElement));
    assert.equal(await view.getByRole('listitem').count(), 1);
    assert.equal(await pending.count(), 0);
    await view.getByRole('button', {name:'Previous contributions'}).click();
    await pending.waitFor();
    assert.equal(await view.getByRole('listitem').count(), 12);
    await pending.click();
    await desktop.waitForURL('**/contributions/fictional-portfolio-00');
    await view.getByText('Recognition review pending',{exact:true}).waitFor();
    await view.getByText('Mathematical checking is pending.',{exact:true}).waitFor();
    assert.equal(await view.getByText('No valuation available', {exact:true}).count(), 1);
    assert.equal(await view.getByText('Fictional journal', {exact:true}).count(), 0);
    await screenshot(desktop, 'native-pending-receipt');
  });
  for (const width of [390,320]) {
    const mobile=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    mobile.setDefaultTimeout(10_000);
    await mobile.context().route('**/*', route =>
      new URL(route.request().url()).origin === address ? route.continue() : route.abort());
    await measured(`Mobile ${width} px catalogue and problem reflow`, async () => {
      for (const path of ['/', '/p/Erdos165.erdos_165']) {
        await go(mobile,path);
        assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert(await mobile.locator('math').count() > 0);
      await screenshot(mobile, `native-problem-${width}`);
    });
    await measured(`Mobile ${width} px certificate file control`, async () => {
      await go(mobile,'/verify');
      assert(await mobile.getByRole('button',{name:'Open a file'}).isVisible());
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot(mobile, `native-verify-${width}`);
    });
    if (integrated) await measured(`Mobile ${width} px exact receipt`, async () => {
      await go(mobile,'/contributions/fictional-exact-support');
      await mobile.getByText('Fictional journal', {exact:true}).waitFor();
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot(mobile, `native-journal-${width}`);
    });
    if (historyMode === 'retained' || integrated) await measured(`Mobile ${width} px history navigation and strict as-known cut`, async () => {
      await go(mobile, '/');
      await mobile.locator('.mobile-menu summary').click();
      await mobile.locator('.mobile-menu').getByRole('link',{name:'Historical timeline',exact:true}).click();
      await mobile.waitForURL('**/points/history');
      await waitText(mobile, '48 dated observations (21 earlier context, 27 inside the window)');
      await waitText(mobile, 'Complete coverage of the five-day window is unknown');
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await mobile.getByLabel('Evidence view').selectOption('as-known');
      await mobile.getByRole('button',{name:'Show timeline'}).click();
      await waitText(mobile, 'No retained observations qualify for this selection');
      assert.equal(await mobile.getByText('50 retained observations',{exact:false}).count(),0);
      await screenshot(mobile, `native-history-strict-${width}`);
    });
    await measured(`Mobile ${width} px simulator reflow and held result`, async () => {
      await go(mobile, '/points/simulator?example=outside-window&rules=current');
      const table = mobile.getByRole('region', {name:'Proposed policy comparison'});
      assert.equal(await table.getByRole('cell',{name:'Held',exact:true}).count(),2);
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot(mobile, `native-simulator-${width}`);
    });
    await measured(`Mobile ${width} px category detail reflow`, async () => {
      await go(mobile, '/points?category=E01#category-E01');
      await mobile.locator('#category-E01').getByText('Evidence needed', {exact:true}).waitFor();
      await mobile.getByText('Fictional comparator used for review', {exact:true}).click();
      await mobile.getByText('canonical-proof-encoding-words-in-matched-task', {exact:true}).waitFor();
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot(mobile, `native-guide-category-${width}`);
    });
    await mobile.close();
  }
  for(const [name,query] of [['one','Erdos'],['two','Ramsey'],['unmatched','aaaaaunmatchedcase123']]){
    const started=performance.now();
    const pages = [];
    for(const offset of [0,30]){
      const response=await desktop.request.get(address+'/api/problems?'+new URLSearchParams({q:query,limit:'30',offset:String(offset)}));
      const body=await response.body(), data=JSON.parse(body);
      assert.equal(response.status(),200);
      assert.equal(data.resultsAvailable,false);
      assert(data.items.length<=30);
      pages.push({bytes:body.length,total:data.total,ids:data.items.map(item=>item.id)});
    }
    assert.equal(pages[0].total,pages[1].total);
    assert.equal(new Set(pages.flatMap(page=>page.ids)).size,pages.flatMap(page=>page.ids).length);
    if(name==='unmatched')assert.equal(pages[0].total,0);
    evidence.searchCycles.push({name,total:pages[0].total,items:pages.map(page=>page.ids.length),
      payloadBytes:pages.reduce((total,page)=>total+page.bytes,0),elapsedMs:Math.round(performance.now()-started)});
  }
  if (transitions) await measured('An actual journal correction, approval and withdrawal update a viewed receipt', async () => {
    const control = resolve(dirname(resolve(nativeRoot)), 'recognition-transition');
    async function apply(action) {
      await writeFile(resolve(control, `${action}.request`), '', {mode:0o600, flag:'wx'});
      const deadline = performance.now() + 8_000;
      while (performance.now() < deadline) {
        try { await access(resolve(control, `${action}.done`)); return; }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error(`The owned fixture did not acknowledge ${action}`);
    }

    await go(desktop, '/contributions/fictional-exact-support');
    const view = desktop.locator('#recognition');
    await view.getByText('7/3 exact proposed units in a disposable journal.').waitFor();
    const refresh = view.getByRole('button', {name:'Refresh current view'});
    const endpoint = '**/api/recognition?scope=receipt&key=fictional-exact-support';
    let captured = false, proceed, settle, checkpoint;
    const hold = new Promise(resolve => { proceed = resolve; });
    const settled = new Promise(resolve => { settle = resolve; });
    const reached = new Promise(resolve => { checkpoint = resolve; });
    await desktop.route(endpoint, async route => {
      if (captured) return route.continue();
      captured = true;
      try {
        const previous = await route.fetch();
        const body = await previous.json();
        checkpoint(body.records?.[0]?.fictionalAccrual?.amount);
        await hold;
        await route.fulfill({response:previous});
      } catch {
        checkpoint(null);
      } finally { settle(); }
    });
    try {
      await refresh.click();
      assert.equal(await Promise.race([reached,new Promise(resolve => setTimeout(() => resolve(null),6500))]), '7/3');
      await apply('correct');
      await refresh.click();
      await view.getByText('This view needs a fresh publication check.', {exact:false}).waitFor();
      proceed();
      await Promise.race([settled,new Promise((_,reject) => setTimeout(() => reject(new Error('Old receipt transport did not settle')),6500))]);
      assert.equal(await view.getByText('7/3 exact proposed units in a disposable journal.').count(),0);
    } finally {
      proceed();
      await desktop.unroute(endpoint);
    }
    await apply('publish');
    await refresh.click();
    await view.getByText('5/3 exact proposed units in a disposable journal.').waitFor();
    assert.equal(await view.getByText('7/3 exact proposed units in a disposable journal.').count(),0);
    await screenshot(desktop,'native-journal-corrected-live');
    await apply('withdraw');
    await refresh.click();
    await view.getByText('The publisher withdrew this view.').waitFor();
    assert.equal(await view.getByText('Fictional journal', {exact:true}).count(),0);
    const response = await desktop.request.get(address + '/api/recognition?scope=receipt&key=fictional-unpriced-support');
    assert.equal((await response.json()).records[0].valuation.state, 'unpriced');
    await screenshot(desktop,'native-journal-withdrawn-live');
  });
  await desktop.close();
} finally {
  await browser.close();
  await writeFile(resolve(output,'native-webkit-results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence));
}
if(evidence.checks.some(check=>!check.passed))process.exitCode=1;
