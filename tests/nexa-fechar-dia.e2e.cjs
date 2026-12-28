// E2E com o aplicativo e as respostas sintéticas do harness. Sem serviço externo.
// Uso: node tests/nexa-fechar-dia.e2e.cjs [1440|390]
const assert=require('node:assert/strict'),h=require('./helpers/radar3-harness.cjs')
const {novoAtendimento}=require('./helpers/start-visit.cjs')
const width=Number(process.argv[2])||1440,mobile=width<700
;(async()=>{
 const {server,port}=await h.serve(),browser=await h.chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 try{
  const p=await h.open(browser,port,{width,height:mobile?844:975},mobile?{isMobile:true,hasTouch:true}:{})
  const ready=()=>p.waitForFunction(()=>document.body.classList.contains('commercial41')&&window.nexaFecharDia)
  const nav=async k=>{if(mobile)await p.locator('#nmMenu').click();await p.locator(`#ce41Side [data-a="nav:${k}"]`).click()}
  const modal=p.locator('#ce41Panel #dialog'),summary=modal.locator('#resumoDia'),lesson=modal.locator('#licaoDia'),copy=modal.locator('[data-a="copiarDia"]')
  const openDay=async()=>{await nav('prefs');await p.locator('#ce41Page [data-a="fecharDia"]').click();await p.waitForFunction(()=>!document.getElementById('ce41Panel').shadowRoot.querySelector('[data-a="copiarDia"]').disabled)}
  const closeDay=()=>modal.locator('[data-a="close"]').click()
  const field=k=>p.locator(k==='conduta'?'#conductRecordText':`[data-key="${k}"] textarea`).first()
  const edit=async(k,value)=>{await field(k).fill(value);await field(k).press('Tab')}
  const generate=async()=>{
   await novoAtendimento(p);await p.locator('#consent').check();await p.locator('#recBtn').click()
   await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.waitForTimeout(1200)
   await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review')
   await p.waitForFunction(()=>window.lastProcessedMeta?.originalNexaFields&&document.querySelector('[data-key=medicacoes] textarea').value)
  }
  await ready();await openDay();assert.match(await summary.innerText(),/0 atendimentos hoje/);assert.match(await summary.innerText(),/Nenhum campo precisou/);await closeDay()
  await nav('mic');await generate()
  const allergies=await field('alergias').inputValue();await edit('alergias',` ${allergies.toLowerCase().replace(/\./g,'!')} `)
  await edit('medicacoes','REVISÃO SINTÉTICA A');await edit('medicacoes','REVISÃO SINTÉTICA B');await edit('hda','REVISÃO SINTÉTICA HDA')
  await edit('exame_fisico','EXAME SINTÉTICO');await edit('conduta','PLANO SINTÉTICO')
  await openDay();assert.match(await summary.innerText(),/1 atendimento hoje/);assert.match(await summary.innerText(),/Medicações: 1 vez/);assert.match(await summary.innerText(),/HDA: 1 vez/);assert.doesNotMatch(await summary.innerText(),/Exame:|Plano:|Alergias:/)
  const before=await p.evaluate(()=>window.collect());await lesson.fill('Lição sintética sobre a revisão.');await copy.click()
  assert.equal(await p.evaluate(()=>window.__qa.clipboard),'Fechei o dia. O NEXA errou em: Lição sintética sobre a revisão. Mais corrigidos: HDA 1, Medicações 1.')
  assert.deepEqual(await p.evaluate(()=>window.collect()),before)
  await openDay();assert.equal(await lesson.inputValue(),'');await closeDay()
  await nav('mic');await p.locator('[data-ce41-bar="conclude"]').click();await p.waitForFunction(()=>document.body.classList.contains('doctor-home-open'))
  await generate();await edit('medicacoes','REVISÃO SINTÉTICA C')
  await openDay();assert.match(await summary.innerText(),/2 atendimentos hoje/);assert.deepEqual(await summary.locator('li').allInnerTexts(),['Medicações: 2 vezes','HDA: 1 vez']);await lesson.fill('Não salvar esta frase');await closeDay()
  await p.reload({waitUntil:'domcontentloaded'});await ready();await openDay();assert.match(await summary.innerText(),/2 atendimentos hoje/);assert.equal(await lesson.inputValue(),'');await closeDay()
  await p.evaluate(()=>window.__qa.switchUser('bbbbbbbb-0000-4000-8000-0000000000b2'))
  await p.waitForFunction(()=>window.currentProf?.id?.startsWith('bbbb')&&document.body.classList.contains('commercial41'))
  await openDay();assert.match(await summary.innerText(),/0 atendimentos hoje/);assert.match(await summary.innerText(),/Nenhum campo precisou/);await copy.click()
  assert.equal(await p.evaluate(()=>window.__qa.clipboard),'Fechei o dia. Nenhum campo precisou de correção.');assert.deepEqual(p.__errs,[])
  console.log('PASS Fechar o dia: contagem, revisão, cópia, recarga e isolamento de conta')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
