import test from 'node:test';
import assert from 'node:assert/strict';
import {assessPreAi, simulateCommit} from './pure-authority-model.mjs';

const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
const E='11111111-1111-4111-8111-111111111111';
const F='22222222-2222-4222-8222-222222222222';
const fixture=()=>({
  actor:{id:A,serverVerified:true},
  capabilities:{actorId:A,serverVerified:true,activeClinicalAccess:true},
  body:{source_consultation_id:E,snapshot_version:'final-v1'},
  source:{encounterId:E,ownerId:A,state:'ready_for_audit',syncVersion:7,digest:'synthetic-digest-v7'},
  observed:{encounterId:E,ownerId:A,syncVersion:7,digest:'synthetic-digest-v7'},
  consent:{actorId:A,encounterId:E,serverVerified:true,durable:true,
    precedesExternalProcessing:true,externalAi:true,audit:true},
  ack:{actorId:A,encounterId:E,syncVersion:7,digest:'synthetic-digest-v7',
    serverVerified:true,durable:true,explicitPhysicianAction:true},
  receipt:{actorId:A,encounterId:E,syncVersion:7,digest:'synthetic-digest-v7',
    serverVerified:true,singleUse:true},
  output:{serverVerified:true,sourceDigest:'synthetic-digest-v7'}
});
const denied=(result,code)=>{
  assert.equal(result.status,'STOP'); assert.equal(result.code,code);
  assert.equal(result.simulatedEligible,false);
  assert.equal(result.externalAiAuthorized,false);
  assert.equal(result.privilegedWriteAuthorized,false);
  assert.equal(result.stateTransitionAuthorized,false);
};
const unchanged=(ledger,before)=>assert.deepEqual([...ledger.entries()],before);

test('N01 missing source plus client fields cannot fill the gap',()=>{
  const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
  f.source=null; f.body.fields={note:'fictional forged note'};
  denied(simulateCommit(f,ledger),'CLIENT_CLINICAL_CLAIM'); unchanged(ledger,before);
  delete f.body.fields;
  denied(simulateCommit(f,ledger),'SOURCE_MISSING'); unchanged(ledger,before);
});
test('N02 forged context, reviewed flag, learning layers and destination are rejected',()=>{
  for (const [key,value] of Object.entries({
    core_context:{destination:{route:'forged'}}, reviewed_documentation:true,
    learning_layers:{physician_final:'forged'}, destination:{route:'forged'},
    processing_meta:{review:'forged'}
  })) {
    const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
    f.body[key]=value;
    denied(simulateCommit(f,ledger),'CLIENT_CLINICAL_CLAIM'); unchanged(ledger,before);
  }
});
test('N03 authenticated physician without source ownership is denied',()=>{
  const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
  f.actor.id=B; f.capabilities.actorId=B;
  denied(simulateCommit(f,ledger),'OWNER_MISMATCH'); unchanged(ledger,before);
});
test('N04 legacy timestamp or missing specific durable pre-AI consent is denied',()=>{
  for (const change of [{serverVerified:false},{durable:false},
    {precedesExternalProcessing:false},{externalAi:false},{audit:false}]) {
    const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
    f.consent={...f.consent,...change};
    denied(simulateCommit(f,ledger),'PREAI_CONSENT_UNVERIFIED'); unchanged(ledger,before);
  }
});
test('N05 ACK missing or detached from version and digest is denied',()=>{
  for (const change of [null,{serverVerified:false},{explicitPhysicianAction:false},
    {syncVersion:6},{digest:'other-digest'}]) {
    const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
    f.ack=change===null?null:{...f.ack,...change};
    denied(simulateCommit(f,ledger),'FINAL_ACK_UNVERIFIED'); unchanged(ledger,before);
  }
});
test('N06 observed source version or digest drift before commit is denied',()=>{
  for (const change of [{syncVersion:8},{digest:'changed-digest'}]) {
    const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
    f.observed={...f.observed,...change};
    denied(simulateCommit(f,ledger),'SOURCE_CHANGED'); unchanged(ledger,before);
  }
});
test('N07 duplicate idempotency key cannot cause a second simulated transition',()=>{
  const f=fixture(), ledger=new Map();
  assert.equal(assessPreAi(f).status,'SIMULATED_ELIGIBLE');
  assert.equal(assessPreAi(f).status,'SIMULATED_ELIGIBLE');
  assert.equal(simulateCommit(f,ledger).status,'SIMULATED_ACCEPTED');
  const before=[...ledger.entries()];
  denied(simulateCommit(f,ledger),'IDEMPOTENT_DUPLICATE_DENIED'); unchanged(ledger,before);
});
test('N08 terminal states cannot be overwritten',()=>{
  for (const status of ['audited','discarded','locked','approved','corrected']) {
    const f=fixture(), key=`${E}|final-v1`, ledger=new Map([[key,{status}]]);
    const before=[...ledger.entries()];
    denied(simulateCommit(f,ledger),'TERMINAL_IMMUTABLE'); unchanged(ledger,before);
  }
});
test('N09 receipt replay for another physician or encounter is denied',()=>{
  for (const change of [{actorId:B},{encounterId:F}]) {
    const f=fixture(), ledger=new Map(), before=[...ledger.entries()];
    f.receipt={...f.receipt,...change};
    denied(simulateCommit(f,ledger),'RECEIPT_SCOPE_MISMATCH'); unchanged(ledger,before);
  }
});
