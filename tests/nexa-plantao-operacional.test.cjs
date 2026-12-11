const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../nexa-radar-engine.js');
const fs=require('node:fs');
const vm=require('node:vm');
const opts={adaptiveManual:true};
const source={fields:{hda:'Dor torácica.',antecedentes:'Cirurgia do joelho esquerdo há 2 anos.'}};
test('explicit manual dyspnea routes to respiratory questions without editing the HDA',()=>{
 const item=E.analyze(source).items.find(i=>i.id==='dyspnea');
 assert.ok(item);
 const manual=E.answer(source,{},item,'Sim','answer',{write:false});
 assert.deepEqual(manual.context.fields,source.fields);
 const result=E.analyze(source,manual.ledger,[],[],opts);
 assert.equal(result.facts.dyspnea.state,'known_present');
 assert.equal(result.facts.dyspnea.currentEvidence.section,'radar_manual');
 assert.ok(result.items.some(i=>i.concept==='spo2'));
 assert.ok(!result.items.some(i=>i.concept==='dyspnea'));
 assert.equal(E.analyze(source,manual.ledger).facts.dyspnea.state,'not_asked');
 const later=E.analyze({fields:{hda:'Dor torácica. Nega dispneia.'}},manual.ledger,[],[],opts);
 assert.ok(later.facts.dyspnea.conflict);
 assert.ok(later.items.some(i=>i.id==='conflict:dyspnea'));
 assert.equal(E.analyze(source,{},[],[],opts).facts.dyspnea.state,'not_asked');
});
test('NSA and unknown never become negative or activate a clinical pathway',()=>{
 const item=E.analyze(source).items.find(i=>i.id==='dyspnea');
 for(const action of ['not_applicable','does_not_know']){
  const result=E.answer(source,{},item,'NSA',action,{write:false});
  assert.equal(E.analyze(source,result.ledger,[],[],opts).facts.dyspnea.state,'not_asked');
 }
});
test('structured formatting preserves evidence, HMP key and time/laterality wording',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const start=html.indexOf('function normalizeHda('),end=html.indexOf('function saveState',start);
 const normalize=vm.runInNewContext(html.slice(start,end)+';normalizeOutput');
 const input={hda:'Dor no joelho esquerdo há 6 horas. Cirurgia no mesmo joelho há 2 anos.',antecedentes:'Cirurgia há cerca de 2 anos.',medicacoes:'Uso eventual informado.',alergias:'Nega.',exame_fisico:''};
 const result=normalize(input);
 assert.equal(result.hda,'DOR NO JOELHO ESQUERDO HÁ 6 HORAS. CIRURGIA NO MESMO JOELHO HÁ 2 ANOS.');
 assert.equal(result.antecedentes,input.antecedentes);
 assert.equal(result.exame_fisico,'');
 assert.match(html,/antecedentes:'HMP — HISTÓRIA MÓRBIDA PREGRESSA'/);
 assert.match(html,/parsed\.exame_fisico=current\.exame_fisico/);
 assert.match(html,/parsed\.sinais_vitais=current\.sinais_vitais/);
});

test('recovery discovery does not display actions over a meaningful active consultation',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const start=html.indexOf('async function nexaCheckRecoverableSession()');
 const end=html.indexOf('function nexaConfirmReset()',start);
 const context={currentProf:{id:'a'},clinicalEpoch:1,fallbackAuthRevision:1,signingOut:false,
  recordingStarting:false,nexaHasMeaningfulSession:()=>true,
  nexaHideRestoreBanner:()=>{context.hidden=true},localStorage:{getItem(){throw Error('unexpected read')}}};
 const check=vm.runInNewContext(html.slice(start,end)+';nexaCheckRecoverableSession',context);
 return check().then(()=>assert.equal(context.hidden,true));
});
