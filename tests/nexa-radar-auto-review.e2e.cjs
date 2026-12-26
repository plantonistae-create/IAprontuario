const {chromium}=require('playwright');
const fs=require('fs');
const http=require('http');
const path=require('path');
const assert=require('node:assert/strict');

const watchdog=setTimeout(()=>{console.error('Radar auto-review E2E exceeded 180 seconds');process.exit(1);},180000);watchdog.unref();
const root=path.resolve(__dirname,'..');
const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});

(async()=>{
 const server=http.createServer((req,res)=>{
  let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';
  const full=path.join(root,file);if(!full.startsWith(root+'/')){res.writeHead(403).end();return;}
  try{
   let body=fs.readFileSync(full);
   if(file==='/index.html')body=body.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');
   res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const page=await browser.newPage({viewport,permissions:['microphone']});page.setDefaultTimeout(20000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&window.nexaContinuousSoap1811&&window.nexaRadarAutoReview1812&&window.nexaRadarPsMode18131&&document.getElementById('nfStart'));
   if(await page.locator('#nexaNewCaseBtn').isVisible())await page.locator('#nexaNewCaseBtn').click({timeout:4000}).catch(async e=>{if(await page.evaluate(()=>document.body.classList.contains('doctor-home-open')))throw e;await page.evaluate(()=>document.getElementById('nexaNewCaseBtn').click())});   /* no celular o app sai sozinho do Início */
   await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&document.getElementById('nexaAutoRadarWorkspace'));
   // Radar 3.3 has a single visible layout; the Radar 2 mode switch is retained but hidden and is not driven.
   if(await page.locator('#nexaRadarModeComplete18131').isVisible())await page.locator('#nexaRadarModeComplete18131').click();

   assert.equal(await page.locator('#nexaFlowHistory').isVisible(),false,'Structured review must stay out of the primary consultation flow');
   assert.equal(await page.locator('#nexaFlowAssessment').isVisible(),false);
   assert.equal(await page.locator('#nexaFlowPlan').isVisible(),false);

   await page.locator('#consent').check();
   await page.locator('#nfStart').click();
   await page.waitForFunction(()=>window.__qa.channels.length>0&&window.nexaRadar.state.transcriptStatus==='live');
   await page.waitForFunction(()=>window.nexaRadarTransport?.recording?.());
   await page.locator('#nexaR3').waitFor({state:'visible'});
   assert.equal(await page.locator('#nexaR3').isVisible(),true,'Radar 3 question block must be visible during consultation');

   await page.evaluate(()=>window.__qa.speak('auto-1','Cefaleia desde hoje. Médico: Teve febre?'));
   await page.waitForFunction(()=>window.radarState.items.some(i=>i.concept==='fever'&&i.status==='asked')&&document.querySelectorAll('#r3Focus .r3-card').length>=1);
   await page.waitForFunction(()=>window.__qa.requests.some(r=>r.url.includes('realtime-radar')));
   const radarRequest=await page.evaluate(()=>JSON.parse(window.__qa.requests.find(r=>r.url.includes('realtime-radar')).body));
   assert.match(radarRequest.transcript,/Cefaleia desde hoje/);
   assert.equal(radarRequest.clinical_context.sugestoes_perguntas,undefined);
   assert.equal(radarRequest.clinical_context.orientacoes_alta,undefined);
   assert.equal(radarRequest.previous_state.owner,undefined);
   assert.equal(radarRequest.previous_state.encounter,undefined);
   assert.ok(await page.locator('#r3Focus .r3-card').count()>=1&&await page.locator('#r3Focus .r3-card').count()<=3,'Radar must expose 1-3 priority questions while relevant gaps remain');
   assert.ok(await page.locator('#r3Focus .r3-card').first().locator('button').count()>=2,'Priority question must offer one-tap response controls');

   const clarifiedBefore=await page.evaluate(()=>window.radarState.clarified.length);
   await page.evaluate(()=>window.__qa.speak('auto-2','Paciente: Não.'));
   await page.waitForFunction(()=>window.radarState.facts.fever.state==='known_absent');
   assert.ok(await page.evaluate(n=>window.radarState.clarified.length>n,clarifiedBefore),'Spontaneous answer must move an item to clarified');
   assert.equal(await page.locator('#r3Focus [data-r3item="fever"]').count(),0,'Resolved item must no longer be a priority question');

   await page.evaluate(()=>window.__qa.speak('auto-3','Médico: Teve rigidez de nuca? Paciente: Não entendi.'));
   await page.waitForFunction(()=>window.radarState.confirm.some(i=>i.concept==='meningism'));
   assert.ok(+await page.locator('#nexaAutoStatus .nexa-auto-metric.confirm strong').innerText()>=1,'Ambiguous answer must be summarized as confirmation needed');

   await page.evaluate(()=>window.__qa.speak('auto-4','Saturação talvez 97 ou 94.'));
   await page.waitForFunction(()=>window.nexaRadarAutoReview1812.vitals().confirm.spo2);
   assert.doesNotMatch(await page.locator('#nexaVitalSigns').inputValue(),/SpO2\s*:/i,'Ambiguous saturation must not be silently written');

   await page.evaluate(()=>window.__qa.speak('auto-5','Corrigindo, saturação 97. Pressão 120 por 80. Frequência cardíaca 88. Frequência respiratória 20. Temperatura 37 e meio.'));
   // Radar 3.2+: spoken vitals are recognised as facts but NEVER written into the record. The physician enters/confirms them.
   await page.waitForFunction(()=>window.radarState.facts.spo2?.state==='known_present'||window.radarState.facts.spo2?.value!=null||window.radarState.facts.bp?.state==='known_present');
   assert.equal(await page.locator('#nexaVitalSigns').inputValue(),'','Spoken vitals must not be written into the record (consultive Radar)');
   const physicianVitals='PA: 120/80\nFC: 88\nSpO2: 97%\nFR: 20\nT: 37,5';
   await page.locator('#nexaVitalSigns').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},physicianVitals);
   for(const expected of ['PA: 120/80','FC: 88','SpO2: 97%','FR: 20','T: 37,5'])assert.match(await page.locator('#nexaVitalSigns').inputValue(),new RegExp(expected.replace('/','\\/')));

   await page.screenshot({path:path.join(root,'test-results',`radar-auto-${viewport.width}.png`),fullPage:true});

   await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
   await page.waitForFunction(()=>!document.getElementById('processBtn').disabled);
   await page.locator('#processBtn').click();
   await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
   await page.waitForFunction(()=>/PA:\s*120\/80/.test(document.getElementById('nexaVitalSigns')?.value||'')&&/SpO2:\s*97%/i.test(document.getElementById('nexaVitalSigns')?.value||''));   // documentation upper-cases (SPO2); the physician's values survive processing

   assert.equal(await page.locator('#nexaFlowHistory').isVisible(),true,'Structured content must become visible after transcription');
   assert.equal(await page.locator('#nexaFlowAssessment').isVisible(),true);
   assert.equal(await page.locator('#nexaFlowPlan').isVisible(),true);
   assert.equal(await page.locator('#nexaFinalPending').isVisible(),true,'Final pending review must be present');
   assert.equal(await page.locator('#nexaExamQuickComposer').count(),0,'Duplicate physical-exam quick composer must remain absent in review');
   assert.equal(await page.locator('#examPhysicalBlock .exam-type-tabs').isVisible(),true,'Profile-based physical-exam models must remain visible in review');
   assert.equal(await page.locator('#examSystems').isVisible(),true,'Profile-model system selector must remain available in review');

   await page.locator('#conductRecordText').evaluate(el=>{
    el.value='Orientações, reavaliação e retorno se houver piora.';
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
   });

   const copy=async locator=>{await locator.click();return page.evaluate(()=>window.__qa.clipboard);};
   await page.locator('[data-ce41-mode="soap"]:visible').first().click();
   await page.waitForFunction(()=>document.body.dataset.nexaFlow==='soap');
   for(const key of ['S','O','A','P']){
    const text=await copy(page.locator(`.nexa-flow-copy[data-copy="${key}"]`));
    assert.ok(text.trim().length>0,`SOAP block ${key} must be copyable`);
   }
   const soap=await copy(page.locator('#nexaFlowCopyAll'));assert.match(soap,/S — SUBJETIVO/);assert.match(soap,/O — OBJETIVO/);assert.match(soap,/A — AVALIAÇÃO/);assert.match(soap,/P — PLANO/);

   await page.locator('[data-ce41-mode="continuous"]:visible').first().click();
   await page.waitForFunction(()=>document.body.dataset.nexaFlow==='continuous');
   const continuous=await copy(page.locator('#nexaFlowCopyAll'));assert.match(continuous,/HISTÓRIA DA DOENÇA ATUAL/);assert.match(continuous,/SINAIS VITAIS/);assert.match(continuous,/PA: 120\/80/);

   await page.screenshot({path:path.join(root,'test-results',`post-consult-review-${viewport.width}.png`),fullPage:true});
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.ok(overflow<=1,`No global horizontal overflow at ${viewport.width}px`);
   assert.deepEqual(errors,[],`No unhandled JavaScript errors at ${viewport.width}px`);
   console.log('Radar auto-review '+viewport.width+'px: PASS');
   await page.close();
  }
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
