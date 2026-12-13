// S10.3c — bridge Radar events v2 -> nexa-radar-capture-v3 (Audit 2.0 / Data v3 input): categorical only, no free text, no labels, undo/removal semantics.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {radarEventsToCaptureV3} from '../scripts/s103c-audit-bridge.mjs';
import {compileRadarDatasetLabels} from '../supabase/functions/_shared/nexa-core-radar-dataset-v3.mjs';
const ex=JSON.parse(fs.readFileSync(new URL('../contracts/nexa-core/examples/radar-events.synthetic.json',import.meta.url),'utf8')).events;
const prov={engine_version:'s103-engine',provider:'local_rule',model_version:'unknown',prompt_version:'unknown',evidence_version:'unknown',frontend_version:'20261202-s103c'};
test('synthetic events map to a valid nexa-radar-capture-v3 trace with only categorical fields',()=>{
  const cap=radarEventsToCaptureV3(ex,prov);assert.equal(cap.schema_version,'nexa-radar-capture-v3');assert.ok(cap.items.length>=1);
  assert.equal(cap.raw_transcript_saved,false);assert.equal(cap.clinical_ground_truth,false);
  const s=JSON.stringify(cap);for(const e of ex)for(const k of ['question','reason','value','evidence'])if(typeof e[k]==='string'&&e[k].length>6)assert.ok(!s.includes(e[k]),'free text leaked: '+k);
  for(const it of cap.items)assert.deepEqual(Object.keys(it).sort(),['concept','id','priority','red_flag','status']);
});
test('status semantics: answer->answered, NSA->covered, "não sabe"->asked (unresolved), undo->asked, removal by evidence->covered',()=>{
  const d=(id,c)=>({schema:'nexa.radar.event.v2',event:'suggestion_displayed',suggestion_id:id,concept:c,priority:'high',list:'items'});
  const r=(id,cls)=>({schema:'nexa.radar.event.v2',event:'physician_response',suggestion_id:id,answer_class:cls});
  const cap=radarEventsToCaptureV3([d('fever','fever'),r('fever','yes'),d('allergies','allergies'),r('allergies','does_not_know'),d('chest','chest'),r('chest','not_applicable'),
    d('limb','limb'),r('limb','no'),{schema:'nexa.radar.event.v2',event:'physician_response_undone',suggestion_id:'limb'},d('abdomen','abdomen'),{schema:'nexa.radar.event.v2',event:'suggestion_removed',suggestion_id:'abdomen',removal_reason:'clarified_by_evidence'}],prov);
  const st=Object.fromEntries(cap.items.map(i=>[i.id,i.status]));
  assert.deepEqual(st,{fever:'answered',allergies:'asked',chest:'covered',limb:'asked',abdomen:'covered'});
});
test('the bridge never produces labels: Audit labels exist only after independent human review (negative control)',()=>{
  const cap=radarEventsToCaptureV3(ex,prov);assert.equal(cap.labels,undefined);
  const notReviewed=compileRadarDatasetLabels({review_state:'not_reviewed',labels:[{concept:'fever',issue:'missed_question',outcome:'confirmed'}]});
  assert.equal(notReviewed.reviewed,false);assert.deepEqual(notReviewed.labels,[]);
});
test('unknown concepts and foreign schemas are dropped, not guessed',()=>{
  const cap=radarEventsToCaptureV3([{schema:'x',event:'suggestion_displayed',suggestion_id:'fever'},{schema:'nexa.radar.event.v2',event:'suggestion_displayed',suggestion_id:'zz_not_a_concept',concept:'zz_not_a_concept'}],prov);
  assert.equal(cap.items.length,0);
});
