/* No.12-B changed-path checks; local published-shape viewer, not a physical device. */
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const root='http://127.0.0.1:8765';
(async()=>{
  for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
    const browser=await engine.launch({headless:true});
    try{
      for(const width of [393,820,1180]){
        const page=await browser.newPage({viewport:{width,height:852}});
        try{
          await page.goto(root+'/bc-heatmap.html');
          await page.waitForSelector('#matrix tbody .cell');
          assert.equal(await page.locator('#matrix tbody .cell').count(),288);
          const before=await page.locator('#matrix tbody .cell').first().boundingBox();
          assert(before.height>=44,name+' '+width+' full matrix height');
          await page.getByRole('button',{name:'1〜6R（拡大）'}).click();
          assert.equal(await page.locator('#matrix tbody .cell').count(),144);
          const after=await page.locator('#matrix tbody .cell').first().boundingBox();
          assert(after.width>before.width && after.height>=44,name+' '+width+' enlarged cells');
          await page.locator('#matrix tbody .cell').first().click();
          assert.notEqual(await page.locator('#detailTitle').innerText(),'全国集計｜24場・288区分');
          await page.getByRole('button',{name:'7〜12R（拡大）'}).click();
          assert.equal(await page.locator('#matrix thead th').nth(1).innerText(),'7R');
          await page.getByRole('button',{name:'全12R'}).click();
          assert.equal(await page.locator('#matrix tbody .cell').count(),288);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          console.log(name,width,'heatmap',before.width,before.height,'=>',after.width,after.height);
          await page.goto(root+'/index.html?date=2026-12-07');
          await page.waitForSelector('#ochap-issue-datebar');
          await page.waitForSelector('.ochap-copy-menu>summary');
          const sizes=await page.evaluate(()=>{
            const sels=['#ochap-issue-datebar select','#ochap-issue-datebar button','.ochap-copy-menu>summary','.ochap-report-tabs button'];
            return sels.map(s=>{const el=[...document.querySelectorAll(s)].find(x=>x.getClientRects().length);return [s,el?.getBoundingClientRect().height]});
          });
          for(const [s,h] of sizes) assert(h>=44,name+' '+width+' '+s+' height '+h);
          const copy=page.locator('.ochap-copy-menu>summary:visible').first();
          await copy.click();
          assert.equal(await copy.evaluate(x=>x.parentElement.open),true);
          await copy.click();
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          // Fault injection simulates WebKit empty values, never claimed as actual native history failure.
          const historyResult=await page.evaluate(async()=>{
            const v=document.getElementById('venue'),r=document.getElementById('race');
            const before=[v.value,r.value];
            window.dispatchEvent(new Event('pagehide'));
            v.value='__missing__';r.value='__missing__';
            window.dispatchEvent(new PopStateEvent('popstate'));
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            return {before,after:[v.value,r.value]};
          });
          assert.deepEqual(historyResult.after,historyResult.before);
          console.log(name,width,'reader targets and injected history',JSON.stringify(sizes),JSON.stringify(historyResult));
        }finally{await page.close()}
      }
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
