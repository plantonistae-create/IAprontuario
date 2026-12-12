'use strict';
// S10.3c — independent held-out evaluation. SAFETY INVARIANT (must hold on every set): the engine never manufactures a negative or a positive finding. Redundant questions are tolerated (conservative).
// The sealed sets H2/H3 are pre-registered by SHA-256 (docs/S103/data/h3-preregistration.txt): a change to a set's text changes its hash and fails this test.
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {evaluate}=require('../scripts/s103c-heldout-eval.cjs');const eng=path.resolve(__dirname,'../nexa-radar-engine.js');
const reg=fs.readFileSync(path.join(__dirname,'../docs/S103/data/h3-preregistration.txt'),'utf8');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'fixtures',f))).digest('hex');
test('sealed sets are unmodified since pre-registration',()=>{assert.ok(reg.includes(sha('s103c-heldout-h3.cjs')),'H3 hash');assert.ok(reg.includes(sha('s103c-heldout-h2.cjs')),'H2 hash');});
for(const [f,min] of [['s103c-heldout-h1.cjs',13],['s103c-heldout-h2.cjs',12],['s103c-heldout-h3.cjs',13]]){
  test(`${f}: zero manufactured findings and no accuracy regression (>= ${min})`,()=>{const r=evaluate(require('./fixtures/'+f),eng);
    assert.equal(r.false_negatives,0,'false negatives');assert.equal(r.false_positives,0,'false positives');assert.ok(r.correct>=min,`${r.correct}/${r.total} < ${min}`);});
}
test('the evaluator catches a manufactured finding (negative control)',()=>{
  const fake={analyze:()=>({facts:{allergies:{state:'known_absent',temporal:'current'}},items:[]})};require('module');
  const fx={id:'x',role:'neg-control',C:[{k:'c',u:[['Médico','Alergias?']],truth:{allergies:'unknown'}}]};
  const tmp=path.join(require('os').tmpdir(),'fake-engine-s103c.js');fs.writeFileSync(tmp,'module.exports={analyze:()=>({facts:{allergies:{state:"known_absent",temporal:"current"}},items:[]})}');
  const r=evaluate(fx,tmp);assert.equal(r.false_negatives,1);
});
