'use strict';
// S10.3b — the fidelity GATE for removing the duplicate transcription must discriminate (negative controls) and must never say ELIGIBLE on a too-small sample. Synthetic, offline.
const {test}=require('node:test');const assert=require('node:assert/strict');
const T=require('../scripts/s103-transcription-strategies.cjs');
const {SCEN}=require('./fixtures/s103-synthetic-consults.cjs');
const corpus=Object.values(SCEN).map(sc=>sc.u.map(x=>x[1]+': '+x[2]).join('\n')).join('\n');
test('identical text: perfect scores, but the synthetic corpus is below the minimum sample so the verdict is INSUFFICIENT_SAMPLE (never ELIGIBLE)',()=>{
  const b=T.score(corpus,corpus);assert.equal(b.wer,0);assert.equal(b.polarity_flips,0);
  assert.equal(T.gate(b,b).verdict,'INSUFFICIENT_SAMPLE');
});
test('negative controls: dropped negation / dropped dose / swapped drug are REJECTED with the failing category named',()=>{
  const b=T.score(corpus,corpus);
  for(const [name,cat] of [['drops_negation','negation'],['drops_dose','dose'],['swaps_drug_name','medication']]){
    const g=T.gate(b,T.score(corpus,T.degrade(corpus,T.PROFILES[name])));assert.equal(g.verdict,'REJECT',name);assert.ok(g.reasons.some(r=>r.startsWith(cat)),name+': '+g.reasons);}
  assert.ok(T.gate(b,T.score(corpus,T.degrade(corpus,T.PROFILES.drops_negation))).reasons.some(r=>/polarity/.test(r)),'a dropped "não" is a polarity error, not just WER');
});
test('with a large-enough sample an identical candidate is ELIGIBLE (gate is not always-reject)',()=>{
  const big=Array(40).fill(corpus+'\nMédico: Vou pedir hemograma e raio x.\nMédico: Também glicemia e pcr.').join('\n'),b=T.score(big,big);assert.equal(T.gate(b,b).verdict,'ELIGIBLE');
});
test('selective-window planner: merges overlaps, never exceeds the consultation, and is a strict subset of the audio',()=>{
  for(const sc of Object.values(SCEN)){const segs=sc.u.map(x=>({t:x[0],text:x[1]+': '+x[2]})),w=T.planWindows(segs,sc.minutes*60);
    assert.ok(w.fraction>0&&w.fraction<1,sc.minutes+' min fraction '+w.fraction);
    for(let i=0;i<w.windows.length;i++){assert.ok(w.windows[i][0]>=0&&w.windows[i][1]<=sc.minutes*60);if(i)assert.ok(w.windows[i][0]>w.windows[i-1][1],'windows are disjoint');}}
});
test('blind spot is real: a critical token lost in the live text hides its own correction window',()=>{
  const segs=[{t:10,text:'Paciente: Nao tenho alergia.'},{t:20,text:'Medico: Certo.'}];
  const live=[{t:10,text:'Paciente: tenho alergia.'},{t:20,text:'Medico: Certo.'}];
  assert.equal(T.missedCriticalSegments(segs,segs).missed,0);
  assert.equal(T.missedCriticalSegments(segs,live).missed,1);
});
test('strategy cost model: T0 equals current audio cost; removing a stage is always cheaper; numbers come from official prices',()=>{
  const f=0.4,t0=T.STRATS.T0_current.perMin(f);assert.ok(Math.abs(t0-(T.P.mini+T.P.rtAudioPerMin+T.P.final))<1e-12);
  for(const k of Object.keys(T.STRATS))if(k!=='T0_current')assert.ok(T.STRATS[k].perMin(f)<t0,k);
  assert.equal(T.P.final,0.006);assert.equal(T.P.mini,0.003);
});
