'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{},URL};
vm.runInNewContext(fs.readFileSync('assets/consensus.js','utf8'),ctx);
const {comparisonStatus,normalizePublishedData}=ctx.window.OchaPConsensus;
const a={categories:{main:['1-2-3'],reverse:[],navi:[]}};
const b={categories:{main:['3-2-1'],reverse:[],navi:[]}};
assert.equal(comparisonStatus({reporters:{ocha:a,gemi:b},exacta:[]},2),'none');
assert.equal(comparisonStatus({reporters:{ocha:a},exacta:[]},2),'waiting');
assert.equal(comparisonStatus({reporters:{},exacta:[]},2),'uncompiled');
assert.equal(comparisonStatus({reporters:{ocha:a,gemi:b},exacta:[],comparison_error:true},2),'error');
assert.equal(comparisonStatus({reporters:{ocha:a,gemi:a},exacta:['1-2']},2),'common');
const data=JSON.parse(fs.readFileSync('data/consensus/2026-12-08.json','utf8'));
for(const row of normalizePublishedData(data).races)for(const kind of [2,3]){
  const x=row.reporters.ocha[String(kind)],y=row.reporters.gemi[String(kind)];
  assert.deepEqual(Array.from(row[kind===2?'exacta':'trifecta']).sort(),x.filter(t=>y.includes(t)).sort());
}
console.log('PASS: five states and all actual displayed intersections');
