/* Modo consulta (27/12/2026): o NEXA acompanha a conversa sem sugerir hipótese, conduta ou destino. Texto injetado: sem áudio real, sem chamada paga.
 * Uso: node tests/nexa-modo-consulta.e2e.cjs [chromium|webkit] [1440|390]; FOTOS=pasta guarda as telas. */
const assert=require('node:assert/strict'),path=require('path'),h=require('./helpers/radar3-harness.cjs')
const kind=process.argv[2]||'chromium',largura=Number(process.argv[3])||1440,fotos=process.env.FOTOS,sleep=ms=>new Promise(r=>setTimeout(r,ms));let uid=0
const SUGESTAO=/hip[oó]tese sugerida|considerar tamb[eé]m|pensar (?:tamb[eé]m )?em|conduta proposta|recomenda[cç][aã]o da ia|recomendado pela ia|assist[eê]ncia diagn[oó]stica|do radar:|usar o radar anterior|perguntar [àa] ia/i
;(async()=>{const {server,port}=await h.serve(),b=await h[kind].launch(kind==='webkit'?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true
 const novo=b.newContext.bind(b);b.newContext=async o=>{const c=await novo(o);await c.addInitScript(()=>{window.NEXA_MODO_CONSULTA=true;window.NEXA_RADAR_GUIADO_PADRAO=true});return c}
 const m=largura<800,tag=kind+'/'+largura,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.stack).split('\n').slice(0,8).join(' | '))}}
 const p=await h.open(b,port,{width:largura,height:m?844:1000},m?{hasTouch:true,isMobile:true}:{});p.setDefaultTimeout(8000)
 await p.waitForFunction(()=>document.body.classList.contains('commercial41'));await sleep(800)
 const foto=(n,s)=>fotos?(s?p.locator(s).first().screenshot({path:path.join(fotos,`${kind}-${largura}-${n}.png`)}):p.screenshot({path:path.join(fotos,`${kind}-${largura}-${n}.png`),fullPage:true})):null
 const a=(s,k)=>p.locator(`#ce41${s} [data-a="${k}"]`).first(),campo=k=>p.locator(`[data-key=${k}] textarea`).first().inputValue()
 const nav=async k=>{if(m)await p.locator('#nmMenu').click();await p.locator('#ce41Side [data-a="nav:'+k+'"]').click()}
 const say=async x=>{for(const l of x.split('\n'))await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'mc'+i,transcript:l})}),[l,++uid]);await sleep(1100)}
 // tudo o que o médico enxerga, inclusive dentro dos painéis isolados
 const visivel=()=>p.evaluate(()=>{const v=[];const anda=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)anda(e.shadowRoot);if(!e.children.length||[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())){if(e.checkVisibility?.({checkVisibilityCSS:true})&&!['SCRIPT','STYLE'].includes(e.tagName))v.push([...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join(' '))}}};anda(document.body);return v.join('\n')})
 const consulta=async()=>{await nav('mic');await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.locator('#nexaRG').waitFor();await sleep(400)}
 const encerra=async()=>{await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review',null,{timeout:30000});await a('Exam','normal:0').waitFor();await sleep(800)}
 await t('Radar acompanha: abre o roteiro da queixa, tira o respondido, soma a segunda queixa e mostra fonte',async()=>{
  await nav('mic');await foto('antes');await consulta();await p.locator('#nexaRG [data-g=sexo][data-v=F]').click();await p.locator('#nexaRG [data-g=faixa][data-v=adulto]').click();await p.locator('#nexaRG [data-g=gest][data-v=nao]').click()
  await say('Paciente: Estou com diarreia desde ontem.');assert.match(await p.innerText('#rgHip'),/Roteiro em foco[\s\S]*Diarreia/i);assert.doesNotMatch(await p.innerText('#rgHip'),/A09|GECA|gastroenter/i)
  const foco=()=>p.evaluate(()=>[...document.querySelectorAll('#rgFoco .g-card')].map(x=>x.dataset.q));assert.ok((await foco()).includes('sangue'))
  await say('Médico: Tem sangue, muco ou pus nas fezes? Paciente: Tem sim.\nMédico: Teve febre?\nPaciente: Tive febre de 38,5.');assert.ok(!(await foco()).includes('sangue'))
  await say('Paciente: E estou com dor de garganta.');assert.match(await p.innerText('#rgHip'),/Dor de garganta/)
  await p.locator('#rgRoteiro summary').click();assert.ok(await p.locator('#rgRoteiro li').count()>=10);assert.ok(await p.locator('#rgRoteiro a[href^=https]').count())
  for(const [k,v] of [['pas','190'],['pad','115'],['fc','130'],['sat','88'],['t','39']]){await p.fill(`[data-gv=${k}]`,v);await p.press(`[data-gv=${k}]`,'Shift+Tab')}
  const vit=await p.innerText('#rgVitais');assert.doesNotMatch(vit,/\balto|\bbaixo|lim[ií]trofe/i);assert.match(vit,/51 a 90/);assert.match(vit,/NEWS2/)
  const x=await visivel();assert.doesNotMatch(x,SUGESTAO);assert.doesNotMatch(x,/sepse|hipertensiva|antibi[oó]tico/i);await foto('radar')})
 await t('nenhuma chamada de IA que sugere sai do navegador',async()=>{
  const r=await p.evaluate(async()=>{const o=[];for(const f of ['clinical-assistant','clinical-plan','realtime-radar'])o.push((await fetch('https://x.supabase.co/functions/v1/'+f,{method:'POST'})).status);return o});assert.deepEqual(r,[403,403,403])
  assert.equal(await p.evaluate(()=>window.nexaRadar.state.remote?.status||'idle'),'idle')})
 await t('avaliação: vem o que o médico disse, com a frase ouvida; a hipótese da IA é descartada',async()=>{
  await say('Médico: Então, isso é uma gastroenterite.\nMédico: E acho que é uma amigdalite também.');await encerra()
  const v=await campo('hipotese_diagnostica');assert.match(v,/^GASTROENTERITE AGUDA\s+AMIGDALITE BACTERIANA\?$/);assert.doesNotMatch(v,/cefaleia/i)
  const d=await p.evaluate(()=>window.nexaClinicalBridge18101.diagnosticos());assert.deepEqual(d.map(x=>x.cid),['A09','J03.9'])
  assert.match(await p.locator('#ce41Dx .dxOuvi').first().innerText(),/isso é uma gastroenterite/);assert.ok(await p.locator('#ce41Dx #dxFontes a').count())
  assert.equal(await p.evaluate(()=>window.nexaClinicalBridge18101.assessment().ai),'');const s=await p.evaluate(()=>JSON.stringify(window.nexaClinicalBridge18101.meta()));assert.match(s,/spoken_assessment_recognized.*"confirmed":false/);assert.doesNotMatch(s,/isso é uma/i)
  const copia=()=>p.evaluate(()=>window.nexaContinuousSoap1811.composeContinuous());assert.match(await copia(),/\nCID:\nA09, J03\.9/);assert.doesNotMatch(await copia(),/CID CONFIRMADO/,'só ouvido não é confirmado')
  assert.equal(await campo('conduta'),'','plano começa vazio');assert.doesNotMatch(await visivel(),SUGESTAO);await foto('revisao')})
 await t('plano: frase de uso de IA entra na cópia e o combo usa a avaliação do médico, com fonte',async()=>{
  await a('Acts','combo').click();assert.match(await p.locator('#ce41Panel #alarmeFonte').innerText(),/Fonte|sem fonte/);await foto('alarme');await a('Panel','alOK').click()
  assert.match(await p.evaluate(()=>window.nexaContinuousSoap1811.composeContinuous()),/USO DE IA:\n.*intelig[eê]ncia artificial/i)
  await p.evaluate(()=>window.nexaContinuousSoap1811.setMode('soap'));await sleep(700);await p.locator('[data-ce41-bar=P]').click();await sleep(250);assert.match(await p.evaluate(()=>window.__qa.clipboard),/INTELIG[ÊE]NCIA ARTIFICIAL \(NEXA\)/)
  await foto('plano','#nexaFlowPlan')})
 await t('meus diagnósticos: lista do médico, igual em qualquer consulta',async()=>{
  await nav('prefs');await a('Page','nav:diagnosticos').click();await foto('meus-diagnosticos');await a('Page','mdTira:0').click();await p.fill('#ce41Page #mdBusca','dengue');await p.locator('#ce41Page #mdAchados button').first().click()
  const l=await p.evaluate(()=>[...document.getElementById('ce41Page').shadowRoot.querySelectorAll('.item b')].map(x=>x.textContent));assert.equal(l[0],'Gastroenterite aguda');assert.match(l.at(-1),/dengue/i)})
 const nova=async()=>{await p.evaluate(()=>{window.dispatchEvent(new CustomEvent('nexa:consultation-reset'));document.getElementById('resetBtn')?.click()});await sleep(1500)}
 await t('sem hipótese dita: só os sintomas da queixa; a hipótese escolhida entra no lugar deles',async()=>{
  await nova();await consulta();await say('Paciente: Estou com tosse, acho que é gripe.\nMédico: Será que é pneumonia?');await encerra()
  const v=await campo('hipotese_diagnostica');console.log('  sintomas:',JSON.stringify(v));assert.ok(v.trim(),'sintomas da queixa');assert.doesNotMatch(v,/gripe|gripal|pneumonia|ivas/i);assert.match(await p.locator('#ce41Dx .dxOuvi').innerText(),/Só os sintomas/);assert.match(await p.evaluate(()=>JSON.stringify(window.nexaClinicalBridge18101.meta())),/complaint_symptoms_prefilled/);assert.doesNotMatch(await p.evaluate(()=>window.nexaContinuousSoap1811.composeContinuous()+window.nexaContinuousSoap1811.composeA()),/CID|R51/,'CID de sintoma fica fora da cópia');const n=await p.locator('#ce41Dx #dxMeus button').allInnerTexts();assert.match(n.join(),/Gastroenterite aguda.*dengue/is);assert.doesNotMatch(n.join(),/IVAS/)
  await foto('avaliacao-sintomas','#nexaFlowAssessment');await p.locator('#ce41Dx #dxMeus button').first().click();assert.equal((await campo('hipotese_diagnostica')).trim(),'GASTROENTERITE AGUDA');assert.match(await p.evaluate(()=>window.nexaContinuousSoap1811.composeContinuous()),/CID CONFIRMADO:\nA09/)})
 await t('paciente não autoriza: consulta digitada, sem gravação e sem IA',async()=>{
  await nova();if(await p.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult'))await nav('mic');const n=await p.evaluate(()=>(window.__qa.processCalls||[]).length)
  await p.locator('#ce41SemIA').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review');await a('Exam','normal:0').waitFor();await a('Exam','normal:0').click();await sleep(500)
  assert.match(await campo('exame_fisico'),/ESTADO GERAL/);assert.equal(await p.evaluate(()=>(window.__qa.processCalls||[]).length),n);assert.equal(await p.evaluate(()=>window.nexaRadarTransport.recording()),false)
  // recusa trava de verdade: nem marcando o consentimento de novo a gravação abre nesta consulta
  assert.deepEqual(await p.evaluate(()=>['consent','recBtn','processBtn'].map(i=>i==='consent'?document.getElementById(i).checked:document.getElementById(i).disabled)),[false,true,true])
  await p.evaluate(()=>{const c=document.getElementById('consent');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('recBtn').click()});await sleep(900);assert.equal(await p.evaluate(()=>window.nexaRadarTransport.recording()),false);assert.equal(await p.evaluate(()=>window.lastProcessedMeta.sem_ia),true)
  assert.match(await p.evaluate(()=>window.nexaContinuousSoap1811.composeSoap()),/sem uso de intelig[eê]ncia artificial/i);await foto('sem-ia')})
 await t('calculadora abre nos escores, sem dose e sem pergunta à IA',async()=>{
  await nav('library');await a('Page','tool:calc').click();await p.locator('#calcPane').waitFor();for(const s of ['#pedsPane','#chatPane','#clinicalModal .tab[data-pane=pedsPane]','#clinicalModal .tab[data-pane=chatPane]'])assert.equal(await p.locator(s).isVisible(),false,s)
  assert.equal(await p.locator('#ce41Page [data-a="tool:radio"],#ce41Page [data-a="tool:ecg"]').count(),0);await foto('calculadora');await p.keyboard.press('Escape');await sleep(300)})
 await t('sem rolagem lateral e sem erro de JavaScript',async()=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);assert.deepEqual(p.__errs,[])})
 await b.close();server.close();process.exit(ok?0:1)})().catch(e=>{console.error(e);process.exit(1)})
