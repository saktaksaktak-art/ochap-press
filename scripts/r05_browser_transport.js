// Candidate-only browser functions; injected into the existing reporter closure.
// The pure assessPacket function is generated from the already tested Node audit.
const MAX_R05_BYTES=32*1024*1024;
let r05Packet=null,r05Projection=null,r05Blocked=false,r05Attempted=false;
const r05Decisions=new Map();
function r05Issue(){
  const hits=(window.__OCHAP_ISSUE_INDEX__?.issues||[]).filter(x=>x.date===issueDate);
  if(hits.length>1)return null;
  return hits[0]||{date:issueDate};
}
async function r05Decode(bytes,encoding){
  let raw=bytes;
  if(encoding==='gzip'){
    const clean=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\s/g,'');
    if(!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)||clean.length%4||clean.length>MAX_R05_BYTES)throw Error('gzip envelope');
    const stream=new Blob([Uint8Array.from(atob(clean),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader=stream.getReader();let count=0;const chunks=[];
    try{
      while(true){const {value,done}=await reader.read();if(done)break;count+=value.length;if(count>MAX_R05_BYTES)throw Error('gzip limit');chunks.push(value);}
    }finally{await reader.cancel().catch(()=>{});}
    raw=new Uint8Array(count);let offset=0;for(const x of chunks){raw.set(x,offset);offset+=x.length;}
  }
  if(raw.length>MAX_R05_BYTES)throw Error('payload limit');
  const sha256=window.crypto?.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join(''):null;
  const issue=r05Issue();
  if(validSha(issue?.gemi_public_payload_sha256)&&validSha(sha256)&&issue.gemi_public_payload_sha256!==sha256){
    r05Blocked=true;return null; // Known mismatch: never try a different transport.
  }
  const meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!meta||meta.date!==issueDate||meta.reporter!=='gemi'||!meta.races||typeof meta.races!=='object'||Array.isArray(meta.races))throw Error('payload identity');
  return {meta,sha256};
}
function r05Decision(rid){
  const key=normRace(rid);
  if(!r05Decisions.has(key)){
    const d=r05Blocked?{display:false,blocked:true,status:'MISMATCH_ABORT'}:r05Packet?assessPacket(r05Packet,r05Issue(),r05Projection,key):{display:false,blocked:false,status:'UNVERIFIED_HOLD'};
    r05Decisions.set(key,d);
  }
  return r05Decisions.get(key);
}
async function loadGemiIssueData(date){
  const issue=r05Issue();
  if(!issue){r05Attempted=true;return null;}
  for(const [path,encoding] of [[`./data/gemi/${date}.json`,'plain'],[`./data/gemi/${date}.json.gz.b64.txt`,'gzip']]){
    try{
      const resp=await fetch(path,{cache:'no-store'});
      if(!resp.ok)continue;
      const packet=await r05Decode(new Uint8Array(await resp.arrayBuffer()),encoding);
      if(r05Blocked)break;
      if(packet&&Object.keys(packet.meta.races).length){r05Packet=packet;break;}
    }catch(_){}
  }
  if(!r05Blocked&&!r05Packet){
    const inline=document.getElementById('ochap-gemi-payload');
    if(inline?.textContent)try{r05Packet=await r05Decode(new TextEncoder().encode(inline.textContent),'gzip');}catch(_){}
  }
  if(r05Packet&&!r05Blocked&&(r05Packet.meta.comparison_policy===POLICY||issue.comparison_policy===POLICY)){
    try{const resp=await fetch(`./data/consensus/${date}.json`,{cache:'no-store'});if(resp.ok)r05Projection=await resp.json();}catch(_){}
  }
  r05Attempted=true;r05Decisions.clear();
  return r05Blocked?null:r05Packet?.meta||null;
}
