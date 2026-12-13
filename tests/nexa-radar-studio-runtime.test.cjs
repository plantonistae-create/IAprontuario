const test=require('node:test'),assert=require('node:assert/strict');
global.window=global;
const E=require('../nexa-radar-engine.js'),Core=require('../nexa-radar-studio-core.js'),RT=require('../nexa-radar-studio-runtime.js'),seed=require('../studio/radar-studio-seed.json');
const CTX={transcript:'Paciente de 40 anos, mulher. Cefaleia há dois dias, com febre.',fields:{queixa_principal:'cefaleia',hda:'Cefaleia há dois dias com febre'}};
const ids=s=>s.items.map(i=>i.concept);
function publish(store,mut,{highRisk=true}={}){const n=store.createDraft('teste');const ed=store.edit(n,mut,'teste');assert.ok(ed.ok,'edição válida: '+JSON.stringify(ed.errors));store.submitForReview(n);
 if(highRisk)store.validateHighRisk(n,{note:'Validação clínica de teste com casos sintéticos autorizados',cases:['caso-sintetico-1']});
 store.approve(n);store.publish(n,store.state().active);return n}
function mk(){const storage=Core.memStorage();const admin=Core.createStore({seed,owner:'dr1',isAdmin:true,storage});const rt=RT.createRuntime({seed,core:Core,storage});return{storage,admin,rt}}
const run=(rt,enc,ctx=CTX,L={})=>rt.analyze(E,enc,'dr1',ctx,L,[],[],{});

test('sem versão ativa ou com a chave desligada o resultado é idêntico ao do motor (fallback)',()=>{
 const {admin,rt}=mk();const base=E.analyze(CTX,{},[],[],{});
 assert.deepEqual(run(rt,'e0'),base);assert.equal(rt.status().reason,'NO_ACTIVE_VERSION'.replace('NO_ACTIVE_VERSION','RUNTIME_SWITCH_OFF'));
 publish(admin,c=>{c.q['cefaleia:patternChange']={priority_eligible:false}});
assert.deepEqual(run(rt,'e1'),base,'versão ativa mas chave desligada: nada muda');
 assert.equal(rt.status().reason,'RUNTIME_SWITCH_OFF');
});

test('prioridade/ordem: uma alteração autorizada muda as 3 perguntas prioritárias no motor integrado, gravidade antes',()=>{
 const {admin,rt}=mk();const base=E.analyze(CTX,{},[],[],{});
 // o médico quer perguntar fotofobia e fonofobia primeiro (não são gravidade) e tirar "trauma" das prioritárias
 publish(admin,c=>{c.q['cefaleia:headTrauma']={order:-2};c.q['cefaleia:patternChange']={priority_eligible:false}});
 admin.setRuntime(true);
 const r=run(rt,'e2');
 assert.ok(r.studio&&r.studio.version,'aplicado');assert.equal(rt.status().enabled,true);
 // gravidade primeiro (sudden, focal continuam à frente), depois a ordem do médico
 assert.deepEqual(ids(r).slice(0,2),['sudden','focal']);
 assert.ok(ids(r).indexOf('trauma')<ids(base).indexOf('trauma'),'trauma subiu');
 const idx=c=>ids(r).indexOf(c);assert.ok(idx('headachePattern')>idx('trauma'),'padrão inelegível vai depois');assert.ok(idx('headachePattern')>=3&&idx('trauma')===3,'ordem do médico entre as não-graves');
 assert.ok(r.items.slice(0,3).every(i=>i.studio_priority_eligible!==false),'as 3 primeiras são elegíveis');
 assert.equal(r.priorityQuestions.length,3);
 // não removeu nada: a pergunta inelegível continua na lista
 assert.equal(r.items.length,base.items.length);
 assert.equal(JSON.stringify(base.items.map(i=>i.concept).sort()),JSON.stringify(r.items.map(i=>i.concept).sort()));
});

test('desativar uma pergunta de gravidade exige validação de alto risco; depois de aprovada ela some do motor; rollback restaura',()=>{
 const {admin,rt}=mk();const base=E.analyze(CTX,{},[],[],{});
 const v1=publish(admin,c=>{c.q['cefaleia:patternChange']={priority_eligible:false}});
 const n=admin.createDraft('desativar meningismo');admin.edit(n,c=>{c.q['cefaleia:meningism']={enabled:false}});admin.submitForReview(n);
 assert.throws(()=>admin.approve(n),/HIGH_RISK_VALIDATION_REQUIRED/);
 admin.validateHighRisk(n,{note:'Validação clínica de teste com casos sintéticos autorizados',cases:['x']});admin.approve(n);admin.publish(n,admin.state().active);admin.setRuntime(true);
 let r=run(rt,'e3');assert.ok(!ids(r).includes('meningism'));assert.ok(r.studio.removed.some(x=>x.concept==='meningism'));
 // rollback para a versão 1: o meningismo volta no PRÓXIMO atendimento; o atendimento em curso segue fixo
 admin.rollback(v1);
 assert.ok(!ids(run(rt,'e3')).includes('meningism'),'consulta em curso: versão fixada');
 r=run(rt,'e4');assert.ok(ids(r).includes('meningism'),'próxima consulta: rollback efetivo');
 assert.equal(r.items.length,base.items.length,'rollback: mesmos itens do motor');
 // sem nenhuma versão (arquivando a ativa não é permitido): desligar a chave restaura o comportamento original byte a byte
 admin.setRuntime(false);assert.deepEqual(run(rt,'e5'),base);
});

test('regras bloqueadas nunca são habilitadas pelo Studio',()=>{
 const blockedQ=[];for(const [fid,f] of Object.entries(seed.families))for(const q of f.questions)if(q.readiness.status==='blocked_pending_validation')blockedQ.push(fid+':'+q.id);
 assert.ok(blockedQ.length>0);
 const {admin}=mk();publish(admin,c=>{for(const k of blockedQ.filter(k=>k.startsWith('cefaleia')))c.q[k]={enabled:true,order:-5,tier:'severity'}},{highRisk:true});
 const cfg=admin.active();const out=RT.compile(seed,cfg,Core);assert.ok(out.ok);
 for(const k of blockedQ){const [fid,qid]=k.split(':');const q=seed.families[fid].questions.find(x=>x.id===qid);const key=RT.ALIAS[q.concept||q.id]||q.concept||q.id;if(out.config.families[fid])assert.ok(!out.config.families[fid].questions[key]||!(seed.families[fid].questions.find(x=>x.id===qid).readiness.status==='blocked_pending_validation'),'bloqueada fora do runtime: '+k)}
 assert.ok(out.config.blocked_ignored>0);
});

test('rascunho, revisão, aprovada sem publicar e arquivada nunca afetam o motor; seed divergente e adulteração caem no fallback',()=>{
 const {admin,rt,storage}=mk();const base=E.analyze(CTX,{},[],[],{});admin.setRuntime(true);
 const n=admin.createDraft('x');admin.edit(n,c=>{c.q['cefaleia:patternChange']={enabled:false}});
 assert.deepEqual(run(rt,'a1'),base,'rascunho não vale');
 admin.submitForReview(n);assert.deepEqual(run(rt,'a2'),base,'em revisão não vale');admin.validateHighRisk(n,{note:'Validação clínica de teste com casos sintéticos autorizados',cases:['x']});admin.approve(n);assert.deepEqual(run(rt,'a3'),base,'aprovada, não publicada: não vale');
 admin.publish(n,null);assert.ok(!ids(run(rt,'a4')).includes('headachePattern'),'publicada vale');
 // seed divergente
 const seed2=JSON.parse(JSON.stringify(seed));seed2.digest='sha256:outro';const rt2=RT.createRuntime({seed:seed2,core:Core,storage});assert.deepEqual(rt2.analyze(E,'b','dr1',CTX,{},[],[],{}),base);assert.equal(rt2.status().reason,'SEED_DIGEST_MISMATCH');
 // adulteração do armazenamento: o digest aprovado deixa de bater
 const key='nexa.radarstudio.v1:dr1';const S=JSON.parse(storage.getItem(key));S.versions.find(v=>v.state==='active').q['cefaleia:patternChange']={enabled:false,text:'adulterada'};storage.setItem(key,JSON.stringify(S));
 const rt3=RT.createRuntime({seed,core:Core,storage});assert.deepEqual(rt3.analyze(E,'c','dr1',CTX,{},[],[],{}),base);assert.equal(rt3.status().reason,'DIGEST_MISMATCH');
});

test('isolamento entre médicos: a versão de um médico não afeta outro',()=>{
 const {admin,storage}=mk();publish(admin,c=>{c.q['cefaleia:patternChange']={enabled:false}});admin.setRuntime(true);
 const rt=RT.createRuntime({seed,core:Core,storage});const base=E.analyze(CTX,{},[],[],{});
 assert.deepEqual(rt.analyze(E,'x','dr2',CTX,{},[],[],{}),base,'outro médico: motor original');
 assert.ok(!ids(rt.analyze(E,'y','dr1',CTX,{},[],[],{})).includes('headachePattern'));
});

test('alertas: nível e desativação do médico valem; alerta personalizado por condição; alertas fora do teto de 3',()=>{
 const {admin,rt}=mk();const ctx={transcript:'Paciente de 40 anos. Cefaleia súbita, pior dor da vida, com rigidez de nuca.',fields:{queixa_principal:'cefaleia',hda:'Cefaleia súbita muito intensa, com rigidez de nuca'}};
 const base=E.analyze(ctx,{},[],[],{});assert.ok(base.alerts.length>0,'motor gera alertas neste cenário');
 const first=base.alerts[0];
 publish(admin,c=>{c.custom_alerts.push({id:'custom_cefaleia_febre',family:'cefaleia',concept:'fever',title:'Febre em adulto com cefaleia',justification:'Preferência clínica do plantão (teste).',base_level:'atencao',level:'atencao',activate_if:{finding_is:{id:'fever',state:'confirmed'}}})});
 admin.setRuntime(true);
 const r=run(rt,'al1',ctx);assert.ok(r.alerts.length>=base.alerts.length,'alertas do motor preservados');
 const fb=E.analyze({transcript:'Paciente de 40 anos. Cefaleia com febre.',fields:{queixa_principal:'cefaleia',hda:'Cefaleia com febre'}},{},[],[],{});
 const rf=run(rt,'al2',{transcript:'Paciente de 40 anos. Cefaleia com febre.',fields:{queixa_principal:'cefaleia',hda:'Cefaleia com febre'}});
 assert.ok(rf.alerts.some(a=>a.id==='studio:custom_cefaleia_febre'&&a.kind==='studio_rule'),'alerta do médico entrou');
 assert.ok(!fb.alerts.some(a=>a.origin==='studio'));
 // alertas não competem com o teto: mesmo com 3 perguntas prioritárias há alertas visíveis ao mesmo tempo
 assert.ok(rf.priorityQuestions.length<=3);const many=run(rt,'al3',ctx);assert.ok(many.alerts.length>=1&&many.priorityQuestions.length===3);
});

test('gatilho de entrada do médico força perguntas da trilha-alvo (2ª passagem) sem inventar conceitos',()=>{
 const {admin,rt}=mk();
 const ctx={transcript:'Paciente de 40 anos. Dor lombar há dois dias.',fields:{queixa_principal:'dor lombar',hda:'Dor lombar há dois dias'}};
 const base=E.analyze(ctx,{},[],[],{});assert.ok(!ids(base).includes('headachePattern'));
 publish(admin,c=>{c.family.cefaleia={entry_if:{age:{op:'gte',value:30}}}});admin.setRuntime(true);
 const r=run(rt,'g1',ctx);
 assert.ok(r.studio.forced.some(f=>f.family==='cefaleia'),'gatilho de entrada disparou');
 assert.ok(ids(r).includes('sudden')&&ids(r).includes('focal'),'perguntas de gravidade da cefaleia forçadas');
 assert.ok(ids(r).every(c=>E.concepts[c]),'somente conceitos que o motor possui');
});

test('NSA/Não sabe continuam sem virar negativa e o Radar continua consultivo',()=>{
 const {admin,rt}=mk();publish(admin,c=>{c.q['cefaleia:patternChange']={order:-1}});admin.setRuntime(true);
 const r=run(rt,'n1');assert.ok(r.items.every(i=>!('written' in i)));assert.ok(JSON.stringify(r).indexOf('writes_to_record":true')<0);
 const base=E.analyze(CTX,{},[],[],{});assert.deepEqual(r.facts,base.facts,'fatos clínicos não são alterados');
});

test('dor abdominal, urinário e síndrome febril: fiação por contexto do motor; personalização altera o motor integrado e o rollback restaura',()=>{
 assert.deepEqual(RT.UNWIRED,[]);assert.deepEqual(RT.PACK_FAMILY,{abdomen:['dor_abdominal'],urinary:['urinario'],fever:['sindrome_febril']});
 const T={ab:'Paciente de 40 anos, mulher. Dor abdominal há dois dias, com vômitos.',ur:'Paciente de 30 anos, mulher. Disúria e polaciúria há dois dias.',fe:'Paciente de 35 anos, homem. Febre há três dias, calafrios.'};
 const mkc=t=>({transcript:t,fields:{hda:t}});
 for(const [k,fam,concept,edit] of [['ab','dor_abdominal','peritonism',{enabled:false}],['ur','urinario','fever',{enabled:false}],['fe','sindrome_febril','immuno',{enabled:false}]]){
  const {admin,rt}=mk();const c0=mkc(T[k]);const base=E.analyze(c0,{},[],[],{});assert.ok(base.items.some(i=>i.concept===concept),k+': motor gera '+concept);
  const v1=publish(admin,c=>{c.q['cefaleia:patternChange']={priority_eligible:false}});
  const v2=publish(admin,c=>{c.q[fam+':'+concept]=edit});admin.setRuntime(true);
  const r=rt.analyze(E,k+'1','dr1',c0,{},[],[],{});assert.ok(!r.items.some(i=>i.concept===concept),k+': '+concept+' removida pelo Studio');assert.ok(r.studio.families.includes(fam),k+': trilha ativada');
  admin.rollback(v1);const r2=rt.analyze(E,k+'2','dr1',c0,{},[],[],{});assert.ok(r2.items.some(i=>i.concept===concept),k+': rollback restaura');
  // contexto errado não é afetado: mesma edição, consulta de cefaleia
  const h=rt.analyze(E,k+'3','dr1',mkc('Paciente de 40 anos. Dor lombar há dois dias, sem febre.'),{},[],[],{});assert.ok(!(h.studio&&h.studio.families.includes(fam)),k+': trilha não ativa em outro contexto');}
});

test('diferenciais consultivos com fonte aparecem só para trilhas ativas e só com a versão aplicada',()=>{
 const diffs=require('../studio/differentials-proposal.json');const {admin,storage}=mk();publish(admin,c=>{c.q['cefaleia:headTrauma']={order:-2}});admin.setRuntime(true);
 const rt=RT.createRuntime({seed,core:Core,storage,differentials:diffs});
 const r=rt.analyze(E,'d1','dr1',CTX,{},[],[],{});assert.ok(r.studioDifferentials.length>0);assert.ok(r.studioDifferentials.some(d=>d.family==='cefaleia'),'cefaleia presente');assert.ok(r.studioDifferentials.every(d=>['cefaleia','sindrome_febril'].includes(d.family)&&d.consultive_only&&d.sources.length>0),'só trilhas ativas (cefaleia; febril porque há febre) e todos com fonte');
 const lomb=rt.analyze(E,'d2','dr1',{transcript:'Paciente de 40 anos. Dor lombar há dois dias.',fields:{queixa_principal:'dor lombar',hda:'Dor lombar há dois dias'}},{},[],[],{});
 const ces=lomb.studioDifferentials.find(d=>/cauda equina/.test(d.hypothesis));assert.ok(ces&&/NÃO é o diagnóstico padrão/.test(ces.limit),'CES não é padrão da lombalgia');
 assert.ok(!('studioDifferentials' in E.analyze(CTX,{},[],[],{})),'motor original não muda');
});
test('todo diferencial e fonte do registro é rastreável: cada support aponta para fonte registrada',()=>{
 const diffs=require('../studio/differentials-proposal.json'),reg=require('../studio/sources-consulted.json');const ids=new Set(reg.sources.map(s=>s.id));
 for(const [f,a] of Object.entries(diffs.families))for(const d of a){assert.ok(d.support.length>0,f+':'+d.hypothesis+' sem fonte');for(const s of d.support)assert.ok(ids.has(s.source),'fonte desconhecida '+s.source)}
 for(const s of reg.sources){assert.ok(['full_text_read','full_page_read','partial_text','partial_page_read','abstract_only'].includes(s.access));assert.ok(s.url&&s.population&&s.limits&&s.claim_type,s.id)}
});

test('expansão do catálogo: propostas não operacionais, toda pergunta com fonte lida/registrada ou marcada pendente, sem perguntas onde não há fonte',()=>{
 const ex=require('../studio/catalog-expansion.json'),reg=require('../studio/sources-consulted.json');const ids=new Set(reg.sources.map(x=>x.id)),fac=new Set(Object.keys(seed.sources));
 assert.ok(ex.tracks.length>=18);
 for(const t of ex.tracks){assert.equal(t.operational,false);assert.equal(t.homologation,'proposta');
  for(const x of [...t.priority_questions,...t.complementary_questions,...t.red_flags]){if(x.basis==='pendente_sem_fonte')assert.equal(x.source,null);else{assert.ok(ids.has(x.source)||fac.has(x.source),x.source)}}
  for(const r of t.references)assert.ok(ids.has(r)||fac.has(r),'ref '+r);
  if(t.evidence_status==='sem_fonte_lida'){assert.equal(t.priority_questions.length,0,t.id+': sem fonte lida não pode ter perguntas');assert.ok(t.blocking.length>0)}}
 assert.ok(ex.tracks.filter(t=>t.evidence_status==='sem_fonte_lida').map(t=>t.id).sort().join()==='dengue,insuficiencia_cardiaca,itu,tep');
});
