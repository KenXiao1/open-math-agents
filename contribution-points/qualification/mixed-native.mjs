/** Check actual native mixed-epoch publication behind the existing guarded launcher. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [app,address,output]=process.argv.slice(2);
assert(app&&output&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(address??''));
const {webkit}=createRequire(resolve(app,'package.json'))('playwright');
const expected={
 'fictional-a01':['5/3','2/3','1/1'],
 'fictional-f03':['5/4','1/2','3/4'],
 'fictional-a01-versioned-equivalent':null,
 'fictional-a01-versioned-partial':null,
 'fictional-a01-versioned-residual':['5/3','2/3','1/1'],
 'fictional-a01-versioned-contradiction':null,
 'fictional-f03-versioned-equivalent':null,
 'fictional-f02-versioned-equivalent':null,
 'fictional-f03-versioned-distinct':['5/4','1/2','3/4'],
};
const target='Erdos165.erdos_165';
const browser=await webkit.launch({headless:true,timeout:15_000});
const evidence={posting:false,webKit:browser.version(),journeys:[],receipts:[]};
await mkdir(output,{recursive:true});
try {
 for(const [name,width,height] of [['desktop',1440,940],['mobile',390,844]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:name==='mobile',hasTouch:name==='mobile',serviceWorkers:'block'});
  try {
   await context.route('**/*',route=>new URL(route.request().url()).origin===address?route.continue():route.abort());
   const page=await context.newPage();
   page.setDefaultTimeout(15_000);
   const endpoint=(scope,key)=>address+'/api/recognition?'+new URLSearchParams({scope,key});
   if(name==='desktop'){
    for(const [receipt,amounts] of Object.entries(expected)){
     const response=await page.request.get(endpoint('receipt',receipt));
     assert.equal(response.status(),200);
     assert.match(response.headers()['cache-control'],/no-store/);
     const packet=await response.json();
     const [record]=packet.records;
     assert.equal(record.id,receipt);
     assert.equal(record.target,target);
     assert.equal(record.accounting,'unposted');
     assert.deepEqual(record.allocation,[]);
     assert.equal(record.valuation.amount,amounts?.[0]??null);
     if(amounts){
      const allocation=Object.fromEntries(record.fictionalAccrual.allocation.map(x=>[x.beneficiary,x.amount]));
      assert.deepEqual(allocation,{'fixture-versioned-alpha':amounts[1],'fixture-versioned-beta':amounts[2]});
     }else{
      assert.equal(record.valuation.state,'unpriced');
      assert.equal(record.fictionalAccrual,undefined);
     }
     evidence.receipts.push({receipt,proposedAmount:record.valuation.amount});
    }
    const readonly=await page.request.post(endpoint('receipt','fictional-a01'));
    assert.equal(readonly.status(),405);
   }
   await page.goto(address,{waitUntil:'domcontentloaded'});
   const search=page.getByRole('searchbox',{name:'Search problems'});
   await search.waitFor();
   await page.waitForFunction(()=>Object.keys(document.querySelector('input[aria-label="Search problems"]')??{})
    .some(key=>key.startsWith('__reactProps$')));
   await search.fill('Erdos 165');
   const problem='/p/'+encodeURIComponent(target);
   await page.locator(`a[href="${problem}"]`).last().click();
   await page.waitForURL(address+problem);
   assert(await page.locator('math').count()>0);
   const panel=page.locator('#recognition');
   await panel.getByRole('link',{name:'New finite special case',exact:true}).click();
   await page.waitForURL(address+'/contributions/fictional-a01-versioned-residual');
   await panel.getByText('5/3 exact proposed units in a disposable journal.').waitFor();
   await panel.getByRole('link',{name:'@fixture-versioned-alpha',exact:true}).last().click();
   await page.waitForURL(url=>url.origin===address&&url.pathname==='/a/fixture-versioned-alpha');
   await panel.getByText('This account’s fictional share · 2/3 proposed units',{exact:true}).first().waitFor();
   await page.goto(address+'/contributions/fictional-a01-versioned-equivalent',{waitUntil:'domcontentloaded'});
   await panel.getByText('Equivalent support adds no new measured coverage.',{exact:false}).first().waitFor();
   assert.equal(await panel.getByText('Fictional journal',{exact:true}).count(),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:resolve(output,name+'-equivalent.png')});
   evidence.journeys.push({name,width,height,homeToProblemToReceiptToContributor:true,separateUnpricedSupport:true});
  } finally {await context.close();}
 }
 await writeFile(resolve(output,'journey.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log(JSON.stringify(evidence));
} finally {await browser.close();}
