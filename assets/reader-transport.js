/* No13-B: reader-only, page-local transport. Never authorizes publication or BC. */
(() => {
  'use strict';
  if(window.OchaPReaderTransport)return;
  const results=new Map(), gemi=new Map();
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
  const now=()=>Date.now();
  // Short reuse only; existing callers retain their own refresh cadence and validation.
  // Failure is never cached as a successful empty result.
  function readResult(date,{force=false}={}){
    if(!validDate(date))return Promise.resolve(null);
    let slot=results.get(date);
    if(slot?.pending)return slot.pending;
    if(!force&&slot?.value&&now()-slot.at<10000)return Promise.resolve(slot.value);
    slot={};results.set(date,slot);
    slot.pending=Promise.resolve().then(async()=>{
      try{
        const response=await fetch('./data/public-results/'+date+'.json',{cache:'no-store'});
        if(!response.ok)return null;
        const doc=await response.json();
        if(doc?.schema_version!=='1.0'||doc.date!==date||!Array.isArray(doc.races))return null;
        slot.value=doc;slot.at=now();return doc;
      }catch(_){return null;}
      finally{slot.pending=null;if(!slot.value&&results.get(date)===slot)results.delete(date);}
    });
    return slot.pending;
  }
  const validPath=(date,path)=>validDate(date)&&(path==='data/gemi/'+date+'.json'||path==='data/gemi/'+date+'.json.gz.b64.txt');
  async function decodeGemi(path,date){
    const response=await fetch('./'+path,{cache:'no-store'});
    if(!response.ok)return null;
    let bytes;
    if(path.endsWith('.gz.b64.txt')){
      const ascii=(await response.text()).replace(/\s+/g,'');
      if(!/^[A-Za-z0-9+/=]+$/.test(ascii)||!('DecompressionStream' in window))return null;
      const packed=Uint8Array.from(atob(ascii),c=>c.charCodeAt(0));
      bytes=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }else bytes=await response.arrayBuffer();
    const doc=JSON.parse(new TextDecoder().decode(bytes));
    if(doc?.date!==date||doc.reporter!=='gemi'||!doc.races||typeof doc.races!=='object'||Array.isArray(doc.races)||!Object.keys(doc.races).length)return null;
    return {doc,bytes};
  }
  function readGemi(date,path){
    if(!validPath(date,path))return Promise.resolve(null);
    const key=path, old=gemi.get(key);
    if(old?.pending)return old.pending;
    if(old?.value)return Promise.resolve(old.value);
    if(old?.failedAt!==undefined&&now()-old.failedAt<10000)return Promise.resolve(null);
    const slot={};gemi.set(key,slot);
    slot.pending=Promise.resolve().then(async()=>{
      try{
        const value=await decodeGemi(path,date);
        if(!value)return null;
        slot.value=value;
        try{window.dispatchEvent(new CustomEvent('ochap:gemi-transport-ready',{detail:{date,path,doc:value.doc}}));}catch(_){}
        return value;
      }catch(_){return null;}
      finally{slot.pending=null;if(!slot.value)slot.failedAt=now();}
    });
    return slot.pending;
  }
  window.OchaPReaderTransport=Object.freeze({readResult,readGemi,validPath});
})();
