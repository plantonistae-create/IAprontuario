import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {makeFakeIndexedDB} from './helpers/fake-idb.mjs';

const source=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
const OWNER='aaaaaaaa-0000-4000-8000-000000000001',OTHER='bbbbbbbb-0000-4000-8000-000000000002';
const VISIT='cccccccc-0000-4000-8000-000000000003',SECOND='dddddddd-0000-4000-8000-000000000004';
const meta=()=>({originalNexaFields:{queixa_principal:'ALFA',hda:'Texto fictício.',comorbidades:'BETA',antecedentes:'GAMA',medicacoes:'DELTA',alergias:'ÉPSILON',conduta:''},originalNexaFieldsSource:'structured_generation'});
function world({db=makeFakeIndexedDB(),clock={now:new Date(2026,11,28,12).getTime()}}={}){
 const events=new Map(),winEvents=new Map(),dates=new Map();
 const listen=map=>(name,fn)=>{if(!map.has(name))map.set(name,[]);map.get(name).push(fn)};
 const emit=(map,name,event={})=>{for(const fn of map.get(name)||[])fn(event)};
 class MockDate extends Date{constructor(...args){super(...(args.length?args:[clock.now]))}static now(){return clock.now}}
 const context={Date:MockDate,TextEncoder,TextDecoder,crypto:webcrypto,indexedDB:db,document:{addEventListener:listen(events)},addEventListener:listen(winEvents),currentProf:{id:OWNER,clinical_access:true},lastProcessedMeta:meta(),visit:VISIT};
 context.nexaEncounterAutosave18101={currentEncounterId:()=>context.visit,get:async id=>dates.get(id)};context.window=context;
 vm.createContext(context);
 for(const name of ['nexa-local-seal-s93.js','nexa-fechar-dia.js'])vm.runInContext(source(name),context);
 const api=context.nexaFecharDia;
 const node=(field,value)=>({tagName:'TEXTAREA',id:field==='conduta'?'conductRecordText':'',value,closest:()=>({dataset:{key:field}})});
 const event=(type,target,isTrusted=true)=>emit(events,type,{target,isTrusted});
 const manual=(field,before,after)=>{const n=node(field,before);event('focusin',n);n.value=after;event('input',n);event('change',n);event('focusout',n)};
 const summary=async()=>copy(await api.summary());
 return {db,clock,context,api,node,event,manual,summary,emit:(type)=>emit(winEvents,type),saved:()=>{if(!dates.has(context.visit))dates.set(context.visit,{owner_user_id:context.currentProf.id,created_at:new Date(clock.now).toISOString()});api.checkpoint(context.currentProf.id,context.visit,dates.get(context.visit).created_at)}};
}

test('atendimentos e campos distintos, uma vez por campo por atendimento, ordenados',async()=>{
 const w=world();w.saved();w.saved();
 w.manual('medicacoes','DELTA','ZETA');w.manual('medicacoes','ZETA','ETA');
 w.manual('hda','Texto fictício.','Outro texto.');
 w.context.visit=SECOND;w.saved();w.manual('medicacoes','DELTA','TETA');
 assert.deepEqual(await w.summary(),{date:'2026-12-28',total:2,list:[{label:'Medicações',count:2},{label:'HDA',count:1}]});
 assert.equal(w.api.message(await w.summary(),'Confundiu termos.'),'Fechei o dia. O NEXA errou em: Confundiu termos. Mais corrigidos: Medicações 2, HDA 1.');
});
test('ignora caixa, espaços, pontuação, preenchimento intencional e eventos automáticos',async()=>{
 const w=world();w.saved();
 w.manual('hda','Texto fictício.',' TEXTO\n  FICTÍCIO!!! ');
 w.manual('exame_fisico','','EXAME SINTÉTICO');w.manual('conduta','','PLANO SINTÉTICO');
 w.api.edited('conduta','PLANO SINTÉTICO','PLANO ALTERADO');
 const n=w.node('alergias','ÉPSILON');w.event('focusin',n);n.value='AUTOMÁTICO';w.event('input',n,false);w.event('change',n,false);
 assert.deepEqual((await w.summary()).list,[]);
 assert.equal(w.api.message(await w.summary(),''),'Fechei o dia. Nenhum campo precisou de correção.');
});
test('avaliação reconhecida usa a referência existente; omissão e exclusão contam',async()=>{
 const w=world();w.context.lastProcessedMeta.assessment_reviews=[{action:'complaint_symptoms_prefilled',itens:[{nome:'SINTOMA FICTÍCIO'}]}];
 w.api.edited('hipotese_diagnostica','SINTOMA FICTÍCIO','AVALIAÇÃO SINTÉTICA');
 w.manual('queixa_principal','ALFA','');w.manual('alergias','ÉPSILON','');
 w.manual('comorbidades','BETA','OMEGA');w.manual('antecedentes','GAMA','OMEGA');
 assert.deepEqual((await w.summary()).list.map(x=>x.label),['Queixa','Comorbidades','Antecedentes','Alergias','Avaliação']);
});
test('campo gerado de plano ou exame, se não vazio, pode ser corrigido',async()=>{
 const w=world();Object.assign(w.context.lastProcessedMeta.originalNexaFields,{exame_fisico:'A',conduta:'B'});
 w.api.edited('exame_fisico','A','C');w.manual('conduta','B','D');
 assert.deepEqual((await w.summary()).list,[{label:'Exame',count:1},{label:'Plano',count:1}]);
});
test('edição sem geração e edição anterior à geração não viram correções',async()=>{
 const w=world();w.context.lastProcessedMeta=null;w.manual('hda','','Texto só do médico');w.saved();
 w.context.lastProcessedMeta=meta();w.manual('hda','Texto só do médico',' TEXTO SÓ DO MÉDICO! ');
 const n=w.node('hda','Texto fictício.');w.event('focusin',n);n.value='Alteração em curso';w.event('input',n);
 w.context.lastProcessedMeta=meta();w.event('change',n); // outra geração substituiu o contexto
 assert.deepEqual((await w.summary()).list,[]);
});
test('persistência local, isolamento de contas, marcas opacas e lição fora do armazenamento',async()=>{
 const w=world();w.saved();w.manual('medicacoes','DELTA','SEGREDO SINTÉTICO');
 const result=await w.summary();w.api.message(result,'LIÇÃO SINTÉTICA');
 const reopened=world({db:w.db,clock:w.clock});reopened.manual('medicacoes','DELTA','ZETA');
 assert.deepEqual(await reopened.summary(),result);
 reopened.context.currentProf={id:OTHER,clinical_access:true};reopened.emit('nexa:commercial-account');
 assert.equal((await reopened.summary()).total,0);reopened.context.visit=SECOND;reopened.saved();
 assert.equal((await reopened.summary()).total,1);assert.deepEqual((await reopened.summary()).list,[]);
 reopened.context.currentProf={id:OWNER,clinical_access:true};reopened.emit('nexa:commercial-account');assert.deepEqual(await reopened.summary(),result);
 const rows=[...w.db.raw('nexa-fechar-dia','dias').values()];
 assert.equal(rows.find(r=>r.id==='key').key.extractable,false);
 const serialized=JSON.stringify(rows);for(const s of [OWNER,OTHER,VISIT,'DELTA','SEGREDO SINTÉTICO','LIÇÃO SINTÉTICA'])assert.ok(!serialized.includes(s));
 const tokens=rows.filter(r=>r.day).flatMap(r=>Object.values(r.marks).flat());assert.ok(tokens.every(x=>/^[a-f0-9]{64}$/.test(x)));assert.equal(new Set(tokens).size,tokens.length);
});
test('data local, conserva 30 dias e apaga dias mais antigos inclusive de outra conta',async()=>{
 const w=world();w.saved();await w.summary();
 w.clock.now=new Date(2027,0,27,12).getTime();w.context.currentProf={id:OTHER,clinical_access:true};w.context.visit=SECOND;w.saved();await w.summary();
 assert.equal([...w.db.raw('nexa-fechar-dia','dias').values()].filter(x=>x.day).length,2);
 w.clock.now=new Date(2027,0,28,12).getTime();assert.equal((await w.summary()).total,0);
 assert.deepEqual([...w.db.raw('nexa-fechar-dia','dias').values()].filter(x=>x.day).map(x=>x.day),['2027-01-27']);
});
test('troca de conta durante edição e falha local não interferem na aplicação',async()=>{
 const w=world();const n=w.node('hda','Texto fictício.');w.event('focusin',n);n.value='Outro';w.event('input',n);
 w.context.currentProf={id:OTHER,clinical_access:true};w.emit('nexa:commercial-account');w.event('change',n);
 assert.equal((await w.summary()).total,0);
 w.db.failOpen=()=>new Error('Armazenamento bloqueado');assert.doesNotThrow(()=>w.saved());assert.doesNotThrow(()=>w.api.edited('hda','Texto fictício.','Outro'));
 assert.equal(await w.summary(),null);w.db.failOpen=null;w.saved();assert.equal((await w.summary()).total,1);
});

test('revisão de atendimento de ontem permanece no dia da criação',async()=>{
 const w=world();w.saved();await w.summary();
 w.clock.now=new Date(2026,11,29,12).getTime();w.manual('hda','Texto fictício.','Alteração sintética');
 assert.deepEqual(await w.summary(),{date:'2026-12-29',total:0,list:[]});
 const row=[...w.db.raw('nexa-fechar-dia','dias').values()].find(x=>x.day==='2026-12-28');assert.equal(row.marks.hda.length,1);assert.equal(row.marks.atendimentos.length,1);
});

test('vírgula, barra e ponto entre números contam como correção; lição nunca se perde',async()=>{
 const src=source('nexa-fechar-dia.js');
 const norm=new Function(src.match(/const norm=.*/)[0]+';return norm')();
 for(const [a,b] of [['2,5 mg','25 mg'],['12/8','128'],['1 0','10'],['2-3 dias','23 dias']])assert.notEqual(norm(a),norm(b));
 for(const [a,b] of [['2.5 mg','2,5 MG'],['Tosse, febre.','tosse febre'],['há  2 dias','HÁ 2 DIAS.']])assert.equal(norm(a),norm(b));
 const message=new Function(src.match(/function message[\s\S]*?\n}/)[0]+';return message')();
 assert.equal(message({list:[]},'Perdeu a alergia'),'Fechei o dia. O NEXA errou em: Perdeu a alergia. Nenhum campo precisou de correção.');
 assert.equal(message({list:[{label:'HDA',count:2}]},''),'Fechei o dia. Mais corrigidos: HDA 2.');
});
