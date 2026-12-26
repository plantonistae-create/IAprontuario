// Production entry point and native UI. Traffic restricted to loopback by radar3-harness.
const h=require('./helpers/radar3-harness.cjs'), assert=require('node:assert/strict')
const fs=require('node:fs')
const {novoAtendimento}=require('./helpers/start-visit.cjs')
async function test(browser,port,engine,width){
 const mobile=width<700
 const p=await h.open(browser,port,{width,height:mobile?844:975},{isMobile:mobile,hasTouch:mobile,permissions:engine==='webkit'?[]:['microphone']})
 p.setDefaultTimeout(7500)
 if(engine==='webkit'){
  // WebKit has no fake capture device: same synthetic microphone as tests/nexa-cross-consultation-guard.e2e.cjs
  await p.context().addInitScript(()=>{const fake=async()=>{const c=new (window.AudioContext||window.webkitAudioContext)();(window.__ctxs=window.__ctxs||[]).push(c);c.resume().catch(()=>{});const o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream};try{Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}})
  await p.reload({waitUntil:'domcontentloaded'})
  await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'),null,{timeout:40000})
  ;(async()=>{while(!p.isClosed()){await p.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await new Promise(r=>setTimeout(r,250))}})()
 }
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 const one=s=>p.locator(s).first(),click=s=>one(s).click(),btn=k=>'[data-a="'+k+'"]',c=k=>click(btn(k))
 // Navegação aprovada do 4.1: menu lateral (no celular, aberto pelo botão de menu).
 const nav=async k=>{if(mobile)await click('#nmMenu');await click('#ce41Side '+btn('nav:'+k))}
 const wait=fn=>p.waitForFunction(fn)
 const snap=async name=>{if(process.env.CE41_SCREEN)await p.screenshot({path:process.env.CE41_SCREEN+'/'+engine+width+name+'.png'})}
 const exam=one('[data-key=exame_fisico] textarea'),act=one('#conductRecordText')
 const key=engine+'-'+width
 try{
 await wait(()=>document.body.classList.contains('commercial41'))
 // Casca aprovada: menu do 4.1 e tela Início.
 assert.deepEqual(await p.evaluate(()=>[...document.getElementById('ce41Side').shadowRoot.querySelectorAll('[data-a^="nav:"]')].map(b=>b.textContent.trim())),['Início','Atendimento','Histórico','Biblioteca clínica','Locais de trabalho','Preferências','Suporte','Sair'])
 assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById('nfSide')).display),'none')
 await nav('site');await c('profile');await p.fill('#ce41Panel #name','Plantão '+key)
 await one('#ce41Panel #mode').selectOption({index:1});await c('saveSite:')
 await wait(()=>Object.keys(localStorage).some(k=>k.startsWith('nexa.commercial41.')))
 assert.equal(await p.evaluate(()=>JSON.stringify(localStorage).includes('Plantão ')),false)
 await p.reload({waitUntil:'domcontentloaded'})
 await wait(()=>document.body.classList.contains('commercial41'))
 await novoAtendimento(p)
 await wait(()=>window.nexaContinuousSoap1811.mode==='soap')
 assert.match(await one(mobile?'#ce41MobileSite':'#ce41Top '+btn('switch')).innerText(),/Plantão/)
 await nav('prefs');await c('orderGlobal')
 assert.equal(await p.locator('#ce41Panel .grip').count(),22)
 await one('#ce41Panel [data-sys="2"] .grip').press('Home')
 await click('#applyOrder')
 await nav('mic')
 assert.equal(await one('#consent').isChecked(),false)
 await one('#consent').check()
 await click('#recBtn')
 await wait(()=>window.nexaRadarTransport.recording())
 await p.waitForTimeout(1700)
 await click('#nfTopEnd:visible,#nfFinish:visible')
 await wait(()=>!document.getElementById('processBtn').disabled)
 await click('#nfProcess:visible,#nfTopProcess:visible,#processBtn:visible')
 await wait(()=>document.body.dataset.nexaClinicalPhase==='review')
 await one(btn('normal:0')).waitFor()
 assert.match(await one('[data-key=hda] textarea').inputValue(),/cefaleia/i)
 assert.equal(await exam.inputValue(),'')
 assert.equal(await one('#ce41Exam .sys button').getAttribute('data-a'),'normal:2')
 await c('normal:0');await c('custom:2');await c('region:Direita')
 await one('#ce41Exam [data-comp="0"]').selectOption({label:'MVUA'})
 const first=await exam.inputValue()
 assert.match(first,/DIREITA.*MVUA/i)
 assert.ok(first.indexOf('RESPIRATÓRIO')<first.indexOf('ESTADO GERAL'))
 await c('orderVisit');await one('[data-sys="0"] .grip').press('Home');await click('#applyOrder')
 assert.match(await exam.inputValue(),/^ESTADO GERAL/)
 await exam.fill((await exam.inputValue())+'\nMANUAL '+key)
 await c('normal:3');assert.ok((await exam.inputValue()).includes(('MANUAL '+key).toUpperCase()))
 await c('undoExam');assert.ok((await exam.inputValue()).includes(('MANUAL '+key).toUpperCase()))
 await one(btn('orderVisit')).scrollIntoViewIfNeeded();await snap('exam')
 const quick=one(btn('act:7'))
 if(!mobile){await quick.hover();await one('#phrase-tip').waitFor({state:'visible'});assert.match(await one('#phrase-tip').textContent(),/ATESTADO/)}
 await quick.click();await p.fill('#param0','2');await c('paramOK')
 assert.match(await act.inputValue(),/POR 2 DIA/)
 await act.fill((await act.inputValue())+'\nREVISÃO '+key)
 await c('act:3');assert.ok((await act.inputValue()).includes(('REVISÃO '+key).toUpperCase()))
 await snap('actions')
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
 for(const mode of ['continuous','soap']){
  await p.evaluate(m=>window.nexaContinuousSoap1811.setMode(m),mode)
  await click('#nexaFlowCopyAll')
  const copied=await p.evaluate(()=>__qa.clipboard)
  assert.ok(copied.includes(('MANUAL '+key).toUpperCase())&&copied.includes(('REVISÃO '+key).toUpperCase())&&copied.includes('HMP'))
  assert.equal(copied.includes('SUBJETIVO'),mode==='soap')
 }
 await c('customCopy');await c('copySelected')
 assert.ok((await p.evaluate(()=>__qa.clipboard)).includes(('MANUAL '+key).toUpperCase()))
 await p.context().setOffline(true)
 const saved=await p.evaluate(async()=>{const a=window.nexaEncounterAutosave18101,r=await a.preserve('test_commercial41',{sync:false});return [r.encounter_id,r.fields.exame_fisico,r.fields.conduta]})
 assert.equal(saved[1],await exam.inputValue());assert.equal(saved[2],await act.inputValue())
 await p.context().setOffline(false)
 await p.reload({waitUntil:'domcontentloaded'})
 await wait(()=>window.currentProf?.clinical_access&&window.nexaRecoverHistoryV1&&window.nexaOpenHistoryStage18122&&document.body.classList.contains('commercial41'))
 const restored=await p.evaluate(async id=>(await window.nexaEncounterAutosave18101.get(id))?.fields,saved[0])
 assert.equal(restored.exame_fisico,saved[1]);assert.equal(restored.conduta,saved[2])
 await p.evaluate(()=>__qa.switchUser('bbbbbbbb-0000-4000-8000-0000000000b2'))
 await wait(()=>window.currentProf?.id?.startsWith('bbbb')&&document.body.classList.contains('commercial41'))
 await wait(()=>document.getElementById('ce41Top').shadowRoot.querySelector('button').textContent.includes('Sem local'))
 assert.ok(!await p.evaluate(async id=>(await window.nexaEncounterAutosave18101.get(id))?.fields,saved[0]))
 assert.deepEqual(errors,[])
 console.log('PASS',key,'perfil, 22 sistemas, autorização, gravação simulada, processo sintético, edição, ordem, condutas, cópia, recarga, isolamento')
 }catch(e){await snap('failure');console.error(key,await p.evaluate(()=>[document.body.className,document.body.dataset.r3Phase,document.getElementById('ce41Panel')?.shadowRoot.getElementById('notice')?.textContent]));throw e}
 finally{await p.context().close()}
}
;(async()=>{
 const {server,port}=await h.serve()
 try{for(const engine of process.argv[2]?[process.argv[2]]:['chromium','webkit']){
 const b=await h[engine].launch({args:engine==='chromium'?['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']:[]})
 try{for(const width of process.argv[3]?[Number(process.argv[3])]:[1440,390])await test(b,port,engine,width)}
 finally{await b.close()}
 }}finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
