/* Radar 3.3 — clinical pathway library + standardised pain intensity (focused). */
const {test}=require('node:test');const assert=require('node:assert/strict');
global.window=global;const E=require('../nexa-radar-engine');global.NexaRadarEngine=E;require('../nexa-radar-controller');const C=NexaRadarController;const P=require('../nexa-radar-pathways');
const real=i=>!['comorbidities','allergies','medicines'].includes(i.concept);
const run=(t,fields={})=>E.analyze({transcript:t,fields},{},[]);
const SCEN={
 'pw.cefaleia':'Paciente: Estou com cefaleia há dois dias.',
 'pw.lombalgia':'Paciente: Tenho lombalgia há uma semana.',
 'pw.cervicalgia':'Paciente: Estou com dor no pescoço há dois dias.',
 'pw.artralgia':'Paciente: Tenho dor no joelho há uma semana.',
 'pw.mialgia':'Paciente: Estou com mialgia há três dias, dor muscular.',
 'pw.entorse':'Paciente: Sofri uma entorse no tornozelo jogando futebol.',
 'pw.contusao':'Paciente: Levei uma pancada na perna, tem um hematoma.',
 'pw.trauma-extremidades':'Paciente: Caí da escada e bati o braço, trauma no braço.'
};
test('library is versioned, stable-id, references and every required section; no redundant question inside a pathway',()=>{
 assert.deepEqual(P.validate(E.concepts),[]);
 assert.match(P.LIBRARY_VERSION,/^\d+\.\d+\.\d+$/);assert.equal(P.MAX_PRIORITY_VISIBLE,3);
 for(const id of Object.keys(SCEN)){const p=P.pathways.find(x=>x.id===id);assert.ok(p,id);
  for(const k of ['activation','questions','examReminders','redFlags','references','version','title'])assert.ok(p[k]&&(p[k].length===undefined||p[k].length>0),id+':'+k);
  assert.ok(p.questions.every(x=>P.RESPONSE_TYPES.includes(x.type)),id+' response types');}
 assert.ok(P.pathways.some(p=>p.contextId==='respiratory')&&P.pathways.some(p=>p.contextId==='diarrhea'),'respiratory and GI contexts are reused');
 assert.equal(new Set(P.pathways.map(p=>p.id)).size,P.pathways.length);
});
test('each priority complaint activates its pathway, asks library questions (origin+version), never duplicates and does not widen context',()=>{
 for(const [id,text] of Object.entries(SCEN)){
  const a=run(text),ids=a.items.filter(real).map(i=>i.id);
  assert.ok(a.pathways.some(w=>w.id===id),id+' activated: '+JSON.stringify(a.pathways));
  assert.equal(new Set(ids).size,ids.length,id+' duplicate questions');
  assert.ok(a.items.some(i=>i.origin==='library'&&i.pathway?.version),id+' library origin');
  assert.ok(a.items.filter(real).length<=14,id+' not indiscriminately wide: '+ids.length);
 }
 // unrelated context is not activated by an unrelated complaint
 const cerv=run(SCEN['pw.cervicalgia']);assert.ok(!cerv.pathways.some(w=>['pw.entorse','pw.lombalgia','pw.respiratorio'].includes(w.id)));
 assert.ok(!cerv.items.some(i=>i.concept==='darkUrine'));
});
test('torcicolo is a neck complaint, not an entorse',()=>{assert.equal(E.facts({transcript:'Paciente: torcicolo desde ontem.'}).trauma.state,'not_asked')});
test('pathways drive specific alerts and exam reminders (not filled, only reminders)',()=>{
 const m=run(SCEN['pw.mialgia']);assert.equal(m.items.find(i=>i.concept==='darkUrine').priority,'critical');
 assert.equal(m.items.find(i=>i.concept==='muscleExam').response.kind,'exam');
 const c=run(SCEN['pw.contusao']);assert.equal(c.items.find(i=>i.concept==='compartment').priority,'critical');
 const n=run(SCEN['pw.cervicalgia']);assert.ok(n.items.some(i=>i.concept==='neckRom'&&i.response.kind==='exam'));
});
test('reused contexts are untouched: respiratory and gastrointestinal still activate their existing packs',()=>{
 const r=run('Paciente: Estou com tosse e falta de ar.');assert.ok(r.items.some(i=>i.concept==='dyspnea'||i.concept==='spo2'));
 const g=run('Paciente: Estou com diarreia desde ontem.');assert.ok(g.items.some(i=>i.concept==='hydration'));
 assert.ok(r.pathways.some(w=>w.id==='pw.respiratorio')&&g.pathways.some(w=>w.id==='pw.gastrointestinal'));
});
test('AI is complementary only: it cannot add a question outside an activated pathway nor remove library questions',()=>{
 const base=run(SCEN['pw.cervicalgia']);
 const ai=E.analyze({transcript:SCEN['pw.cervicalgia']},{},[{concept:'darkUrine',contextEvidence:'dor no pescoço há dois dias'}]);
 assert.ok(!ai.items.some(i=>i.concept==='darkUrine'));assert.deepEqual(ai.items.map(i=>i.id),base.items.map(i=>i.id));
});
test('pain intensity: every painful pathway uses the standard [FRACA][MODERADA][FORTE] + optional 0-10 spec, with no automatic conversion',()=>{
 for(const id of Object.keys(SCEN)){const it=run(SCEN[id]).items.find(i=>i.concept==='intensity');if(!it)continue;
  assert.equal(it.response.kind,'pain');assert.deepEqual(it.response.levels,['fraca','moderada','forte']);assert.equal(it.response.scale.max,10);assert.equal(it.response.convertsAutomatically,false);}
 for(const id of ['pw.cefaleia','pw.lombalgia','pw.cervicalgia','pw.artralgia','pw.mialgia','pw.entorse','pw.contusao','pw.trauma-extremidades'])
  assert.ok(run(SCEN[id]).items.some(i=>i.concept==='intensity'),id+' asks pain intensity');
});
test('pain records: qualitative and numeric are separate, 0 is valid, invalid refused, origin and time recorded',()=>{
 const q=P.painRecord({qualitative:'MODERADA'},{origin:'physician_manual',at:'2026-12-04T10:00:00.000Z'});
 assert.deepEqual(Object.keys(q),['qualitative']);assert.equal(q.qualitative.value,'moderada');assert.equal(q.qualitative.origin,'physician_manual');
 const n=P.painRecord({numeric:0});assert.equal(n.numeric.value,0);assert.equal(n.qualitative,undefined);
 const both=P.painRecord({qualitative:'forte',numeric:3,complement:'em pontada'});assert.equal(both.qualitative.value,'forte');assert.equal(both.numeric.value,3);
 assert.throws(()=>P.painRecord({numeric:11}));assert.throws(()=>P.painRecord({numeric:2.5}));assert.throws(()=>P.painRecord({qualitative:'horrível'}));assert.throws(()=>P.painRecord({}));
 assert.deepEqual(P.painFromText('Paciente: a dor é forte'),{qualitative:{value:'forte',evidence:'dor e forte'},numeric:null});
 assert.equal(P.painFromText('Paciente: dou nota 7 de 10').qualitative,null);assert.equal(P.painFromText('dor 2/10').qualitative,null);
 assert.equal(P.painFromText('dor leve, 8/10').qualitative.value,'fraca');assert.equal(P.painFromText('dor leve, 8/10').numeric.value,8);
});
test('answering pain is consultive: ledger keeps structured pain (separate), history is append-only, clinical fields are untouched',()=>{
 const fields={hda:'Dor no pescoço.',exame_fisico:'Sem queixas.'};let applied=0;const snap=()=>JSON.stringify(fields);const before=snap();
 const ad={context:()=>({fields,transcript:SCEN['pw.cervicalgia']}),publish(){},apply(){applied++},analyze:()=>new Promise(()=>{}),persist(){}};
 const api=C.create(ad);api.setOwner('dr-1');api.recalculate({force:true});
 const it=api.state.items.find(i=>i.concept==='intensity');assert.ok(it);
 api.respond(it.id,'Intensidade da dor: moderada','answer',{pain:{qualitative:'moderada'}});
 let rec=api.snapshot().ledger[it.id];assert.equal(rec.pain.qualitative.value,'moderada');assert.equal(rec.pain.numeric,undefined);assert.equal(rec.origin,'physician_manual');assert.equal(rec.validated_by_physician,true);
 // an answered question leaves the open list; a later revision (reopened by the physician) goes through the engine and keeps the earlier answer
 const out=E.answer({fields,transcript:SCEN['pw.cervicalgia']},api.snapshot().ledger,it,'Escala numérica: 6/10','answer',{write:false,pain:{numeric:6}});
 rec=out.ledger[it.id];assert.equal(rec.pain.numeric.value,6);assert.equal(rec.pain.qualitative,undefined,'no cross conversion');assert.equal(rec.revisions.length,1,'earlier answer preserved');assert.equal(rec.revisions[0].pain.qualitative.value,'moderada');
 assert.equal(applied,0);assert.equal(snap(),before);
});
test('library items carry origin and pathway through the question trace; deferral is logged',()=>{
 const ad={context:()=>({fields:{},transcript:SCEN['pw.mialgia']}),publish(){},apply(){},analyze:()=>new Promise(()=>{}),persist(){}};
 const api=C.create(ad);api.setOwner('dr-1');api.recalculate({force:true});
 const s=api.snapshot();assert.ok(s.questionTrace.some(q=>q.origin==='library'&&q.pathway&&q.pathway.id==='pw.mialgia'));assert.ok(s.questionTrace.every((q,i)=>q.order>=1&&q.at));
 assert.equal(s.radar.library,P.LIBRARY_VERSION);assert.equal(s.radar.engine,E.ENGINE_VERSION);
 const first=api.state.items.find(i=>i.concept==='darkUrine');assert.equal(api.noteDeferred(first.id),true);assert.ok(api.snapshot().clinicalAudit.some(a=>a.action==='deferred'&&a.id===first.id));
});
test('UI keeps the visual limit of three priority questions',()=>{
 const src=require('fs').readFileSync(require('path').join(__dirname,'../nexa-radar3.js'),'utf8');assert.match(src,/slice\(0,3\)/);assert.match(src,/pain-lvl/);assert.match(src,/FRACA[\s\S]{0,120}MODERADA[\s\S]{0,120}FORTE/);
});
test('recovery after interruption: snapshot → restore keeps origin, pathway, order, deferral and structured pain',()=>{
 const mk=()=>{const ad={context:()=>({fields:{},transcript:SCEN['pw.cervicalgia']}),publish(){},apply(){},analyze:()=>new Promise(()=>{}),persist(){}};const a=C.create(ad);a.setOwner('dr-1');return a};
 const a=mk();a.recalculate({force:true});const pain=a.state.items.find(i=>i.concept==='intensity');a.respond(pain.id,'Intensidade da dor: forte; Escala numérica: 8/10','answer',{pain:{qualitative:'forte',numeric:8}});
 const d=a.state.items.find(i=>i.concept==='focal');a.noteDeferred(d.id);const saved=JSON.parse(JSON.stringify(a.snapshot()));
 const b=mk();b.restore(saved,'dr-1');const s=b.snapshot();
 assert.equal(s.ledger.intensity.pain.qualitative.value,'forte');assert.equal(s.ledger.intensity.pain.numeric.value,8);
 assert.ok(s.questionTrace.some(q=>q.origin==='library'&&q.pathway&&q.pathway.id==='pw.cervicalgia'&&q.order>0&&q.at));
 assert.ok(s.clinicalAudit.some(x=>x.action==='deferred'&&x.id===d.id));
});
