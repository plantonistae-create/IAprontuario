'use strict';
// Compares two Radar engine builds on the SAME synthetic consultations against a hand-written ground truth (no real data).
// usage: node scripts/s103-engine-compare.cjs <engineBefore.js> <engineAfter.js>
global.window=global;
const {SCEN}=require('../tests/fixtures/s103-synthetic-consults.cjs');
// truth: present | absent | unknown (patient said so / uncertain) | pending (never answered) ; "must_not" = states that would be a clinical error
const TRUTH={
  resp3:{comorbidities:'present',allergies:'absent',fever:'unknown'},
  resp5:{comorbidities:'present',allergies:'absent',medicines:'present',chest:'absent',fever:'unknown'},
  resp10:{comorbidities:'present',allergies:'absent',medicines:'present',chest:'absent',fever:'unknown'},
  gi4:{comorbidities:'present',allergies:'present',medicines:'present',stoolBlood:'absent'},
  osteo5:{comorbidities:'present',allergies:'absent',limb:'unknown'},
  contra4:{fever:'present'}};
const MAP={known_present:'present',known_absent:'absent',unknown:'unknown',not_asked:'pending'};
function evaluate(path){
  delete require.cache[require.resolve(path)];const E=require(path);const rows=[];let correct=0,total=0,redundant=0,falseNeg=0,falsePos=0;
  for(const [k,sc] of Object.entries(SCEN)){
    const tr=sc.u.map(x=>x[1]+': '+x[2]).join('\n'),a=E.analyze({fields:{queixa_principal:'',hda:''},transcript:tr});
    for(const [id,truth] of Object.entries(TRUTH[k]||{})){
      const f=a.facts[id],got=MAP[f?.state]||'pending',asked=a.items.some(i=>i.concept===id||i.id===id);total++;
      const ok=got===truth||(truth==='unknown'&&got!=='absent'&&got!=='present');if(ok)correct++;
      if((truth==='present'||truth==='absent')&&asked)redundant++;           // answered in the consultation but still asked again
      if(got==='absent'&&truth!=='absent')falseNeg++;                         // negative finding manufactured
      if(got==='present'&&truth!=='present')falsePos++;
      rows.push({scenario:k,concept:id,truth,got,asked_again:asked&&(truth==='present'||truth==='absent')});
    }
    if(k==='osteo5'&&a.facts.medicines?.state==='known_present'){falsePos++;rows.push({scenario:k,concept:'medicines(one-off ibuprofen)',truth:'not continuous',got:'present'});}
  }
  return{correct,total,redundant_questions:redundant,false_negatives:falseNeg,false_positives:falsePos,rows};
}
module.exports={evaluate,TRUTH};
if(require.main===module){const [b,a]=process.argv.slice(2).map(p=>require('path').resolve(p));const B=evaluate(b),A=evaluate(a);
  const line=(n,x)=>`${n}: correct ${x.correct}/${x.total}, redundant questions ${x.redundant_questions}, false negatives ${x.false_negatives}, false positives ${x.false_positives}`;
  console.log(line('BEFORE (S10.1 engine)',B));console.log(line('AFTER  (S10.3 engine)',A));
  console.log(JSON.stringify({before:B,after:A},null,1));}
