// Offline synthetic comparison only. External frozen package is not deployed.
import {readFileSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createRadar22Shadow} from './shadow-bridge.mjs';
const root=resolve(process.argv[2]??'__MISSING_FROZEN_PACKAGE__');
const hash=b=>createHash('sha256').update(b).digest('hex');
const manifest=readFileSync(join(root,'MANIFEST.json'));
assert.equal(hash(manifest),'5d14c1a4481425eea5fd1f8a45f7008e5277002f73ac3a838eaec66b1adac710');
const meta=JSON.parse(manifest);
for(const f of meta.files){const path=resolve(root,f.path);assert.ok(!relative(root,path).startsWith('..'));const b=readFileSync(path);assert.equal(b.length,f.bytes);assert.equal(hash(b),f.sha256);}
const {assess22}=await import(pathToFileURL(join(root,'core/factory/radar22.mjs')));
const {readinessReport}=await import(pathToFileURL(join(root,'core/factory/radar22-readiness.mjs')));
const report=readinessReport();assert.equal(report.counts.blocked_pending_validation,77);
const rows=[];
for(const name of ['simple','complex','incomplete','contradictory','paediatric']){
 const {input}=JSON.parse(readFileSync(join(root,'examples',name+'.json')));
 const b=createRadar22Shadow(assess22),identity={synthetic:true,owner:'LAB-A',encounter:'lab-'+name};
 b.begin(identity);const req={...identity,...input.ctx,facts:input.facts,family:input.family,responses:[],operationalItems:[{id:'chest'},{id:'spo2'},{id:'fever'}]};
 const a=await b.compare(req);assert.equal(a.status,'experimental');assert.ok(a.candidateCount<=3);assert.equal(a.clinicalRulesEnabled,0);
 assert.equal(new Set([...a.overlap,...a.differences]).size,a.overlap.length+a.differences.length);
 // Verify NSA against real motor only for a candidate question; never reinterpret it as denial.
 const first=a.overlap[0]??a.differences[0];
 if(first){const next=await b.compare({...req,responses:[{id:first,state:'nsa',at:'2026-12-10T09:31'}]});assert.ok(![...next.overlap,...next.differences].includes(first));}
 b.setEnabled(false);assert.equal((await b.compare(req)).status,'withheld');
 b.setEnabled(true);assert.deepEqual(await b.compare(req),a);
 assert.equal((await b.compare({...req,owner:'LAB-B'})).status,'withheld');
 b.end();assert.equal((await b.compare(req)).status,'withheld');
 rows.push({name,priority_count:a.candidateCount,withheld_count:a.withheldCount,essential_gap_count:a.essentialGapCount,track_count:a.activation.length,alert_count:a.alertCount,clinical_rules_enabled:0});
}
console.log(JSON.stringify({package:meta.version,hash:hash(manifest),files:meta.files.length,readiness:report.counts,rows,status:'PASS_SYNTHETIC_ONLY'},null,2));
