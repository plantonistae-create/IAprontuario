/* Radar guiado dentro do NEXA: conversa e clique, perfil, vitais no prontuário, recuperação, reserva. Texto injetado: sem áudio real, sem chamada paga.
 * Uso: node tests/nexa-radar-guiado.e2e.cjs [chromium|webkit] [pasta-das-capturas] */
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict'),path=require('node:path'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const kind=process.argv[2]||'chromium',fotos=process.argv[3];let uid=0
const say=async(p,t)=>{for(const l of t.split('\n'))await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'g'+i,transcript:l})}),[l,++uid]);await sleep(1100)}
const est=p=>p.evaluate(()=>window.nexaRadarGuiado.estado()),foco=p=>p.evaluate(()=>[...document.querySelectorAll('#rgFoco .g-card')].map(x=>x.dataset.q))
const g=(p,a,v)=>p.locator(`#nexaRG [data-g="${a}"][data-v="${v}"]`).first().click()
const nav=async(p,k,m)=>{if(m)await p.locator('#nmMenu').click();await p.locator('#ce41Side [data-a="nav:'+k+'"]').click()}
async function consulta(p,m){await nav(p,'mic',m);await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.locator('#nexaRG').waitFor();await sleep(500)}
;(async()=>{const {server,port}=await h.serve(),b=await h[kind].launch(kind==='webkit'?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true
const novo=b.newContext.bind(b);b.newContext=async o=>{const c=await novo(o);await c.addInitScript(()=>{window.NEXA_RADAR_GUIADO_PADRAO=true});return c}
await Promise.all([['desktop',{width:1440,height:1000},{}],['mobile',{width:390,height:844},{hasTouch:true,isMobile:true}]].map(async([view,vp,ctx])=>{
 const m=view==='mobile',tag=kind+'/'+view,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.message).split('\n').slice(0,6).join(' | '))}}
 const p=await h.open(b,port,vp,ctx);p.setDefaultTimeout(9000);await p.waitForFunction(()=>document.body.classList.contains('commercial41'));await sleep(800)
 const foto=n=>fotos?p.screenshot({path:path.join(fotos,`${kind}-${view}-${n}.png`),fullPage:true}):null
 await t('perfil com idade por toque e modelo de exame',async()=>{
  await consulta(p,m);assert.deepEqual(await foco(p),[],'sem queixa, sem pergunta');await g(p,'sexo','F');await g(p,'faixa','lactente');await p.locator('#rgPerfil [data-g=idade]').first().click()
  assert.equal(await p.evaluate(()=>window.nexaRadarGuiado.variante()),3);await g(p,'trocar','1');await g(p,'faixa','adulto');await g(p,'gest','nao');assert.equal(await p.evaluate(()=>window.nexaRadarGuiado.variante()),1)})
 await t('conversa responde, a lista anda e o Radar anterior fica escondido',async()=>{
  await say(p,'Paciente: Estou com diarreia desde ontem.');assert.deepEqual((await est(p)).hipoteses,['geca']);assert.deepEqual(await foco(p),['febre','evac','sangue','vomito','dorabd'])
  await say(p,'Médico: Tem sangue, muco ou pus nas fezes? Paciente: Não.');const e=await est(p);assert.equal(e.respostas.sangue?.v,'Não');assert.equal((await foco(p)).length,5);assert.ok(!(await foco(p)).includes('sangue'))
  for(const s of ['#r3Ess','#r3Focus','#r3Next'])assert.equal(await p.locator(s).isVisible(),false,s)})
 await t('clique corrige o que foi ouvido, o registro guarda os dois, desfazer funciona',async()=>{
  await g(p,'desfazer','sangue');assert.equal((await est(p)).respostas.sangue,undefined);await g(p,'r','sangue|Sim')
  const r=(await p.evaluate(()=>window.nexaRadarGuiado.registro())).filter(x=>x.ref==='sangue'&&x.tipo==='resposta');assert.deepEqual(r.map(x=>[x.valor,x.origem]),[['Não','speech_recognized'],[null,'physician_manual'],['Sim','physician_manual']]);assert.equal(r[2].revisa,r[1].seq)
  assert.ok(!JSON.stringify(r).includes('fezes'),'frase ouvida fora do registro')})
 await t('fixas: escrever e tocar logo em outro botão não perde nenhum dos dois',async()=>{
  await p.fill('[data-x=comorb]','hipertensão');await g(p,'r','alergia|Não');await sleep(400);const e=await est(p);assert.equal(e.respostas.comorb?.extra,'hipertensão');assert.equal(e.respostas.alergia?.v,'Não')})
 await t('vitais: cor, aviso e campo do prontuário; texto do médico no campo é preservado; HDA intocada',async()=>{
  const hda=await p.evaluate(()=>document.querySelector('.field[data-key=hda] textarea')?.value);await p.evaluate(()=>{document.getElementById('nexaVitalSigns').value='Glicemia 98 em jejum'})
  for(const[k,v]of[['pas','12x8'],['sat','92'],['t','38,4']]){await p.fill(`[data-gv=${k}]`,v);await p.press(`[data-gv=${k}]`,'Tab')}
  await p.fill('[data-gv=sat]','97');await p.press('[data-gv=sat]','Tab');await sleep(200)
  const v=await p.evaluate(()=>document.getElementById('nexaVitalSigns').value);assert.match(v,/^glicemia 98 em jejum\n/i);assert.equal((v.match(/sat/ig)||[]).length,1,v);assert.match(v,/97/);assert.ok(!v.includes('92'))
  assert.equal(await p.getAttribute('[data-k=t]','data-c'),'alto');assert.match(await p.innerText('#rgAvisos'),/antibiótico/);assert.equal(await p.evaluate(()=>document.querySelector('.field[data-key=hda] textarea')?.value),hda)})
 await t('conduta proposta recolhida, com fonte',async()=>{
  assert.equal(await p.locator('#rgConduta').evaluate(d=>d.open),false);await p.locator('#rgConduta summary').click();assert.ok(await p.locator('#rgConduta a').count());await foto('consulta')})
 await t('recuperação: o snapshot da consulta traz tudo de volta e não aceita outro dono',async()=>{
  const r=await p.evaluate(()=>{const R=window.nexaRadar,G=window.nexaRadarGuiado,s=JSON.parse(JSON.stringify(R.snapshot())),n=G.registro().length;R.restore(s,s.owner);const volta=[G.estado().respostas.sangue?.v,G.estado().vitais.sat,G.registro().length===n];R.restore(s,'outro');const outro=G.registro().length;R.restore(s,s.owner);return{volta,outro}})
  assert.deepEqual(r,{volta:['Sim','97',true],outro:0});await sleep(700);assert.equal(await p.inputValue('[data-gv=sat]'),'97')})
 await t('reserva: volta ao Radar anterior, lembra a escolha e retorna',async()=>{
  await p.locator('[data-rgt=anterior]').click();assert.equal(await p.locator('#nexaRG').isVisible(),false);assert.equal(await p.locator('#r3Ess').isVisible(),true);assert.equal(await p.evaluate(()=>window.nexaRadarGuiado.ativo()),false)
  await p.locator('[data-rgt=guiado]').click();assert.equal(await p.locator('#nexaRG').isVisible(),true);assert.equal(await p.locator('#r3Ess').isVisible(),false)})
 await t('sem rolagem lateral',async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0))
 await t('revisão mantém os vitais; nova consulta começa vazia',async()=>{
  await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review',null,{timeout:30000});await sleep(700)
  assert.match(await p.evaluate(()=>document.getElementById('nexaVitalSigns').value),/97/);assert.equal(await p.evaluate(()=>document.querySelector('#variant')?.value??'1'),'1');await foto('revisao')
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent('nexa:consultation-reset')));await p.evaluate(()=>window.nexaRadar.reset());await sleep(700);const e=await est(p);assert.deepEqual([e.hipoteses,Object.keys(e.respostas),e.perfil,await p.evaluate(()=>window.nexaRadarGuiado.registro().length)],[[],[],{},0])})
 await t('sem erro de JavaScript',async()=>assert.deepEqual(p.__errs,[]))
 await p.context().close()}))
await b.close();server.close();process.exit(ok?0:1)})().catch(e=>{console.error(e);process.exit(1)})
