// Only the approved issue uses the exact, independently pinned projection.
import {load} from './reader-method-supplement.mjs?v=2';
const binding=Object.freeze({
  date:'2026-12-07',reporter:'ocha',
  archive_sha256:'4d4b7787a4e7734c1601ce35c5f0084ffc6838274af34064a27e75d23b92ac33',
  parent_sha256:'5f2428a9f5905e5131e2ddbf10dadd02824e1777f97cfedafe9610df71819849',
  effective_sha256:'1829a21357fd514073db53054b19b6f82d88664994775c3f9f64be780fa8b85a',
  payload_sha256:'605f377f47c5eb508a088cfa843d0b8fd675a47a47351db1d34fb314463829a6'
});
const day=window.__OCHAP_SELECTED_DATE__;
const issue=window.__OCHAP_ISSUE_INDEX__?.issues?.find(x=>x.date===day);
const archiveBytes=window.__OCHAP_METHOD_ARCHIVE_BYTES__;
delete window.__OCHAP_METHOD_ARCHIVE_BYTES__;
if(day===binding.date&&archiveBytes instanceof Uint8Array&&issue?.path==='archives/2026-12-07.html.gz.b64.txt'&&
    (!issue.reader_path||issue.reader_path===issue.path)){
  await load({root:document.getElementById('cards')||document.querySelector('main'),day,issue,binding,archiveBytes});
}
