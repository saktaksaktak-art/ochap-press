'use strict';
// Isolated Node audit candidate, NOT a live browser or BC writer.
// Exact R05 pure functions reused from d79397c8a9711d8e6cffa809d7b9d137646b50ea; UI paths excluded.
const crypto=require('node:crypto'),zlib=require('node:zlib');
  const POLICY='ochap.strict-pair.v1';
  const validSha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  const normRace=id=>String(id||'').replace(/^v0*(\d+)-r0*(\d+)$/i,(_,v,n)=>'v'+Number(v)+'-r'+Number(n));
  const scoped=(meta,issue,projection)=>[meta,issue,projection].some(x=>x?.comparison_policy===POLICY);
  // Legacy display gate only. These aliases cannot certify an effective input match.
  function legacyDisplayBlocked(meta,rec){
    if(!meta||!rec)return false;
    const allowed=[meta.sha256,meta.file_sha256,meta.canonical_sha256,meta.gate0_full_sha256,
      meta.gate0_canonical_sha256,meta.normalized_mode_c_json_sha256,meta.normalized_mode_c_gz_sha256]
      .filter(x=>typeof x==='string'&&x.length>=32);
    const claims=[rec.input_sha256,rec.gate0_shared_input_sha256,rec.normalized_mode_c_json_sha256]
      .filter(x=>typeof x==='string'&&x.length>=32);
    return !!allowed.length&&!!claims.length&&!claims.some(x=>allowed.includes(x));
  }
  function inputStatus(meta,rec,raceId,issue,projection,payloadSha,compare){
    const strict=scoped(meta,issue,projection);
    const answer=(status,reason,blocked=false)=>({status,reason,strict,blocked});
    if(!rec)return answer('unverified','original_unavailable');
    if(!strict){
      const blocked=legacyDisplayBlocked(meta?.shared_input,rec);
      if(blocked)return answer('mismatch','legacy_display_binding_mismatch',true);
      if(issue?.input_versions_differ===true||meta?.input_versions_differ===true)
        return answer('mismatch','legacy_input_difference');
      return answer('unverified','legacy_effective_proof_unavailable');
    }
    // Public projection is a trusted publication output, not a proof supplied by
    // a reporter. It must bind to the selected issue AND the displayed bytes.
    const expected=issue?.gemi_public_payload_sha256;
    if(validSha(expected)&&validSha(payloadSha)&&expected!==payloadSha)
      return answer('mismatch','public_payload_byte_mismatch',true);
    const id=normRace(raceId);
    if(issue?.date!==meta?.date||projection?.date!==meta?.date||
       !Array.isArray(projection?.races))return answer('unverified','projection_unavailable');
    const rows=projection.races.filter(x=>x?.race_id===id);
    if(rows.length!==1)return answer('unverified','projection_race_missing_or_duplicate');
    const row=rows[0],v=row.strict_pair_evidence;
    const status=typeof compare==='function'?compare(projection,row,issue):'unverified';
    if(status==='mismatch'||issue.input_versions_differ===true||meta.input_versions_differ===true)
      return answer('mismatch','comparison_input_or_binding_mismatch');
    if(status!=='match'||!validSha(expected)||payloadSha!==expected)
      return answer('unverified','independent_proof_or_payload_pin_missing');
    if(rec.status!=='published'||!rec.freeze_at||!rec.source_ref||rec.retrospective===true||meta.retrospective===true)
      return answer('unverified','not_eligible_published_m0');
    if(!/(Z|[+-]\d{2}:\d{2})$/.test(rec.freeze_at)||!Number.isFinite(Date.parse(rec.freeze_at))||
       !Number.isFinite(Date.parse(row.deadline))||Date.parse(rec.freeze_at)>=Date.parse(row.deadline)||
       Date.parse(rec.closing_at)!==Date.parse(row.deadline))return answer('unverified','race_time_unconfirmed');
    const claims=[
      [rec.effective_input_sha256,v.effective_input_sha256],
      [meta.shared_input?.effective_input_sha256,v.effective_input_sha256],
      [rec.input_read_receipt_sha256??meta.input_read_receipt_sha256,v.read_receipt_sha256.gemi],
      [rec.input_handoff_sha256??meta.input_handoff_sha256,v.handoff_sha256],
      [meta.instructions?.sha256,v.instruction_sha256]
    ];
    if(claims.some(([a,b])=>validSha(a)&&validSha(b)&&a!==b))return answer('mismatch','effective_read_binding_mismatch');
    if(claims.some(([a,b])=>!validSha(a)||!validSha(b)))return answer('unverified','effective_read_binding_missing');
    if(meta.instructions?.version!==v.instruction_version)return answer('mismatch','instruction_version_mismatch');
    if(rec.input_read_receipt_sha256&&meta.input_read_receipt_sha256&&rec.input_read_receipt_sha256!==meta.input_read_receipt_sha256)
      return answer('mismatch','conflicting_read_claims');
    if(rec.input_handoff_sha256&&meta.input_handoff_sha256&&rec.input_handoff_sha256!==meta.input_handoff_sha256)
      return answer('mismatch','conflicting_handoff_claims');
    for(const cat of ['main','reverse','navi']){
      const a=rec.bets?.[cat],b=row.reporters?.gemi?.categories?.[cat];
      if(!Array.isArray(a)||!Array.isArray(b))return answer('unverified','published_category_missing');
      if(new Set(a).size!==a.length||new Set(b).size!==b.length||
         JSON.stringify([...a].sort())!==JSON.stringify([...b].sort()))
        return answer('mismatch','public_ticket_binding_mismatch');
    }
    return answer('match','provider_bound_projection_confirmed');
  }

  const strictPolicy='ochap.strict-pair.v1';
  // This is a consumer of the trusted server projection, not a new byte verifier.
  // Public legacy snapshots have no strict attestation and keep their old display.
  function comparisonStatus(data,r,issue){
    if(data?.comparison_policy!==strictPolicy&&issue?.comparison_policy!==strictPolicy)return 'legacy';
    const v=r?.strict_pair_evidence;
    if(v?.status==='mismatch'||r?.input_versions_differ===true||data?.input_versions_differ===true||issue?.input_versions_differ===true)return 'mismatch';
    const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
    if(data?.comparison_policy!==strictPolicy||issue?.comparison_policy!==strictPolicy||v?.schema!==strictPolicy||v.status!=='match'||
      v.reference_only!==false||r.reference_only!==false||r.formal_pair_verified!==true||
      v.date!==data.date||issue?.date!==data.date||v.edition!=='M0'||data.edition!=='M0'||v.race_id!==r.race_id||
      !v.instruction_version||![v.effective_input_sha256,v.handoff_sha256,v.instruction_sha256].every(hash)||
      (issue.post_deadline_reference_races||[]).includes(r.race_id))return 'unverified';
    const declared=r.original_sha256||data.source_hashes||{};
    const pins=issue.original_sha256_by_race?.[r.race_id]||{ocha:issue.forecast_sha256,gemi:issue.gemi_original_sha256};
    for(const rep of ['ocha','gemi']){
      const sha=v.original_sha256?.[rep];
      if(!hash(sha)||sha!==declared[rep]||sha!==pins[rep]||
        !hash(v.freeze_receipt_sha256?.[rep])||!hash(v.read_receipt_sha256?.[rep]))return 'unverified';
    }
    if(v.read_receipt_sha256.ocha===v.read_receipt_sha256.gemi)return 'unverified';
    const proof=v.provider_observation_sha256;
    if(!hash(proof?.ocha)||!hash(proof?.gemi)||proof.ocha===proof.gemi)return 'unverified';
    return 'match';
  }

const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function decodePayload(bytes,encoding='plain'){
 if(!Buffer.isBuffer(bytes))throw Error('raw bytes required');
 if(!['plain','base64gzip'].includes(encoding))throw Error('encoding');
 let raw=bytes;
 if(encoding==='base64gzip'){
   const clean=bytes.toString('ascii').replace(/\s/g,'');
   if(!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)||clean.length%4)throw Error('bad base64');
   raw=zlib.gunzipSync(Buffer.from(clean,'base64'),{maxOutputLength:32*1024*1024});
 }
 const meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!meta||!meta.races||meta.reporter!=='gemi')throw Error('reporter identity');
 return {raw,meta,sha256:digest(raw)};
}
function assess(bytes,encoding,issue,projection,raceId){
 const answer=(status,reason,blocked,display=false)=>({status,reason,blocked,display,uiAuditText:'',formalBCDecision:null,formalWrites:0});
 let packet;
 try{packet=decodePayload(bytes,encoding)}catch(_){return answer('UNVERIFIED_HOLD','payload_unreadable',false)}
 const {meta,sha256}=packet,id=normRace(raceId);
 if(!issue||issue.date!==meta.date)return answer('UNVERIFIED_HOLD','issue_identity_unverified',false);
 const pin=issue.gemi_public_payload_sha256;
 if(validSha(pin)&&pin!==sha256)return answer('MISMATCH_ABORT','public_payload_byte_mismatch',true);
 const entries=Object.entries(meta.races).filter(([k])=>normRace(k)===id);
 if(entries.length!==1)return answer('UNVERIFIED_HOLD','race_missing_or_duplicate',false);
 const rec=entries[0][1];
 if(rec.status!=='published'||!rec.freeze_at||!rec.source_ref)return answer('UNVERIFIED_HOLD','published_record_missing',false);
 // Input disagreement is not payload corruption. Keep the independent forecast.
 const different=issue.reporter_input_versions_differ===true||issue.input_versions_differ===true||meta.input_versions_differ===true||projection?.input_versions_differ===true;
 const old=inputStatus(meta,rec,id,issue,projection,sha256,comparisonStatus);
 if(different||old.status==='mismatch')return answer('MISMATCH_ABORT',different?'input_versions_differ':old.reason,false,true);
 if(old.status==='match')return answer('DECLARED_PREDEADLINE_BINDING_MATCH',old.reason,false,true);
 return answer('UNVERIFIED_HOLD',old.reason,false,true);
}
module.exports={assess,decodePayload,digest};
