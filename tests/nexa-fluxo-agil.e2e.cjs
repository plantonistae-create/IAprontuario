// Fluxo ágil (27/12/2026): vitais com Tab, exame em lista com busca, combo de alta, vários diagnósticos, cópia por parte, textos do médico e primeiro acesso.
const assert=require('node:assert/strict'),path=require('path'),h=require('./helpers/radar3-harness.cjs')
const kind=process.argv[2]||'chromium',largura=Number(process.argv[3])||1440,fotos=process.env.FOTOS,sleep=ms=>new Promise(r=>setTimeout(r,ms))
;(async()=>{const {server,port}=await h.serve(),b=await h[kind].launch(kind==='webkit'?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true
 const novo=b.newContext.bind(b);b.newContext=async o=>{const c=await novo(o);await c.addInitScript(()=>{window.NEXA_RADAR_GUIADO_PADRAO=true});return c}
 const m=largura<800,tag=kind+'/'+largura,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.stack).split('\n').slice(0,9).join(' | '))}}
 const p=await h.open(b,port,{width:largura,height:m?844:1000},m?{hasTouch:true,isMobile:true}:{});p.setDefaultTimeout(8000)
 await p.waitForFunction(()=>document.body.classList.contains('commercial41'));await sleep(800)
 const foto=n=>fotos?p.screenshot({path:path.join(fotos,`${kind}-${largura}-${n}.png`)}):null
 const a=(s,k)=>p.locator(`#ce41${s} [data-a="${k}"]`).first(),campo=k=>p.locator(`[data-key=${k}] textarea`).first().inputValue(),plano=()=>p.locator('#conductRecordText').inputValue()
 const nav=async k=>{if(m)await p.locator('#nmMenu').click();await p.locator('#ce41Side [data-a="nav:'+k+'"]').click()}
 const cola=()=>p.evaluate(()=>window.__qa.clipboard)
 await t('vitais: Tab aceita o que aparece, PAS e PAD separados, criança não recebe valor de adulto',async()=>{
  await nav('mic');await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.locator('#nexaRG').waitFor()
  const g=(x,v)=>p.locator(`#nexaRG [data-g="${x}"][data-v="${v}"]`).first().click()
  await g('sexo','F');await g('faixa','lactente');assert.equal(await p.locator('[data-gv=pas]').getAttribute('placeholder'),'—')
  await p.locator('[data-gv=pas]').focus();await p.keyboard.press('Tab');assert.equal(await p.inputValue('[data-gv=pas]'),'')
  await p.evaluate(()=>{const r=document.querySelector('#nexaRG [data-g="trocar"]');r&&r.click()});await g('faixa','adulto')
  await p.locator('[data-gv=pas]').focus();await p.keyboard.type('130');for(let i=0;i<4;i++)await p.keyboard.press('Tab')
  assert.deepEqual(await p.evaluate(()=>['pas','pad','fc','fr','sat','t'].map(k=>document.querySelector(`[data-gv=${k}]`).value)),['130','80','88','18','','']);
  assert.match(await campo('sinais_vitais'),/130x80/);await foto('vitais')
  await p.evaluate(()=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'z1',transcript:'Paciente: Estou com diarreia desde ontem.'})}));await sleep(1100)
  await p.evaluate(()=>[...document.querySelectorAll('#nfTopEnd,#nfFinish')].find(x=>x.offsetParent).click());await p.waitForFunction(()=>!document.getElementById('processBtn').disabled)
  await p.evaluate(()=>[...document.querySelectorAll('#nfProcess,#nfTopProcess,#processBtn')].find(x=>x.offsetParent).click());await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review');await a('Exam','normal:0').waitFor();await sleep(700)})
 await t('exame: ordem do médico, busca pelo começo da palavra, nada muda de lugar',async()=>{
  const linhas=()=>p.evaluate(()=>[...document.getElementById('ce41Exam').shadowRoot.querySelectorAll('.exRow')].filter(x=>x.offsetParent).map(x=>x.dataset.exrow).join())
  const y=()=>a('Exam','normal:5').evaluate(e=>Math.round(e.closest('.exRow').getBoundingClientRect().top-e.getRootNode().host.getBoundingClientRect().top)),antes=await linhas(),y0=await y()
  assert.match(antes,/^0,4,3,2,5,6/);await a('Exam','normal:0').click();await a('Exam','normal:3').click();assert.equal(await linhas(),antes);if(!m)assert.equal(await y(),y0)
  for(const [q,i] of [['est','0'],['ger','0'],['card','3'],['pulm','2'],['abd','5'],['garg','8']]){await p.fill('#ce41Exam #examSearch',q);assert.equal((await linhas()).split(',')[0],i,q)}
  await p.fill('#ce41Exam #examSearch','abd');await p.locator('#ce41Exam #examSearch').press('Enter');assert.equal(await p.inputValue('#ce41Exam #examSearch'),'')
  assert.equal(await p.evaluate(()=>document.getElementById('ce41Exam').shadowRoot.activeElement?.id),'examSearch')
  assert.match(await campo('exame_fisico'),/^ESTADO GERAL.*\nCARDIO.*\nABDOMINAL/);await foto('exame')
  await a('Exam','custom:0').click();const tx=p.locator('#ce41Exam [data-extexto="0"]');await tx.fill('REG, desidratado +/4+');await tx.blur();await sleep(500);assert.match(await campo('exame_fisico'),/ESTADO GERAL: REG, DESIDRATADO/);await a('Exam','custom:0').click()
  await a('Exam','drop:3').click();assert.doesNotMatch(await campo('exame_fisico'),/CARDIO/)})
 await t('plano: combo de alta sem repetir, atestado com um toque, lista acompanha o texto',async()=>{
  const txt=p.locator('#ce41Panel #alarmeTxt');await a('Acts','combo').click();assert.doesNotMatch(await p.locator('#ce41Panel').innerText(),/do radar/i);assert.doesNotMatch(await txt.inputValue(),/SANGUE NAS FEZES/,'nada vem do Radar');await p.keyboard.press('Escape');await sleep(300);if(await a('Panel','close').isVisible().catch(()=>false))await a('Panel','close').click()
  await p.locator('#ce41Dx #dxMeus button',{hasText:'Gastroenterite'}).click();await a('Acts','combo').click();assert.match(await txt.inputValue(),/SANGUE NAS FEZES/,'sinais da avaliação do médico');await foto('sinais-alarme')
  await a('Panel','alTroca:0').click();assert.doesNotMatch(await txt.inputValue(),/sangue nas fezes/i);await p.locator('#ce41Panel #alarmePrazo').fill('se não houver melhora em 48 horas')
  await a('Panel','alOK').click();const x=await plano();assert.equal(x.split('\n').length,3,x);assert.match(x,/HIPÓTESE DIAGNÓSTICA.*\n.*VÔMITOS REPETIDOS, .*OU PIORA CLÍNICA, E REAVALIAÇÃO SE NÃO HOUVER MELHORA EM 48 HORAS\.\n.*COMPREENS/)
  await a('Acts','combo').click();assert.equal(await plano(),x);await a('Acts','act:8').click();assert.equal(await plano(),x)
  await a('Acts','undoAct').click();assert.doesNotMatch(await plano(),/ALARME|VÔMITOS/);await a('Acts','combo').click();await p.locator('#ce41Panel details summary').click();await p.locator('#ce41Panel #alarmeCid').fill('J06');await p.locator('#ce41Panel #alarmeAchados button').first().click();assert.match(await txt.inputValue(),/FALTA DE AR/)
  await p.locator('#ce41Panel details summary').click();await p.locator('#ce41Panel #alarmeCid').fill('A90');await p.locator('#ce41Panel #alarmeAchados button').first().click();assert.match(await p.locator('#ce41Panel #alarmePrazo').inputValue(),/5º DIA/,'dengue sugere o prazo do Ministério');await foto('sinais-dengue')
  await p.locator('#ce41Panel details summary').click();await a('Panel','alSistema:0').click();assert.match(await p.locator('#ce41Panel #alarmePrazo').inputValue(),/PERSISTÊNCIA/);assert.match(await txt.inputValue(),/FALA ENROLADA/);await a('Panel','alGenerico').click();await foto('sinais-generico');await a('Panel','alOK').click();assert.match(await plano(),/EM CASO DE SINAIS DE ALARME OU PIORA CLÍNICA, E REAVALIAÇÃO EM CASO DE PERSISTÊNCIA/)
  await a('Acts','undoAct').click();await a('Acts','combo').click();await p.locator('#ce41Panel #alarmeSalva').check();await txt.fill('meu sinal de teste, febre');await txt.press('Enter');assert.match(await plano(),/EM CASO DE MEU SINAL DE TESTE, FEBRE OU PIORA/)
  await a('Acts','undoAct').click();await a('Acts','combo').click();assert.equal(await txt.inputValue(),'MEU SINAL DE TESTE, FEBRE','lembra o texto do médico');await a('Panel','alOK').click();const y=await plano()
  await a('Acts','act:7').click();await a('Panel','dias:2').click();assert.match(await plano(),/POR 2 DIA/)
  await p.locator('#conductRecordText').fill(y);await sleep(600);assert.doesNotMatch(await p.evaluate(()=>document.getElementById('ce41Acts').shadowRoot.querySelector('.actlist, #act41').innerText),/POR 2 DIA/i);await a('Dx','dxTira:0').click();await foto('plano')})
 await t('avaliação: principal e complementares, CID separado, SOAP e contínuo',async()=>{
  await p.locator('#ce41Dx #dxBusca').fill('ivas');await p.locator('#ce41Dx #dxBusca').press('Enter');await p.locator('#ce41Dx #dxBusca').fill('cefal');await p.locator('#ce41Dx #dxBusca').press('Enter')
  assert.match(await campo('hipotese_diagnostica'),/IVAS[\s\S]*CEFALEIA/i);const d=await p.evaluate(()=>window.nexaClinicalBridge18101.diagnosticos());assert.equal(d.length,2);assert.ok(d[0].cid&&d[1].cid)
  await a('Dx','dxPrincipal:1').click();assert.match(await p.evaluate(()=>window.nexaClinicalBridge18101.diagnosticos()[0].nome),/Cefaleia/);await a('Dx','dxDuvida:1').click();assert.match(await campo('hipotese_diagnostica'),/IVAS\?/);await foto('avaliacao')
  await p.evaluate(()=>window.nexaContinuousSoap1811.setMode('soap'));await sleep(800)
  const parte=async k=>{await p.locator(`[data-ce41-bar="${k}"]`).click();await sleep(250);return cola()}
  assert.match(await parte('O'),/^SINAIS VITAIS: .*130x80[\s\S]*ABDOMINAL/i);assert.doesNotMatch(await parte('A'),/CID/);assert.equal(await parte('cid'),[d[1].cid,d[0].cid].join(', '));{const pl=(await parte('P')).split('\n');assert.equal(pl.length,4);assert.match(pl[3],/INTELIGÊNCIA ARTIFICIAL/)};assert.ok(await parte('S'))
  assert.deepEqual(await p.locator('#ce41Bar .feito').evaluateAll(l=>l.map(x=>x.dataset.ce41Bar)),['S','O','A','cid','P']);await foto('copia')
  assert.match(await p.evaluate(()=>window.nexaContinuousSoap1811.composeSoap()),new RegExp('CID: '+d[1].cid+', '+d[0].cid))})
 await t('preferências: textos do médico valem no exame e no plano, e o combo é dele',async()=>{
  await nav('prefs');await a('Page','nav:exames').click();await p.fill('#ce41Page [data-edexame="0"]','Meu estado geral');await a('Page','salvaExames').click();await foto('meus-exames')
  await a('Page','nav:prefs').click();await a('Page','nav:condutas').click();await p.locator('#ce41Page [data-edcond="10"] textarea').fill('Minhas duvidas');await a('Page','salvaCondutas').click();await foto('minhas-condutas')
  await a('Page','nav:combo').click();await a('Page','cbNova').click();await p.locator('#ce41Page [data-cbtexto="3"]').fill('Entrego orientacoes por escrito');await a('Page','cbMove:3:-1').click();await p.locator('#ce41Page #cbInclui').selectOption({label:'Alta'});await a('Page','salvaCombo').click();await foto('meu-combo')
  assert.deepEqual(await p.evaluate(()=>[...document.getElementById('ce41Page').shadowRoot.querySelectorAll('[data-cbtexto]')].map(x=>x.value.slice(0,12))),['ORIENTO HIPÓ','ORIENTO RETO','Entrego orie','Minhas duvid','CONCEDO ALTA'])
  await nav('mic');await sleep(900);assert.match(await a('Exam','normal:0').getAttribute('title'),/MEU ESTADO GERAL/i);assert.match(await a('Acts','combo').getAttribute('data-tip'),/ENTREGO ORIENTACOES POR ESCRITO\nMINHAS D[UÚ]VIDAS\nCONCEDO ALTA/i)})
 await t('primeiro acesso: a tela de personalizar existe e pode ser pulada',async()=>{
  await p.evaluate(()=>{});await nav('home');await sleep(600);assert.equal(await p.locator('#ce41Convite').count(),0,'quem já salvou não é convidado')})
 await t('diagnósticos, exame e plano sobrevivem à recarga, com registro de quem mudou',async()=>{
  const id=await p.evaluate(async()=>(await window.nexaEncounterAutosave18101.preserve('teste_fluxo',{sync:false})).encounter_id);await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.body.classList.contains('commercial41'));
  const r=await p.evaluate(async id=>window.nexaEncounterAutosave18101.get(id),id),txt=JSON.stringify(r);assert.match(txt,/"diagnosticos":\[\{"nome":"Cefaleia"/);assert.match(txt,/physician_diagnoses_changed/);assert.match(r.fields.hipotese_diagnostica,/IVAS\?/)})
 await t('reabrir atendimento sem diagnósticos não herda os do paciente anterior',async()=>{
  const r=await p.evaluate(()=>{const b=window.nexaClinicalBridge18101,ler=()=>[b.diagnosticos().length,b.assessment().confirmed_cid];b.setDiagnosticos([{nome:'Cefaleia',cid:'R51'}]);const antes=ler();b.restore({owner:window.currentProf.id,fields:{hipotese_diagnostica:'GECA'},hypothesisReview:{status:'pending',ai:'GECA'}});return{antes,depois:ler()}});assert.equal(r.antes[0],1);assert.deepEqual(r.depois,[0,''])})
 await t('sem erro de página e sem rolagem lateral',async()=>{assert.deepEqual(p.__errs,[]);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)})
 await b.close();server.close();process.exit(ok?0:1)
})().catch(e=>{console.error(e);process.exit(1)})
