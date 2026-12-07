/* No13-C1 fixed comparison: local browser, not device or public-network measurements. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root='http://127.0.0.1:8765';
const files=['index.html','assets/gemi-reporter.js','assets/press-roles.js'];
const ready=async p=>{
  await p.locator('#ochap-global-reporter-switch').waitFor({state:'attached'});
  await p.waitForFunction(()=>!!window.OchaPHitReporters&&document.querySelectorAll('#cards > article[id]').length>0);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
};
const rendered=p=>p.locator('#cards > article .ochap-gemi-pane > *').evaluateAll(nodes=>new Set(nodes.map(n=>n.parentElement)).size);
const detailCount=p=>p.locator('#cards > article .ochap-gemi-pane *').count();
const race=p=>p.locator('#cards > article[id]').first();
async function copy(p,a,mode){
  const menu=a.locator('.ochap-copy-menu');
  if(!await menu.evaluate(e=>e.open))await menu.locator('summary').click();
  const b=menu.getByRole('button',{name:mode+'をコピー',exact:true});
  await b.click();
  await p.waitForFunction(()=>typeof window.__copy==='string');
  const s=await p.evaluate(()=>{const s=window.__copy;delete window.__copy;return s});
  return s;
}
async function pageFor(browser,old,date,slow=false){
  const page=await browser.newPage({viewport:{width:393,height:852},timezoneId:'Asia/Tokyo'});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__copy=text}}});
    window.__longTasks=[];
    try{new PerformanceObserver(list=>window.__longTasks.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true})}catch(_){}
  });
  for(const path of files){
    const bytes=fs.readFileSync((old?'baseline/':'')+path);
    await page.route(url=>url.pathname.endsWith('/'+path),route=>route.fulfill({status:200,contentType:path.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:bytes}));
  }
  if(slow){const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
  const t=Date.now();await page.goto(root+'/index.html?date='+date);await ready(page);
  return {page,ms:Date.now()-t,panes:await rendered(page),nodes:await detailCount(page),longest:await page.evaluate(()=>Math.max(0,...window.__longTasks))};
}
(async()=>{
  const browser=await chromium.launch();
  try{
    const before=await pageFor(browser,true,'2026-12-07',true);
    const after=await pageFor(browser,false,'2026-12-07',true);
    const p=after.page,q=before.page;
    assert.equal(await p.locator('#cards > article[id]').count(),132);
    assert.equal(before.panes,132);assert.equal(after.panes,0);assert.equal(after.nodes,0);
    console.log('PERF_FIXED_PAIR',JSON.stringify({before:{ms:before.ms,panes:before.panes,nodes:before.nodes,longest:before.longest},after:{ms:after.ms,panes:after.panes,nodes:after.nodes,longest:after.longest}}));
    const a=race(p),b=race(q);
    const id=await a.getAttribute('id');assert.equal(id,await b.getAttribute('id'));
    // Copy the hidden/unrendered reporter without changing the active view.
    for(const mode of ['お茶P','Gemi兄','両記者']){
      const [expected,actual]=await Promise.all([copy(q,b,mode),copy(p,a,mode)]);
      assert.equal(actual,expected,mode+' complete editorial bytes');
      assert(actual.includes('本線'));
    }
    assert.equal(await rendered(p),1);
    assert.notEqual(await a.getAttribute('data-ochap-reporter-active'),'gemi');
    await a.locator('.ochap-copy-menu summary').click();
    const pane=a.locator('.ochap-gemi-pane');
    await pane.evaluate(e=>{e.firstElementChild.dataset.no13Keep='1'});
    await a.locator('.ochap-report-tabs button').nth(1).click();
    await pane.locator('.picks').waitFor();
    await a.locator('.ochap-report-tabs button').nth(0).click();
    assert.equal(await rendered(p),1);
    assert.equal(await pane.locator('[data-no13-keep="1"]').count(),1);
    const second=p.locator('#cards > article[id]').nth(1);
    await second.locator('.ochap-report-tabs button').nth(1).click();
    await second.locator('.ochap-gemi-pane .picks').waitFor();
    assert.equal(await rendered(p),2);
    const [expectedForecasts,actualForecasts]=await Promise.all([q,p].map(x=>x.evaluate(async()=>window.OchaPHitReporters.load('2026-12-07'))));
    assert.deepEqual(actualForecasts,expectedForecasts);
    assert.equal(Object.values(actualForecasts).filter(x=>x.gemi).length,132);
    await p.getByRole('button',{name:'全レースをGemi兄記者に切り替え'}).click();
    assert.equal(await p.locator('#cards > article[data-ochap-reporter-active="gemi"]').count(),132);
    assert.equal(await rendered(p),132);
    await p.getByRole('button',{name:'全レースをお茶P記者に切り替え'}).click();
    assert.equal(await p.locator('#cards > article[data-ochap-reporter-active="ocha"]').count(),132);
    assert.equal(await rendered(p),132); // reuse, do not rebuild after explicit all
    assert.equal(await pane.locator('[data-no13-keep="1"]').count(),1);
    await p.getByRole('button',{name:'結果速報',exact:true}).click();
    await p.locator('.lr-dashboard').waitFor();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.close();await q.close();
    console.log('PASS: initial zero, exact 3 copy modes, one/two demand, reuse, 132/132 global switch and result attribution');
    const old=await pageFor(browser,false,'2026-11-16');
    const h=old.page;
    assert.equal(old.panes,0);
    const search=h.getByRole('searchbox',{name:'検索',exact:true});
    for(const value of ['4464','４４６４','山下友貴']){
      await search.fill(value);
      assert.deepEqual(await h.locator('#cards > article:visible').evaluateAll(a=>a.map(x=>x.id)),['v18-r1','v18-r12']);
    }
    await search.fill('');
    await h.getByRole('combobox',{name:'場を選ぶ'}).selectOption('18');
    await h.getByRole('combobox',{name:'レースを選ぶ'}).selectOption('12');
    const restored=h.locator('#v18-r12');
    await restored.locator('.ochap-report-tabs button').nth(1).click();
    await restored.locator('.ochap-gemi-pane .picks').waitFor();
    await h.waitForFunction(()=>JSON.parse(localStorage.getItem('ochap.reader.last-race.v1')||'{}').reporter==='gemi');
    await h.reload();await ready(h);
    await restored.locator('.ochap-gemi-pane .picks').waitFor();
    assert.equal(await restored.getAttribute('data-ochap-reporter-active'),'gemi');
    assert.equal(await h.locator('#venue').inputValue(),'18');
    assert.equal(await h.locator('#race').inputValue(),'12');
    assert.equal(await rendered(h),1);
    await h.close();
    console.log('PASS: legacy edition, name/registration search, selected race and reporter reload restoration');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
