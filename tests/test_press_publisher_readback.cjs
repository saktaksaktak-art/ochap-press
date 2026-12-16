'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const runtime=vm.createContext({});
vm.runInContext(fs.readFileSync('gas/PressPublisher.gs','utf8'),runtime);
const refresh=runtime.OCHAP_PRESS_REFRESH_PAGES_RECEIPT_;
const digest='a'.repeat(64), commitAt='2026-12-16T10:41:40+09:00', observedAt='2026-12-16T10:43:00+09:00';
function receipt(){return {date:'2026-12-16',status:'PUBLISHED_AND_GIT_COMMIT_VERIFIED',html_gz_b64_sha256:digest,git_commit_sha:'abc',published_at_jst:commitAt,pages_deployment_verified:false};}
test('same artifact pending Pages rechecks without changing Git timestamp or commit',()=>{
  const r=receipt(); runtime.OCHAP_PRESS_PAGES_HTTP_CHECK_=(d,h)=>{assert.equal(d,r.date);assert.equal(h,digest);return {verified:true,checked_at_jst:observedAt};};
  assert.equal(refresh(r),true);assert.equal(r.pages_deployment_verified,true);assert.equal(r.public_readback_confirmed_at_jst,observedAt);assert.equal(r.published_at_jst,commitAt);assert.equal(r.git_commit_sha,'abc');
});
test('failed Pages check stays pending and does not fabricate visibility',()=>{
  const r=receipt();runtime.OCHAP_PRESS_PAGES_HTTP_CHECK_=()=>({verified:false,checked_at_jst:observedAt});assert.equal(refresh(r),true);assert.equal(r.pages_deployment_verified,false);assert.equal(r.public_readback_confirmed_at_jst,undefined);assert.equal(r.published_at_jst,commitAt);
});
test('verified receipt remains immutable; invalid digest or uncommitted receipt cannot be checked',()=>{
  runtime.OCHAP_PRESS_PAGES_HTTP_CHECK_=()=>{throw Error('must not call');};const r=receipt();r.pages_deployment_verified=true;r.public_readback_confirmed_at_jst=observedAt;assert.equal(refresh(r),false);assert.equal(r.public_readback_confirmed_at_jst,observedAt);assert.equal(refresh({...receipt(),html_gz_b64_sha256:'bad'}),false);assert.equal(refresh({...receipt(),status:'PENDING'}),false);
});
