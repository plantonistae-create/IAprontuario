// "Concluir atendimento" na página real, dados sintéticos: nada que o médico escreveu se perde e nada o prende na tela.
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict')
const {novoAtendimento}=require('./helpers/start-visit.cjs')
const MIC=()=>{const fake=async()=>{const c=new (window.AudioContext||window.webkitAudioContext)();(window.__ctxs=window.__ctxs||[]).push(c);c.resume().catch(()=>{});const o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream};try{Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}}
async function test(browser,port,engine,width){
 const mobile=width<700,p=await h.open(browser,port,{width,height:mobile?844:975},{isMobile:mobile,hasTouch:mobile,permissions:engine==='webkit'?[]:['microphone']})
 p.setDefaultTimeout(15000)
 if(engine==='webkit'){
  await p.context().addInitScript(MIC);await p.reload({waitUntil:'domcontentloaded'})
  await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'),null,{timeout:40000})
  ;(async()=>{while(!p.isClosed()){await p.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await new Promise(r=>setTimeout(r,250))}})()
 }
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 // Na falha, mostra onde parou: sem isso um tempo esgotado não diz nada.
 const estado=()=>p.evaluate(()=>({fase:document.body.dataset.nexaClinicalPhase,r3:document.body.dataset.r3Phase,etapa:document.body.dataset.nexaStage,inicio:document.body.classList.contains('doctor-home-open'),salvo:document.getElementById('saveState')?.textContent,status:document.getElementById('status')?.textContent,gravando:window.nexaRadarTransport?.recording?.(),gravador:document.getElementById('recBtn')?.dataset.recordingState,recDes:document.getElementById('recBtn')?.disabled,processar:!document.getElementById('processBtn')?.disabled,consent:document.getElementById('consent')?.checked,id:window.nexaEncounterAutosave18101?.currentEncounterId?.(),hda:document.querySelector('[data-key=hda] textarea')?.value.length,avisos:window.__avisos,ctx:(window.__ctxs||[]).map(c=>c.state).slice(-2)})).catch(e=>String(e))
 await p.evaluate(()=>{window.__avisos=[];new MutationObserver(l=>l.forEach(m=>m.addedNodes.forEach(n=>{const t=(n.textContent||'').trim();if(n.parentElement===document.body&&t&&t.length<260)window.__avisos.push(t)}))).observe(document.body,{childList:true})})
 const click=s=>p.locator(s).first().click(),wait=(f,a)=>p.waitForFunction(f,a).catch(async e=>{console.error('PAROU EM',String(f).slice(0,140),JSON.stringify(await estado()));throw e})
 const id=()=>p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId())
 const saved=i=>p.evaluate(async i=>(await window.nexaEncounterAutosave18101.get(i)),i)
 const field=k=>p.locator(`[data-key=${k}] textarea`).first()
 const review=async()=>{
  await novoAtendimento(p)
  if(!await p.locator('#consent').isChecked())await p.locator('#consent').check()
  await click('#recBtn');await wait(()=>window.nexaRadarTransport.recording());await p.waitForTimeout(1700)
  await click('#nfTopEnd:visible,#nfFinish:visible');await wait(()=>!document.getElementById('processBtn').disabled)
  await click('#nfProcess:visible,#nfTopProcess:visible,#processBtn:visible')
  await wait(()=>document.body.dataset.nexaClinicalPhase==='review');await p.locator('[data-ce41-bar=conclude]').waitFor()
  // A revisão acabou de abrir e a tela ainda se ajeita: espera o botão ficar parado por 300 ms, como faria uma pessoa.
  await wait(()=>{const t=document.querySelector('[data-ce41-bar=conclude]')?.getBoundingClientRect().top,c=window.__barra||(window.__barra={});if(c.top!==t){c.top=t;c.t=performance.now();return false}return performance.now()-c.t>=300})
  return id()
 }
 const done=old=>wait(old=>document.body.classList.contains('doctor-home-open')&&window.nexaEncounterAutosave18101.currentEncounterId()!==old&&!document.querySelector('[data-key=hda] textarea').value,old)
 const step=n=>process.env.NEXA_PASSO&&console.log(engine,width,n)
 await wait(()=>document.body.classList.contains('commercial41'))

 // 1. O médico escreve enquanto a última gravação ainda está indo para o servidor.
 const a=await review();step('tardia')
 await p.evaluate(()=>{const qa=window.__qa;qa.beforeHistoryWrite=async()=>{if(document.getElementById('saveState').textContent==='salvando…'||qa.solta)return;await new Promise(r=>{qa.solta=r})}})
 await click('[data-ce41-bar=conclude]');await wait(()=>!!window.__qa.solta)
 await field('hda').evaluate(el=>{el.value+='\nEDIÇÃO TARDIA';el.dispatchEvent(new Event('input',{bubbles:true}))})
 await p.evaluate(()=>window.__qa.solta());await done(a)
 assert.match((await saved(a)).fields.hda,/EDIÇÃO TARDIA/,'a edição feita durante a conclusão ficou guardada')
 assert.match((await p.evaluate(a=>window.nexaAuditOutbox18919.get(a+':final-v1'),a)).payload.fields.hda,/EDIÇÃO TARDIA/,'a cópia da auditoria é a versão final do médico')

 // 2. Campo apagado pelo médico: conclui, e a versão guardada respeita o apagamento.
 const b=await review();step('apagado')
 await field('alergias').evaluate(el=>{el.value='Alergia de teste';el.dispatchEvent(new Event('input',{bubbles:true}))})
 await wait(async b=>/teste/i.test((await window.nexaEncounterAutosave18101.get(b))?.fields?.alergias||''),b)
 await field('alergias').evaluate(el=>{el.value='';el.dispatchEvent(new Event('input',{bubbles:true}))})
 // A tela cresce no instante do toque: o clique continua valendo para o botão tocado, uma vez só.
 await p.evaluate(()=>{window.__saves=0;document.getElementById('updateHistoryBtn').addEventListener('click',()=>window.__saves++);window.addEventListener('pointerdown',()=>{const x=document.createElement('div');x.style.height='500px';x.id='salto';document.getElementById('ce41Bar').before(x);document.documentElement.style.overflowAnchor='none'},{once:true})})
 await click('[data-ce41-bar=conclude]');await done(b)
 assert.equal(await p.evaluate(()=>{document.getElementById('salto').remove();return window.__saves}),1,'um toque, uma conclusão')
 const sb=await saved(b);assert.equal(sb.fields.alergias||'','');assert.ok(sb.fields.hda)

 // 2b. Conduta apagada na ficha com um modelo ainda aberto no editor: conclui.
 const m=await review();step('modelo')
 await p.evaluate(()=>{const set=(el,v)=>{if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}};set(document.getElementById('conductRecordText'),'');set(document.querySelector('.field[data-key=conduta] textarea'),'TEXTO DO MODELO ABERTO')})
 await click('[data-ce41-bar=conclude]');await done(m)

 // 3. Auditoria bloqueada (423): conclui normalmente, o item fica guardado e não é reenviado em laço.
 await p.evaluate(()=>{const f=window.fetch;window.__n423=0;window.fetch=async(u,o)=>String(u?.url||u).includes('submit-audit-case')?(window.__n423++,Response.json({error:'AUDIT_GATE_C_NO_GO'},{status:423})):f(u,o)})
 const c=await review();step('423')
 await click('[data-ce41-bar=conclude]');await done(c);await wait(()=>window.__n423>0);await p.waitForTimeout(500)
 const n=await p.evaluate(()=>window.__n423)
 await p.evaluate(async()=>{for(const r of ['focus','online','visible','scheduled_retry'])await window.nexaAuditOutbox18919.flush(r)})
 assert.equal(await p.evaluate(()=>window.__n423),n,'sem reenvio automático depois do 423')
 const item=await p.evaluate(c=>window.nexaAuditOutbox18919.get(c+':final-v1'),c);assert.equal(item.state,'queued');assert.equal(item.next_attempt_at,null,'sem novo envio automático marcado');assert.ok(item.payload.fields.hda);assert.equal(item.sent_at,undefined)

 // 4. Ficha inteira apagada: o médico não fica preso.
 const d=await review();step('vazia')
 await p.evaluate(()=>document.querySelectorAll('.field[data-key] textarea').forEach(el=>{el.value='';el.dispatchEvent(new Event('input',{bubbles:true}))}))
 await click('[data-ce41-bar=conclude]')
 await wait(d=>document.body.classList.contains('doctor-home-open')&&window.nexaEncounterAutosave18101.currentEncounterId()!==d,d)

 assert.deepEqual(errors,[]);console.log('PASS concluir',engine,width);await p.context().close()
}
module.exports=test
if(require.main===module)(async()=>{
 const engine=process.argv[2]||'chromium',{server,port}=await h.serve(),browser=await h[engine].launch({args:engine==='chromium'?['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']:[]})
 try{for(const w of [1440,390].filter(w=>!process.argv[3]||+process.argv[3]===w))await test(browser,port,engine,w)}
 finally{await browser.close();server.close()}
})().then(()=>process.exit(0)).catch(e=>{console.error('Error',e.message);process.exit(1)})
