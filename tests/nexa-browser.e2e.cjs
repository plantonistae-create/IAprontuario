const {chromium}=require('playwright');const fs=require('fs');const http=require('http');const path=require('path');const assert=require('node:assert/strict');
const watchdog=setTimeout(()=>{console.error('Browser regression exceeded 180 seconds');process.exit(1);},180000);watchdog.unref();
const root=path.resolve(__dirname,'..');
const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
(async()=>{
 const server=http.createServer((req,res)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+'/')){res.writeHead(403).end();return;}try{let content=fs.readFileSync(full);if(file==='/index.html')content=content.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(content)}catch{res.writeHead(404).end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser,activePage;try{
 browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  const page=await browser.newPage({viewport,permissions:['microphone']});page.setDefaultTimeout(15000);activePage=page;console.log('Opening browser regression',viewport.width);const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser runtime:',e.stack||e.message);});
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.nexaRadar&&window.nexaDestinationFlow18915&&window.currentProf?.clinical_access&&document.getElementById('nfStart'));
  await page.waitForFunction(()=>{
    const radar=document.querySelector('.nexa-stage-view[data-stage="radar"]');
    return (!document.body.classList.contains('doctor-home-open')&&!!(radar?.classList.contains('active')&&!radar.hidden))||
      (document.body.classList.contains('doctor-home-open')&&!!document.getElementById('nexaNewCaseBtn'));
  });
  const radarAlreadyActive=await page.evaluate(()=>{
    const radar=document.querySelector('.nexa-stage-view[data-stage="radar"]');
    return !document.body.classList.contains('doctor-home-open')&&!!(radar?.classList.contains('active')&&!radar.hidden);
  });
  if(!radarAlreadyActive){
    await page.locator('#nexaNewCaseBtn').evaluate(el=>el.click());
  }
  await page.waitForFunction(()=>document.querySelector('.nexa-stage-view[data-stage="radar"]')?.classList.contains('active')&&!document.querySelector('.nexa-stage-view[data-stage="radar"]')?.hidden);
  await page.waitForFunction(()=>!!window.nexaEncounterAutosave18101?.currentEncounterId?.());
  await page.waitForFunction(()=>!!document.getElementById('nexaUnifiedFlow')&&!!document.getElementById('identifySpeakersLegacy')?.closest('.nexa-flow-process-row'));
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');
  // In PS / updated Radar layouts the old checkbox may be removed from the
  // DOM. The actual recording toolbar is the clinician's visible control.
  const speakerToolbar=page.locator('#identifySpeakersLegacy');
  assert.equal(await page.locator('#nfRecActions #nfProcess').count(),1);
  assert.equal(await speakerToolbar.count(),1,'Recording toolbar must expose the speaker option');
  assert.equal(await speakerToolbar.isVisible(),true,'Speaker choice must be visible next to transcription');
  assert.equal(await speakerToolbar.evaluate(el=>el.closest('.nexa-flow-process-row')?.contains(document.getElementById('processBtn'))),true,'Speaker opt-in must accompany the real transcription action');
  assert.equal(await speakerToolbar.isChecked(),false,'Detailed identification must start OFF');
  await speakerToolbar.check();
  assert.equal(await speakerToolbar.isChecked(),true);
  for(const id of ['identifySpeakers','identifySpeakersToolbar']){
    const option=page.locator('#'+id);
    if(await option.count())assert.equal(await option.isChecked(),true,'Checkbox '+id+' must stay synchronized');
  }
  await speakerToolbar.uncheck();
  assert.equal(await speakerToolbar.isChecked(),false);
  for(const id of ['identifySpeakers','identifySpeakersToolbar']){
    const option=page.locator('#'+id);
    if(await option.count())assert.equal(await option.isChecked(),false);
  }
  // An additional Resumo-stage control, if mounted, shares the same choice.
  const legacyOption=page.locator('#identifySpeakersLegacy');
  if(await legacyOption.count()){
    await page.evaluate(()=>window.nexaNavigateClinicalStage18131('summary'));
    await page.waitForFunction(()=>document.body.dataset.nexaStage==='summary');
    if(await legacyOption.isVisible()){
      await legacyOption.check();
      assert.equal(await speakerToolbar.isChecked(),true);
    }
    await page.evaluate(()=>window.nexaNavigateClinicalStage18131('radar'));
    await page.waitForFunction(()=>document.body.dataset.nexaStage==='radar');
    await speakerToolbar.uncheck();
  }
  const encounterId=await page.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
  assert.match(encounterId,/^[0-9a-f-]{36}$/i,'New encounter receives a persistent UUID');
  assert.equal(await page.evaluate(()=>document.body.classList.contains('doctor-home-open')),false,'New encounter must leave home and reveal Radar');
  // Commercial 4.1: navegação pelo menu aprovado (no celular, aberto pelo botão de menu).
  const navTo=async k=>{if(viewport.width<=820)await page.locator('#nmMenu').click();await page.locator('#ce41Side [data-a="nav:'+k+'"]').click()};
  await navTo('history');
  await page.waitForFunction(()=>document.body.dataset.nexaStage==='history'&&document.querySelector('.nexa-stage-view[data-stage="history"]')?.classList.contains('active'));
  await page.waitForFunction(()=>document.getElementById('nexa197History')&&document.getElementById('n197Status'));
  assert.equal(await page.locator('.nexa-stage-view[data-stage="history"]').isVisible(),true,'History must open its native clinical stage');
  assert.equal(await page.evaluate(()=>document.body.classList.contains('nexa-workspace-only')),false,'Native History must not depend on the legacy summary workspace');
  await navTo('mic');
  await page.waitForFunction(()=>document.querySelector('.nexa-stage-view[data-stage="radar"]')?.classList.contains('active')&&!document.querySelector('.nexa-stage-view[data-stage="radar"]')?.hidden);
  assert.equal(await page.evaluate(()=>document.body.classList.contains('nexa-workspace-only')),false,'Returning to a clinical stage must leave history-only mode');
  console.log('New encounter and history navigation checked',viewport.width);
  // Drive the real fields and the rendered Radar; external services alone are synthetic.
  await page.locator('.field[data-key="hda"] textarea').evaluate(el=>{el.value='Dor torácica, nega dispneia, síncope e sudorese.';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForFunction(()=>window.radarState?.facts?.dyspnea?.state==='known_absent');
  await page.waitForTimeout(450);
  const localEncounter=await page.evaluate(id=>window.nexaEncounterAutosave18101.get(id),encounterId);
  assert.equal(localEncounter.encounter_id,encounterId,'Autosave keeps the same encounter identity');
  assert.match(localEncounter.fields.hda,/Dor torácica/);
  assert.equal(await page.evaluate(async id=>{const rows=await window.nexaEncounterAutosave18101.all();return rows.filter(x=>x.encounter_id===id).length},encounterId),1,'Autosave must keep one local record per encounter_id');
  await page.waitForFunction(()=>{try{const p=JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')||'{}');return !!p.encounter_id&&!('fields' in p)}catch{return false}});
  const pointerBeforeReload=await page.evaluate(()=>JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')));
  assert.equal(pointerBeforeReload.encounter_id,encounterId);
  assert.equal('fields' in pointerBeforeReload,false,'New autosave must not keep the clinical record in localStorage');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.nexaEncounterAutosave18101&&window.currentProf?.clinical_access&&document.getElementById('nexaRestoreBanner')&&!document.getElementById('nexaRestoreBanner').hidden);
  await page.locator('#nexaRestoreSessionBtn').click();
  await page.waitForFunction(id=>window.nexaEncounterAutosave18101.currentEncounterId()===id&&/Dor torácica/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''),encounterId);
  assert.equal(await page.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId()),encounterId,'Reload must restore the same encounter_id');
  console.log('IndexedDB encounter reload recovery checked',viewport.width);
  assert.equal(await page.locator('[data-item="dyspnea"]').count(),0);
  assert.equal(await page.locator('[data-item="syncope"]').count(),0);
  await page.locator('.field[data-key="hda"] textarea').evaluate(el=>{el.value='Dor no tornozelo esquerdo há dois dias.';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForFunction(()=>window.radarState?.items?.some(i=>i.id==='trauma'));
  console.log('Fields and local Radar initialized',viewport.width);
  // Navigation is through production controls, not a mocked view. Radar 3.3 shows its cards only while recording (the retained Radar 2 markup is hidden and is never clicked);
  // before recording the same consultive engine call that the visible Radar 3 buttons make (nexaRadar.respond) is exercised directly. UI buttons are covered in nexa-s103-visual.e2e.cjs.
  await page.evaluate(()=>document.querySelector('.nexa-session-tab[data-stage="radar"]')?.click());
  const noteFields=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.field[data-key] textarea')].map(e=>[e.closest('.field').dataset.key,e.value])));
  const before=await noteFields();
  const answer=async(id,value)=>{await page.waitForFunction(id=>window.radarState?.items?.some(x=>x.id===id),id);return page.evaluate(([id,v])=>window.nexaRadar.respond(id,v,'answer'),[id,value]);};
  assert.notEqual(await answer('trauma','Sim, queda da própria altura ontem.'),false);
  await page.waitForFunction(()=>!window.radarState.items.some(i=>i.id==='trauma'));
  const led=await page.evaluate(()=>window.nexaRadar.snapshot().ledger.trauma);
  assert.equal(led.action,'answer');assert.equal(led.origin,'physician_manual');assert.equal(led.validated_by_physician,true);assert.match(led.documented,/Sim/);
  assert.deepEqual(await noteFields(),before,'Radar answers never write into the clinical note');
  // Consultive contract: the answer no longer enters the note, so it cannot derive new questions from note text (legacy Radar 2 did).
  assert.notEqual(await answer('neurovascular','Não'),false);
  assert.equal(await page.evaluate(()=>window.nexaRadar.snapshot().ledger.neurovascular?.action),'answer');
  assert.deepEqual(await noteFields(),before,'neurovascular answer stays in the ledger');
  await page.evaluate(()=>window.nexaDestinationFlow18915.setPhysicianFinal('internacao'));
  // Cancelling reset preserves both the clinical record and destination.
  page.once('dialog',d=>d.dismiss());await page.locator('#resetBtn').evaluate(el=>el.click());
  assert.match(await page.locator('.field[data-key="hda"] textarea').inputValue(),/tornozelo esquerdo/);
  assert.equal(await page.evaluate(()=>window.nexaDestinationFlow18915.state.final),'internacao');
  const resetApprovals=[];
  const acceptResetDialog=d=>{resetApprovals.push(d.message());void d.accept()};
  page.on('dialog',acceptResetDialog);
  await page.locator('#resetBtn').evaluate(el=>el.click());
  await page.waitForFunction(()=>['comorbidities','allergies','medicines'].every(id=>window.radarState.items.some(i=>i.concept===id))&&window.radarState.items.length===3);
  page.off('dialog',acceptResetDialog);
  assert.ok(resetApprovals.length>=1,'clinical reset requires consent');
  if(resetApprovals.length>1)assert.match(resetApprovals[1],/servidor ainda NÃO confirmou|CONFLITO entre versões/i);
  for(const key of ['hda','exame_fisico','sinais_vitais','hipotese_diagnostica','conduta'])for(const el of await page.locator(`.field[data-key="${key}"] textarea`).all())assert.equal(await el.inputValue(),'');
  assert.equal(await page.evaluate(()=>window.nexaDestinationFlow18915.state.final),'');
  assert.deepEqual(await page.evaluate(()=>window.nexaRadar.snapshot().ledger),{});

  console.log('Manual responses and encounter reset checked',viewport.width);
  // Real browser + real MediaRecorder with Chromium's synthetic audio device. ASR/AI/auth services are test doubles.
  assert.equal(await page.locator('#nfRadarTabs [role="tab"]').count(),2);
  assert.equal(await page.evaluate(()=>window.__qa.requests.some(r=>r.url.includes('realtime-call'))),false);
  await page.locator('#nfStart').click();assert.equal(await page.evaluate(()=>window.__qa.channels.length),0,'No capture/session before consent');
  await page.locator('#consent').check();await page.locator('#nfStart').click();
  await page.waitForFunction(()=>window.__qa.channels.length===1&&window.nexaRadar.state.transcriptStatus==='live');
  await page.evaluate(()=>window.__qa.speak('1','Cefaleia desde hoje. Médico: Teve febre?'));
  await page.waitForFunction(()=>window.radarState.items.some(i=>i.concept==='fever'&&i.status==='asked'));
  await page.evaluate(()=>window.__qa.speak('2','Paciente: Não.'));
  await page.waitForFunction(()=>window.radarState.facts.fever.state==='known_absent');
  assert.equal(await page.locator('.field[data-key="hda"] textarea').inputValue(),'','Live Radar must not write transcript or questions into the record');
  await page.locator('#nfTopPause:visible,#nfPause:visible').first().click();assert.equal(await page.evaluate(()=>window.__qa.track.enabled),false);assert.equal(await page.evaluate(()=>window.nexaRadar.state.transcriptStatus),'paused');
  await page.locator('#nfTopPause:visible,#nfPause:visible').first().click();assert.equal(await page.evaluate(()=>window.__qa.track.enabled),true);
  await page.evaluate(()=>window.__qa.speak('3','A dor começou de repente.'));
  await page.waitForFunction(()=>window.radarState.alerts.some(a=>a.concept==='sudden'));
  const total=await page.evaluate(()=>window.radarState.clarified.length);
  await page.evaluate(()=>window.__qa.speak('3','A dor começou de repente.'));
  assert.equal(await page.evaluate(()=>window.radarState.clarified.length),total);
  await page.evaluate(()=>window.__qa.speak('3b','Paciente de 40 anos. Lúcido. PA 80/50. Médico: Teve rigidez de nuca? Paciente: Não entendi.'));
  await page.waitForFunction(()=>window.radarState.alerts.some(a=>a.concept==='bp')&&window.radarState.confirm.some(i=>i.concept==='meningism'));
  assert.equal(await page.evaluate(()=>window.radarState.facts.consciousness.state),'known_absent');
  await page.evaluate(()=>window.__qa.speak('3c','Corrigindo, PA 120/80.'));
  await page.waitForFunction(()=>!window.radarState.alerts.some(a=>a.concept==='bp'));
  // Radar 3.3 layout: the workspace is visible, never wider than the viewport, and the page has no horizontal overflow.
  const widths=await page.evaluate(()=>{const r=document.getElementById('nexaR3').getBoundingClientRect();return{radar:r.width,left:r.left,right:r.right,vw:innerWidth,overflowX:document.documentElement.scrollWidth-innerWidth}});
  console.log('Radar/recorder sizing',JSON.stringify(widths));
  assert.ok(widths.radar>200&&widths.left>=-1&&widths.right<=widths.vw+1,'Radar 3 fits the viewport');
  assert.ok(widths.overflowX<=1,'no horizontal overflow');
  fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
  await page.locator('#nexaAuditOutboxToast').waitFor({state:'hidden'});
  await page.locator('#nexaR3').screenshot({path:path.join(root,`test-results/radar-questions-${viewport.width}.png`)});
  // Alerts are shown inline in Radar 3 (no tab): sudden onset awaits medical review; "Avaliar agora" focuses the related question.
  await page.locator('#r3Alerts .r3-alert').first().waitFor({state:'visible'});
  assert.match(await page.locator('#r3Alerts').innerText(),/de repente|Aguardando revisão médica/i);
  await page.locator('#nexaR3').screenshot({path:path.join(root,`test-results/radar-risks-${viewport.width}.png`)});
  const evalBtn=page.locator('#r3Alerts [data-r3="evaluate"]').first();
  if(await evalBtn.count()){const related=await evalBtn.getAttribute('data-q');await evalBtn.click();await page.locator(`#r3Focus [data-r3item="${related}"]`).waitFor({state:'visible'});}
  assert.equal(await page.locator('#r3Alerts .r3-alert').first().isVisible(),true,'Findings remain visible while questions are answered');
  await page.setViewportSize(viewport);
  await page.evaluate(()=>{window.__qa.failRadar=true;});await page.evaluate(()=>window.nexaRadar.analyzeRemote());
  assert.equal(await page.evaluate(()=>window.nexaRadar.state.remote?.status||'idle'),'idle','modo consulta: nenhuma análise da IA sobre a conversa');assert.equal(await page.evaluate(()=>window.__qa.track.readyState),'live');
  await page.evaluate(()=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.failed',item_id:'failed-audio'})}));
  await page.evaluate(()=>window.__qa.speak('4','Nega trauma recente.'));
  assert.equal(await page.evaluate(()=>window.nexaRadar.state.transcriptStatus),'stale','A later utterance cannot hide a lost audio segment');
  assert.equal(await page.evaluate(()=>window.__qa.track.readyState),'live');
  console.log('Recording and Radar views checked',viewport.width);
  await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();await page.waitForFunction(()=>!document.getElementById('processBtn').disabled);
  await page.locator('#processBtn').click();await page.waitForFunction(()=>/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea').value));
  assert.equal(await page.locator('.field[data-key="hipotese_diagnostica"] textarea').inputValue(),'CEFALEIA','modo consulta: só o sintoma da queixa; a hipótese da IA ("a esclarecer") não entra');
  assert.doesNotMatch(await page.locator('.field[data-key="hda"] textarea').inputValue(),/teve febre\?/i);
  // Summary, reviewed hypothesis, plan generation and all copy contracts stay in the existing flow.
  const copied=async(id)=>{await page.locator('#'+id).evaluate(el=>el.click());return page.evaluate(()=>window.__qa.clipboard);};
  assert.match(await copied('copyFieldHdaBtn'),/cefaleia/i);
  assert.match(await copied('copyHdaBtn'),/ALERGIAS/i);
  await page.evaluate(()=>document.querySelector('.nexa-session-tab[data-stage="hypothesis"]')?.click());
  // Motor de plano por IA (código legado): fora da tela e barrado no modo consulta; aqui só se confere que continua íntegro.
  await page.locator('.field[data-key="hipotese_diagnostica"] textarea').fill('cefaleia');await page.evaluate(()=>{window.NEXA_MODO_CONSULTA=false});
  await page.locator('#confirmHypothesisBtn').evaluate(el=>el.click());
  await page.waitForFunction(()=>!document.getElementById('generateBothPlanBtn').disabled);
  await page.evaluate(()=>document.querySelector('.nexa-session-tab[data-stage="plan"]')?.click());
  await page.locator('#generateBothPlanBtn').evaluate(el=>el.click());
  await page.waitForFunction(()=>document.getElementById('suggestedExams').value.includes('Exame de teste')&&document.getElementById('rxOptions').textContent.includes('Medicamento QA'));
  assert.match(await copied('copySuggestedExamsBtn'),/Exame de teste/);
  await page.locator('#selectSuggestedRxBtn').evaluate(el=>el.click());
  assert.match(await copied('copyPrescriptionBtn'),/MEDICAMENTO QA/);
  assert.match(await copied('copyPrescriptionGuidanceBtn'),/Orientação de teste/);
  await page.evaluate(()=>{window.NEXA_MODO_CONSULTA=true});
  // Published Protocol Library uses the same prescription composer and records the exact version used.
  await page.locator('#searchProtocolRxBtn').evaluate(el=>el.click());
  await page.waitForFunction(()=>document.getElementById('nexaProtocolLibrary18101')?.classList.contains('open')&&/Condição QA/.test(document.getElementById('nplList')?.textContent||''));
  await page.locator('#nplSearch').fill('J45');
  await page.waitForFunction(()=>/J45/.test(document.getElementById('nplList')?.textContent||''));
  assert.match(await page.locator('#nplList').innerText(),/J45/);
  await page.locator('#nplSearch').fill('Condição QA');
  await page.waitForFunction(()=>/Condição QA/.test(document.getElementById('nplList')?.textContent||''));
  await page.locator('[data-npl-id="11111111-1111-4111-8111-111111111111"]').click();
  assert.match(await page.locator('#nplDetail').innerText(),/Versão 3/);
  await page.locator('#nplUse').click();
  await page.waitForFunction(()=>/ITEM QA/.test(document.getElementById('rxOptions')?.textContent||'')&&/ITEM QA/.test(document.getElementById('suggestedPrescription')?.value||''));
  const protocolUsage=await page.evaluate(()=>window.__NEXA_PROTOCOL_USAGE__);
  assert.equal(protocolUsage.length,1);
  assert.equal(protocolUsage[0].protocol_id,'11111111-1111-4111-8111-111111111111');
  assert.equal(protocolUsage[0].protocol_version_id,'22222222-2222-4222-8222-222222222222');
  await page.waitForTimeout(450);
  const protocolEncounter=await page.evaluate(async()=>{const id=window.nexaEncounterAutosave18101.currentEncounterId();return window.nexaEncounterAutosave18101.get(id)});
  assert.equal(protocolEncounter.protocol_usage[0].protocol_version_id,'22222222-2222-4222-8222-222222222222');
  assert.match(await copied('copyPrescriptionBtn'),/ITEM QA/);
  console.log('Published protocol search and prescription integration checked',viewport.width);
  // The nested template editor is not the patient's clinical conduct field.
  await page.locator('#conductContentInput').evaluate(el=>{el.value='RASCUNHO DE MODELO NÃO INCORPORADO';});
  await page.locator('#conductRecordText').evaluate(el=>{el.value='Conduta revisada do caso sintético.';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await copied('copyConductBtn'),'CONDUTA REVISADA DO CASO SINTÉTICO.'); // 4.1.1: CAIXA ALTA is the default documentation case
  // Physical exam is physician-entered (Radar 3.3 never writes it): fill it so that all nine sections are exercised in the final copy.
  await page.locator('.field[data-key="exame_fisico"] textarea').evaluate(el=>{el.value='Exame físico sintético: sensibilidade e motricidade preservadas.';el.dispatchEvent(new Event('input',{bubbles:true}));});
  const note=await copied('copyBtn');assert.match(note,/CONDUTAS:[\s\S]*CONDUTA REVISADA/);assert.doesNotMatch(note,/RASCUNHO DE MODELO/);
  for(const section of ['QUEIXA PRINCIPAL','HISTÓRIA DA DOENÇA ATUAL','ALERGIAS','COMORBIDADES','MEDICAÇÕES','HMP — HISTÓRIA MÓRBIDA PREGRESSA','EXAME FÍSICO','HIPÓTESE DIAGNÓSTICA','CONDUTAS'])assert.ok(note.includes(section),section);
  console.log('Summary, hypothesis, plan and copies checked',viewport.width);
  // Reopening a saved consultation during recording must also stop the primary recorder.
  await page.evaluate(()=>{document.querySelector('.nexa-session-tab[data-stage="radar"]')?.click();window.nexaRadarAutoReview1812?.setPhase('consult','history-reopen-regression');});
  // Radar 3.3 hides "start" after a finished consultation: a new recording begins from a fresh encounter (production reset control), with consent given again.
  if(!await page.locator('#nfStart').isVisible()){const ack=d=>{void d.accept()};page.on('dialog',ack);await page.locator('#resetBtn').evaluate(el=>el.click());await page.waitForFunction(()=>window.nexaRadar.state.transcriptStatus!=='stopped');page.off('dialog',ack);await page.evaluate(()=>{document.querySelector('.nexa-session-tab[data-stage="radar"]')?.click();window.nexaRadarAutoReview1812?.setPhase('consult','history-reopen-regression');});}
  if(!await page.locator('#consent').isChecked())await page.locator('#consent').check();
  await page.locator('#nfStart').click();
  await page.waitForFunction(()=>window.__qa.channels.length===2);
  await page.evaluate(()=>{window.__qa.previousTrack=window.__qa.track;window.fill({hda:'Disúria há dois dias.'});});
  await page.waitForFunction(()=>window.__qa.previousTrack.readyState==='ended'&&document.getElementById('processBtn').disabled);
  assert.equal(await page.locator('#consent').isChecked(),false);
  await page.evaluate(()=>window.__qa.speak('late-history','Cefaleia súbita com síncope.',1));
  assert.match(await page.locator('.field[data-key="hda"] textarea').inputValue(),/disúria/i);
  assert.equal(await page.evaluate(()=>window.radarState.facts.headache.state),'not_asked');
  assert.deepEqual(await page.evaluate(()=>window.nexaRadar.snapshot().ledger),{});

  // Auditor mode uses real UI contracts with a synthetic, deidentified queue.
  await page.evaluate(async()=>{
    window.__qa.capabilities={access_status:'active',clinical_access:true,is_admin:true,is_reviewer:true,display_name:'Auditor QA'};
    await window.nexaAuditFunctionalGuard18916.refreshCapabilities();
    window.nexaOpenProfessionalAuditExact();
  });
  await page.waitForFunction(()=>document.getElementById('nexaAuditExact')?.classList.contains('open')&&/Painel de Auditoria/.test(document.getElementById('axContent')?.textContent||''));
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#axContent .ax-kpi')].find(x=>/Pendentes/.test(x.textContent))?.querySelector('strong')?.textContent),'3');
  await page.evaluate(()=>document.querySelector('#nexaAuditExact [data-ax-view="queue"]')?.click());
  await page.waitForFunction(()=>document.querySelector('#axContent h1')?.textContent==='Fila de casos');
  await page.locator('#axSearch').fill('J45');
  await page.waitForFunction(()=>/CASO QA A/.test(document.getElementById('axContent')?.textContent||''));
  assert.doesNotMatch(await page.locator('#axContent').innerText(),/CASO QA B/);
  await page.locator('#axSearch').fill('');
  await page.waitForFunction(()=>/CASO QA B/.test(document.getElementById('axContent')?.textContent||''));

  await page.evaluate(()=>document.querySelector('[data-ax-open="33333333-3333-4333-8333-333333333331"]')?.click());
  await page.waitForFunction(()=>document.getElementById('axReview')?.classList.contains('open'));
  await page.evaluate(()=>document.querySelector('#axReview [data-ax-tab="comparacao"]')?.click());
  await page.waitForFunction(()=>/ORIGINAL QA A/.test(document.getElementById('axRBody')?.textContent||'')&&/FINAL QA A/.test(document.getElementById('axRBody')?.textContent||''));
  await page.evaluate(()=>document.querySelector('#axReview [data-ax-tab="radar"]')?.click());
  await page.waitForFunction(()=>/Hipotensão/.test(document.getElementById('axRBody')?.textContent||'')&&/known_present/.test(document.getElementById('axRBody')?.textContent||''));
  const radarReviewText=await page.locator('#axRBody').innerText();
  assert.match(radarReviewText,/CONTEXTO CLÍNICO PARA AVALIAR PERTINÊNCIA/);
  assert.match(radarReviewText,/HDA estruturada/);
  assert.match(radarReviewText,/Exame físico/);
  assert.match(radarReviewText,/transcrição bruta não (?:integra|são retidos)/i,
    'raw conversation must not be represented as stored in the audit dataset');
  await page.evaluate(()=>document.querySelector('#axReview [data-ax-tab="conduta"]')?.click());
  const auditPlanText=await page.locator('#axRBody').innerText();
  assert.match(auditPlanText,/EXAME QA/);assert.match(auditPlanText,/PRESCRIÇÃO QA/);assert.match(auditPlanText,/internacao/i);assert.match(auditPlanText,/Protocolos\/versionamento usados/);
  await page.evaluate(()=>document.querySelector('#axReview [data-ax-tab="documentacao"]')?.click());
  const hdaEdit=page.locator('#axReview [data-ax-field="hda"]');
  await hdaEdit.fill('FINAL QA A CORRIGIDO');
  await page.locator('#axReview [data-ax-decision="corrected"]').click();
  await page.waitForFunction(()=>window.__qa.auditDecisions.some(x=>x.case_id==='33333333-3333-4333-8333-333333333331'&&x.decision==='corrected'));
  assert.equal((await page.evaluate(()=>window.__qa.auditDecisions.find(x=>x.case_id==='33333333-3333-4333-8333-333333333331').corrected_fields.hda)),'FINAL QA A CORRIGIDO');
  await page.locator('#axReview .ax-success button').click();
  await page.waitForFunction(()=>!document.getElementById('axReview')?.classList.contains('open')&&/Fila de casos/.test(document.getElementById('axContent')?.textContent||''));

  await page.evaluate(()=>document.querySelector('[data-ax-open="33333333-3333-4333-8333-333333333332"]')?.click());
  await page.waitForFunction(()=>document.getElementById('axReview')?.classList.contains('open'));
  await page.locator('#axReview [data-ax-decision="approved"]').click();
  await page.waitForFunction(()=>window.__qa.auditDecisions.some(x=>x.case_id==='33333333-3333-4333-8333-333333333332'&&x.decision==='approved'));
  await page.locator('#axReview .ax-success button').click();
  await page.waitForFunction(()=>!document.getElementById('axReview')?.classList.contains('open')&&!!document.querySelector('[data-ax-open="33333333-3333-4333-8333-333333333333"]'));

  await page.evaluate(()=>document.querySelector('[data-ax-open="33333333-3333-4333-8333-333333333333"]')?.click());
  await page.waitForFunction(()=>document.getElementById('axReview')?.classList.contains('open'));
  page.once('dialog',d=>d.accept('MOTIVO QA'));
  await page.locator('#axReview [data-ax-decision="discarded"]').click();
  await page.waitForFunction(()=>window.__qa.auditDecisions.some(x=>x.case_id==='33333333-3333-4333-8333-333333333333'&&x.decision==='discarded'&&x.note==='MOTIVO QA'));
  await page.locator('#axReview .ax-success button').click();
  await page.waitForFunction(()=>!document.getElementById('axReview')?.classList.contains('open'));

  await page.evaluate(()=>document.querySelector('#nexaAuditExact [data-ax-view="audited"]')?.click());
  await page.waitForFunction(()=>document.querySelector('#axContent h1')?.textContent==='Auditados');
  assert.match(await page.locator('#axContent').innerText(),/Corrigido/);
  assert.match(await page.locator('#axContent').innerText(),/Aprovado/);
  assert.match(await page.locator('#axContent').innerText(),/Descartado/);
  await page.evaluate(()=>document.querySelector('#nexaAuditExact [data-ax-view="stats"]')?.click());
  await page.waitForFunction(()=>document.querySelector('#axContent h1')?.textContent==='Estatísticas');
  assert.match(await page.locator('#axContent').innerText(),/Correções/);
  await page.evaluate(()=>document.querySelector('#nexaAuditExact [data-ax-view="learn"]')?.click());
  await page.waitForFunction(()=>document.querySelector('#axContent h1')?.textContent==='Aprendizado');
  assert.match(await page.locator('#axContent').innerText(),/Treinamento de modelo/);
  assert.match(await page.locator('#axContent').innerText(),/Não realizado/);
  console.log('Auditor approve/correct/discard, metrics and learning checked',viewport.width);
  await page.evaluate(async()=>{
    window.nexaCloseProfessionalAudit();
    window.__qa.capabilities={access_status:'active',clinical_access:true,is_admin:false,is_reviewer:false,display_name:'Médico QA'};
    await window.nexaAuditFunctionalGuard18916.refreshCapabilities();
  });

  await page.evaluate(()=>window.__qa.switchUser('bbbbbbbb-0000-4000-8000-0000000000b1'));
  await page.waitForFunction(()=>window.currentProf.id==='bbbbbbbb-0000-4000-8000-0000000000b1');
  await page.evaluate(()=>window.__qa.speak('late','Dor torácica com síncope.',0));
  assert.equal(await page.locator('.field[data-key="hda"] textarea').inputValue(),'');
  assert.equal(await page.evaluate(()=>window.radarState.hasContext),false);
  assert.deepEqual(await page.evaluate(()=>window.nexaRadar.snapshot().ledger),{});
  for(const id of ['suggestedExams','suggestedPrescription','conductRecordText'])assert.equal(await page.locator('#'+id).inputValue(),'');
  // A capabilities failure must remove access, never inherit the previous physician's permission.
  await page.evaluate(()=>{window.__qa.denyCapabilities=true;window.__qa.switchUser('qa-permission-failure');});
  await page.waitForFunction(()=>!window.currentProf?.clinical_access&&document.getElementById('mainApp').style.display==='none');
  assert.deepEqual(errors,[],'Browser runtime errors');
  console.log(`Browser regression (synthetic external services) ${viewport.width}px: PASS`);await page.close();
 }
 }catch(error){fs.mkdirSync(path.join(root,'test-results'),{recursive:true});await activePage?.screenshot({path:path.join(root,'test-results/failure.png'),fullPage:true}).catch(()=>{});throw error;}finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
