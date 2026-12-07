const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../assets/reader-mobile-history.js'),'utf8');
const key='ochapReaderHistoryV1', date='2026-12-07';
const snap=(venue='2',race='7',reporter='gemi',hash='')=>({date,venue,race,reporter,hash});
function fixture({boot=null,hash='',state=null,venue='all',race='all',view='forecast',reporter='ocha',navigation='back_forward',cardTop=100}={}){
  let writes=0,redraws=0,clicks=0,scrolls=0;const events={},frames=[];
  const select=(value,options)=>({value,options:options.map(v=>typeof v==='string'?{value:v}:v),addEventListener(n,fn){this[n]=fn},dispatchEvent(){redraws++}});
  const v=select(venue,['all','1','2']),r=select(race,['all','3','7',{value:'9',disabled:true}]);
  const a={dataset:{venue:'2',race:'7',ochapReporterActive:reporter},matches:()=>true,querySelectorAll(){return ['ocha','gemi'].map(x=>({textContent:x==='gemi'?'Gemi兄':'お茶P',getAttribute:()=>String(a.dataset.ochapReporterActive===x),click(){clicks++;a.dataset.ochapReporterActive=x}}))}};
  a.getClientRects=()=>[a.getBoundingClientRect()];
  a.getBoundingClientRect=()=>({top:cardTop,bottom:cardTop+400});
  a.querySelector=()=>({getBoundingClientRect:()=>({bottom:cardTop+80})});
  a.scrollIntoView=()=>{scrolls++;};
  const nav={querySelector:()=>({dataset:{view}})};
  const doc={getElementById:id=>({venue:v,race:r,'ochap-public-roles':nav,'v2-r7':a}[id]||null),querySelectorAll:()=>[a],addEventListener:(n,fn)=>events['doc:'+n]=fn};
  const win={__OCHAP_SELECTED_DATE__:date,__OCHAP_READER_HISTORY_ENTRY__:boot,innerHeight:850,addEventListener:(n,fn)=>events[n]=fn};
  const hist={state,replaceState(s){writes++;this.state=s}};
  new Function('window','document','location','history','performance','requestAnimationFrame','Event',source)(win,doc,{hash},hist,{getEntriesByType:()=>[{type:navigation}]},fn=>frames.push(fn),class {});
  const flush=()=>{while(frames.length)frames.shift()()};
  const fire=(n,e={})=>{events[n](e);flush()};
  flush();
  return {v,r,a,hist,fire,counts:()=>[writes,redraws,clicks],scrollCount:()=>scrolls};
}
const tests=[
 ['boot restores exact filters and reporter',()=>{const f=fixture({boot:snap()});assert(f.v.value==='2'&&f.r.value==='7'&&f.a.dataset.ochapReporterActive==='gemi')}],
 ['popstate restores valid individual selection over all',()=>{const f=fixture();f.fire('popstate',{state:{[key]:snap()}});assert(f.v.value==='2'&&f.r.value==='7')}],
 ['BFCache matching state avoids redraw and reporter click',()=>{const f=fixture({venue:'2',race:'7',reporter:'gemi',state:{[key]:snap()}});f.fire('pageshow',{persisted:true});assert(f.counts().join(',')==='0,0,0')}],
 ['manual all restored',()=>{const f=fixture({venue:'2',race:'7',boot:snap('all','all',null)});assert(f.v.value==='all'&&f.r.value==='all')}],
 ['direct hash outranks incompatible snapshot',()=>{const f=fixture({hash:'#v2-r7',venue:'2',race:'7',boot:snap('1','3','ocha','#v2-r7')});assert(f.v.value==='2'&&f.r.value==='7')}],
 ['invalid selectors recover direct hash target',()=>{const f=fixture({hash:'#v2-r7',venue:'',race:''});f.fire('popstate',{state:null});assert(f.v.value==='2'&&f.r.value==='7')}],
 ['invalid unavailable or disabled options fall back',()=>{const f=fixture({venue:'',race:''});f.fire('popstate',{state:{[key]:snap('bad','9')}});assert(f.v.value==='all'&&f.r.value==='all')}],
 ['other issue state cannot override current filters',()=>{const f=fixture();f.fire('popstate',{state:{[key]:{...snap(),date:'2026-12-06'}}});assert(f.v.value==='all'&&f.r.value==='all')}],
 ['non-forecast view is untouched',()=>{const f=fixture({view:'results',boot:snap()});assert(f.v.value==='all'&&f.r.value==='all')}],
 ['capture preserves unrelated state and skips identical writes',()=>{const f=fixture({venue:'2',race:'7',state:{other:'keep'}});f.fire('pagehide');f.fire('pagehide');assert(f.hist.state.other==='keep'&&f.hist.state[key].venue==='2'&&f.counts()[0]===1)}],
 ['reload scrolls an offscreen saved race into view',()=>{const f=fixture({boot:snap(),navigation:'reload',cardTop:1074});assert.equal(f.scrollCount(),1)}],
 ['reload reveals the heading when only the race card border is visible',()=>{const f=fixture({boot:snap(),navigation:'reload',cardTop:828});assert.equal(f.scrollCount(),1)}],
 ['reload preserves an already visible saved race',()=>{const f=fixture({boot:snap(),navigation:'reload'});assert.equal(f.scrollCount(),0)}],
 ['back and forward preserve the browser scroll position',()=>{const f=fixture({boot:snap(),cardTop:1074});assert.equal(f.scrollCount(),0)}],
 ['reload of a direct link keeps native anchor scrolling',()=>{const hash='#v2-r7';const f=fixture({boot:snap('2','7','gemi',hash),hash,navigation:'reload',cardTop:1074});assert.equal(f.scrollCount(),0)}]
];
for(const [name,fn] of tests){fn();console.log('PASS '+name)}
console.log(tests.length+'/'+tests.length+' PASS');
