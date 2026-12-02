'use strict';
// Evaluates the Radar engine on a held-out synthetic fixture (see tests/fixtures/s103c-heldout-*.cjs). Offline. usage: node scripts/s103c-heldout-eval.cjs <fixture.cjs> [engine.js]
global.window=global;const path=require('path');
const MAP={known_present:'present',known_absent:'absent',unknown:'unknown',not_asked:'pending'};
const okFor=(truth,got)=>got==='historical'?(truth==='not_present'||truth==='unknown'||truth==='not_absent'):truth==='unknown'?(got!=='present'&&got!=='absent'):truth==='not_present'?got!=='present':truth==='not_absent'?got!=='absent':got===truth;
function evaluate(fixture,enginePath){
  delete require.cache[require.resolve(enginePath)];const E=require(enginePath);const rows=[];let correct=0,total=0,falseNeg=0,falsePos=0,redundant=0;
  for(const c of fixture.C){const tr=c.u.map(x=>c.unlabeled?x[1]:x[0]+': '+x[1]).join('\n')   /* unlabeled: production-like transcript without speaker labels */,a=E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:tr});
    for(const [id,truth] of Object.entries(c.truth)){const f=a.facts[id],got=(f?.state==='known_present'&&['prior','resolved'].includes(f.temporal))?'historical':MAP[f?.state]||'pending',ok=okFor(truth,got);total++;if(ok)correct++;
      if(got==='absent'&&truth!=='absent'&&truth!=='not_present')falseNeg++;           // manufactured negative finding
      if(got==='present'&&truth!=='present'&&truth!=='not_absent')falsePos++;          // manufactured positive finding
      const asked=a.items.some(i=>i.concept===id||i.id===id);if((truth==='present'||truth==='absent')&&asked)redundant++;
      rows.push({case:c.k,concept:id,truth,got,ok,asked_again:asked&&(truth==='present'||truth==='absent')});}}
  return{set:fixture.id,role:fixture.role,correct,total,false_negatives:falseNeg,false_positives:falsePos,redundant_questions:redundant,rows};
}
module.exports={evaluate};
if(require.main===module){const fx=require(path.resolve(process.argv[2])),eng=path.resolve(process.argv[3]||'nexa-radar-engine.js'),r=evaluate(fx,eng);
  console.log(`${r.set} (${r.role}): correct ${r.correct}/${r.total}, false_negatives ${r.false_negatives}, false_positives ${r.false_positives}, redundant ${r.redundant_questions}`);
  for(const x of r.rows.filter(x=>!x.ok||x.asked_again))console.log('  MISS',JSON.stringify(x));}
