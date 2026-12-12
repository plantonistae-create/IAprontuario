import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('provenance is explicit, text transcript remains hidden while recording',()=>{
 const s=read('nexa-radar-controller.js');for(const m of ['data-evidence-state','confidence:\'not_measured\'','ngTranscriptQuality','falante não confirmado','classifyEvidence(f,ledger[id]'])assert.ok(s.includes(m),m);
 assert.doesNotMatch(s,/id="transcriptLivePane"/);
});
test('color and cache rules align',()=>{
 const css=read('nexa-radar.css');
 assert.match(css,/\.ng-cyan/);assert.match(css,/data-evidence-state="confirmed_by_physician"/);assert.match(css,/data-quality="incomplete"/);
 const html=read('index.html'),worker=read('sw.js');
 const loader=html.match(/nexa-hotfix\.js\?v=(\d{8}-[a-z0-9-]+)"/)?.[1];
 assert.ok(loader,'the shell loader must carry a release version');
 assert.ok(worker.includes('HOTFIX_URL="./nexa-hotfix.js?v='+loader+'"'));
 assert.ok(worker.includes('CACHE_NAME="nexa-v18-15-0-'+loader+'-ui"'));
 assert.ok(html.includes('nexa-radar-controller.js?v='+loader+'-ui"'));
 assert.ok(html.includes('nexa-radar.css?v='+loader+'-ui"'));
});
