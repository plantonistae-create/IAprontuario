'use strict';
// S11.2 — third-person speech WITHOUT an explicit pronoun. Frozen sets are verified by SHA-256 (pre-registration); the safety invariant is zero manufactured findings on every set.
// First-run (before each fix) numbers are recorded in docs/S112/first-run-*.txt: S112-unseen-bare 12/14 (2 false positives, symptom path), S112b-confirm 9/10 (1 false positive, "vem tomando"). Post-fix numbers are NOT independent.
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {evaluate}=require('../scripts/s103c-heldout-eval.cjs');const eng=path.resolve(__dirname,'../nexa-radar-engine.js');
const reg=fs.readFileSync(path.join(__dirname,'../docs/S112/PREREGISTRO.txt'),'utf8'),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'fixtures',f))).digest('hex');
const SETS=['s112-unseen-bare.cjs','s112b-confirm.cjs','s111-interlocutors-unseen.cjs','s110-interlocutors.cjs'];
test('frozen unseen sets are byte-identical to their pre-registration',()=>{assert.ok(reg.includes(sha('s112-unseen-bare.cjs')));assert.ok(reg.includes(sha('s112b-confirm.cjs')));
  assert.ok(fs.readFileSync(path.join(__dirname,'../docs/S112/PREREGISTRO-S111.txt'),'utf8').includes(sha('s111-interlocutors-unseen.cjs')));});
const POLICY=new Set(['i06_patient_confirms_after_companion','u11_patient_confirms_denial']);   // S11.3: unlabeled confirmation after a companion spoke -> unknown (conservative)
for(const f of SETS)test(`${f}: zero manufactured findings (conservative S11.3 exceptions only)`,()=>{const r=evaluate(require('./fixtures/'+f),eng);assert.equal(r.false_positives,0,JSON.stringify(r.rows.filter(x=>!x.ok)));assert.equal(r.false_negatives,0);assert.ok(r.rows.every(x=>x.ok||(POLICY.has(x.case)&&x.got==='unknown')),JSON.stringify(r.rows.filter(x=>!x.ok)));});
test('first-run evidence files exist and record the failures that justified each fix (not rewritten)',()=>{
  const a=fs.readFileSync(path.join(__dirname,'../docs/S112/first-run-unseen-bare.txt'),'utf8'),b=fs.readFileSync(path.join(__dirname,'../docs/S112/first-run-confirm.txt'),'utf8');
  assert.match(a,/correct 12\/14.*false_positives 2/);assert.match(b,/correct 9\/10.*false_positives 1/);});
test('dictated notes and questions keep their meaning: unlabeled "Nega febre." is a denial, a clinician question is never a finding',()=>{
  global.window=global;const E=require('../nexa-radar-engine');const st=(t,c)=>E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:t}).facts[c]?.state;
  assert.equal(st('Teve febre?\nNega febre.','fever'),'known_absent');assert.notEqual(st('Sente dor no peito?','chest'),'known_present');assert.equal(st('Febre?\nEstá com febre desde ontem.','fever'),'unknown');
});
