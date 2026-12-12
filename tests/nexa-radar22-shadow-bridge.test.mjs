import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRadar22Shadow} from '../labs/nexa-radar22/shadow-bridge.mjs';
const identity={synthetic:true,owner:'A',encounter:'a1'};
const req={...identity,facts:[],family:'ivas',responses:[],operationalItems:[{id:'chest'}]};
const assessment={contract:'nexa-radar-input-contract-2.2.0',profile:'operational',consultive_only:true,writes_to_record:false,
 questions:[{id:'chest',readiness:{status:'operational_candidate'}},{id:'blocked',readiness:{status:'blocked_pending_validation'}},{id:'owner',readiness:{status:'owner_directed_pending_homologation'}}],
 alerts:[],withheld:[],activation:[],essential_missing:[]};
test('shadow never enables or publishes rules; reports exact-ID overlap only',async()=>{
 const b=createRadar22Shadow((facts,family,ctx)=>{assert.equal(ctx.profile,'operational');return assessment});
 b.begin(identity);const r=await b.compare(req);assert.deepEqual(r.overlap,['chest']);assert.deepEqual(r.differences,[]);assert.equal(r.withheldCount,2);assert.equal(r.clinicalRulesEnabled,0);assert.equal(r.writeToRecord,false);
});
test('wrong owner, encounter, real input, logout and disabled state are rejected before motor',async()=>{
 let calls=0;const b=createRadar22Shadow(()=>{calls++;return assessment});b.begin(identity);
 for(const r of [{...req,owner:'B'},{...req,encounter:'a2'},{...req,synthetic:false}])assert.equal((await b.compare(r)).status,'withheld');
 b.setEnabled(false);assert.equal((await b.compare(req)).status,'withheld');b.end();b.setEnabled(true);assert.equal((await b.compare(req)).status,'withheld');assert.equal(calls,0);
 assert.throws(()=>b.begin({...identity,synthetic:false}),/SYNTHETIC_SCOPE_REQUIRED/);
});
test('late result cannot cross account/reset or OFF-ON, and newer response wins',async()=>{
 let resolves=[];const b=createRadar22Shadow(()=>new Promise(r=>resolves.push(r)));b.begin(identity);
 let pending=b.compare(req);b.setEnabled(false);b.setEnabled(true);resolves.shift()(assessment);assert.equal((await pending).reason,'STALE_SCOPE');
 pending=b.compare(req);b.begin({...identity,owner:'B'});resolves.shift()(assessment);assert.equal((await pending).reason,'STALE_SCOPE');
 b.begin(identity);pending=b.compare(req);const later=b.compare(req);resolves.shift()(assessment);resolves.shift()(assessment);assert.equal((await pending).reason,'STALE_SCOPE');assert.equal((await later).status,'experimental');
});
test('failure closed for unsafe motor output and maximum-three violation',async()=>{
 for(const r of [{...assessment,writes_to_record:true},{...assessment,profile:'homologation'},{...assessment,questions:Array(4).fill(assessment.questions[0])}]){
  const b=createRadar22Shadow(()=>r);b.begin(identity);await assert.rejects(b.compare(req),/OUTPUT_CONTRACT/);
 }
});
