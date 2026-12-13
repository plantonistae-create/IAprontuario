/* Radar Studio -> Radar operacional (app real, fixtures sintéticas, sem chamada paga).
 * Prova: (1) com chave desligada a versão publicada NÃO altera o Radar; (2) ligada, a ordem/elegibilidade do médico muda as perguntas do Radar na PRÓXIMA consulta;
 * (3) a consulta em curso permanece na versão fixada; (4) o rollback restaura o comportamento original; (5) desligar a chave restaura o motor original.
 * Uso: node tests/nexa-radar-studio-runtime.e2e.cjs [chromium|webkit] */
const h=require('./helpers/radar3-harness.cjs');const assert=require('node:assert/strict');
const kind=process.argv[2]||'chromium';
const HDA='Paciente de 40 anos, mulher. Cefaleia há dois dias, com febre.';
(async()=>{const {server,port}=await h.serve();const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true;
 const t=async(n,f)=>{try{await f();console.log('PASS',kind,n)}catch(e){ok=false;console.log('FAIL',kind,n,String(e.message).split('\n')[0])}};
 for(const [view,vp,ctx] of [['desktop',{width:1440,height:1000},{}],['mobile',{width:390,height:844},{hasTouch:true,isMobile:true}]]){
  const p=await h.open(b,port,vp,ctx);const errs=[];p.on('pageerror',e=>errs.push(String(e)));
  await p.waitForFunction(()=>window.nexaStudioRuntime&&window.NexaRadarStudio,null,{timeout:15000});
  const fill=async()=>{await p.evaluate(h=>{for(const [k,v] of [['queixa_principal','cefaleia'],['hda',h]]){const el=document.querySelector(`.field[data-key="${k}"] textarea`);if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}}},HDA);await p.evaluate(()=>window.nexaRadar.recalculate({force:true}))};
  const order=()=>p.evaluate(()=>window.nexaRadar.state.items.map(i=>i.concept));
  const newConsult=async()=>{await p.evaluate(()=>window.nexaRadar.reset(window.currentProf.id));await fill()};
  const admin=src=>p.evaluate(async src=>{const seed=await (await fetch('./studio/radar-studio-seed.json')).json();const st=window.NexaRadarStudio.createStore({seed,owner:window.currentProf.id,isAdmin:true,storage:window.localStorage});return eval('('+src+')')(st)},src);
  const tag=kind+'/'+view;
  await newConsult();const base=await order();
  await t(tag+' baseline: Radar original ativo, nenhuma versão Studio',async()=>{assert.ok(base.includes('trauma')&&base.includes('headachePattern'),JSON.stringify(base));assert.equal(await p.evaluate(()=>window.nexaRadar.state.studio||null),null)});
  const v1=await admin(`st=>{const n=st.createDraft('e2e');const e=st.edit(n,c=>{c.q['cefaleia:headTrauma']={order:-2};c.q['cefaleia:patternChange']={priority_eligible:false}});if(!e.ok)throw new Error(JSON.stringify(e.errors));st.submitForReview(n);st.validateHighRisk(n,{note:'Validação clínica de teste com casos sintéticos autorizados',cases:['sintetico-1']});st.approve(n);st.publish(n,st.state().active);return n}`);
  await t(tag+' versão publicada com a chave desligada não altera o Radar',async()=>{await newConsult();assert.deepEqual(await order(),base)});
  await admin(`st=>st.setRuntime(true)`);
  await t(tag+' chave ligada: ordem do médico vale na próxima consulta; gravidade primeiro; nada removido',async()=>{await newConsult();const o=await order();
   assert.notDeepEqual(o,base);assert.deepEqual(o.slice(0,3),base.slice(0,3),'gravidade (sudden, focal, meningism) permanece à frente');
   assert.ok(o.indexOf('trauma')<base.indexOf('trauma'),'trauma subiu');assert.ok(o.indexOf('headachePattern')>o.indexOf('trauma'),'padrão inelegível depois');assert.equal(o.length,base.length);
   assert.equal(await p.evaluate(()=>window.nexaRadar.state.studio.version),v1);
   const cards=await p.locator('#r3Focus .r3-card').count();assert.ok(cards>=1&&cards<=3,'cards '+cards)});
  await t(tag+' consulta em curso permanece na versão fixada (rollback/desligar durante o atendimento só vale na próxima)',async()=>{
   await admin(`st=>st.setRuntime(false)`);await p.evaluate(()=>window.nexaRadar.recalculate({force:true}));assert.ok(await p.evaluate(()=>!!window.nexaRadar.state.studio),'ainda fixada');
   await newConsult();assert.deepEqual(await order(),base,'próxima consulta: chave desligada = Radar original')});
  await t(tag+' rollback efetivo: v2 desativa pergunta; rollback para v1 restaura',async()=>{
   await admin(`st=>st.setRuntime(true)`);
   const v2=await admin(`st=>{const n=st.createDraft('v2');st.edit(n,c=>{c.q['cefaleia:headTrauma']={enabled:false}});st.submitForReview(n);st.validateHighRisk(n,{note:'Validação clínica de teste com casos sintéticos autorizados',cases:['sintetico-1']});st.approve(n);st.publish(n,st.state().active);return n}`);
   await newConsult();assert.ok(!(await order()).includes('trauma'),'v2: trauma removida');
   await admin(`st=>st.rollback(${v1})`);await newConsult();const o=await order();assert.ok(o.includes('trauma')&&o.indexOf('trauma')<base.indexOf('trauma'),'v1 restaurada: '+JSON.stringify(o))});
  await t(tag+' isolamento: outro médico não é afetado',async()=>{const r=await p.evaluate(async()=>{const seed=await (await fetch('./studio/radar-studio-seed.json')).json();const rt=window.NexaRadarStudioRuntime.createRuntime({seed,core:window.NexaRadarStudio,storage:window.localStorage});rt.begin('x','outro-medico');return rt.status()});assert.equal(r.enabled,false)});
  assert.deepEqual(errs,[],tag+' page errors '+errs.join('|'));await p.context().close();
 }
 await b.close();server.close();console.log(ok?'STUDIO_RUNTIME_E2E_PASS':'STUDIO_RUNTIME_E2E_FAIL');process.exit(ok?0:1)})();
