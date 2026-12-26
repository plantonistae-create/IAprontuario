const {novoAtendimento}=require('./helpers/start-visit.cjs');
const {chromium,webkit}=require('playwright');
const useWebKit=process.env.NEXA_BROWSER==='webkit';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const timeout=setTimeout(()=>{console.error('History/audit recovery E2E exceeded 150 seconds');process.exit(1)},150000);timeout.unref();
(async()=>{
 let browser,server;
 try{
  server=http.createServer((req,res)=>{
   let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';
   const full=path.join(root,file);
   if(!full.startsWith(root+'/'))return res.writeHead(403).end();
   try{
    let content=fs.readFileSync(full);
    if(file==='/index.html')content=content.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');
    res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':'application/octet-stream');res.end(content);
   }catch{res.writeHead(404).end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await (useWebKit?webkit:chromium).launch({headless:true,...(useWebKit?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})});
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   const context=await browser.newContext({viewport,...(useWebKit?{}:{permissions:['microphone']})});
   const page=await context.newPage();page.setDefaultTimeout(16000);
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&window.nexaAuditOutbox18919&&window.nexaRecoverHistoryV1&&window.nexaContinuousSoap1811);
   // The app settles on its own after login (measured at 390 px: doctor home open + button visible at ~100 ms, phase unset; ~200 ms later the home closes by itself, the unified flow is mounted, phase=consult,
   // the button is gone and NO encounter exists yet - it is created by the first physician action). Deciding on isVisible() before that transition raced with it (the click was intercepted by #nfStart).
   // Wait for the settled UI (clinical phase published), click "Novo atendimento" only if it is still offered, and require an encounter id only when that click was made; otherwise the encounter is
   // created by the physician's first edit below, exactly as in production, and the saved-record assertions that follow still require it.
   await page.waitForFunction(()=>!!document.body.dataset.nexaClinicalPhase);
   const offered=await page.locator('#nexaNewCaseBtn').isVisible();
   if(offered)await novoAtendimento(page);
   await page.waitForFunction(started=>document.getElementById('nexaUnifiedFlow')&&(!started||window.nexaEncounterAutosave18101.currentEncounterId()),offered);
   await page.evaluate(()=>window.nexaRadarAutoReview1812?.setPhase('review','history-recovery-test'));
   await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review');
   // Supabase session remains valid even though the doctor elected NOT to store the login.
   await page.evaluate(()=>localStorage.removeItem('sb-synthetic-auth-token'));
   assert.equal(await page.evaluate(()=>window.nexaAuditOutbox18919.owner()),'aaaaaaaa-0000-4000-8000-0000000000a1','Audit must identify in-memory authenticated doctor');
   const note='PACIENTE QA SINTÉTICO COM SINTOMAS HÁ 24 HORAS, SEM SINAIS DE ALARME.'; // 4.1.1: documentation case defaults to CAIXA ALTA
   await page.locator('.field[data-key="hda"] textarea').fill(note);
   await page.locator('.field[data-key="hipotese_diagnostica"] textarea').fill('Quadro clínico sintético a esclarecer.');
   const stored=await page.evaluate(async()=>{
    const api=window.nexaEncounterAutosave18101;
    const row=await api.preserve('synthetic_browser_closure',{sync:false});
    return {id:row.encounter_id,owner:row.owner_user_id,hda:row.fields.hda};
   });
   assert.equal(stored.owner,'aaaaaaaa-0000-4000-8000-0000000000a1');assert.equal(stored.hda,note);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRecoverHistoryV1&&window.nexaRecoverSavedEncounter&&window.nexaOpenHistoryStage18122);
   await page.evaluate(()=>window.nexaOpenHistoryStage18122());
   await page.waitForFunction(()=>document.body.dataset.nexaStage==='history'&&!!document.getElementById('nexaRecoverHistoryPanel'));
   await page.evaluate(()=>window.nexaRecoverHistoryV1.refresh(true));
   await page.waitForFunction(needle=>[...document.querySelectorAll('#nexaRecoverList .nexa-recover-case')].some(el=>el.textContent?.includes(needle)),note.slice(0,42));
   const card=page.locator('#nexaRecoverList .nexa-recover-case').filter({hasText:note.slice(0,42)}).first();
   assert.match(await card.innerText(),/este computador/i,'Recovered draft must be drawn from local IndexedDB after browser reload');
   await card.getByRole('button',{name:'Reabrir atendimento'}).click();
   await page.waitForFunction(needle=>document.querySelector('.field[data-key="hda"] textarea')?.value===needle,note);
   assert.equal(await page.locator('.field[data-key="hda"] textarea').inputValue(),note,'History restore must recover completed clinical fields without copy/paste');
   assert.deepEqual(errors,[],'No browser errors during recovery');
   console.log('NEXA audit and history recovery at '+viewport.width+'px: PASS');
   await context.close();
  }
 }finally{await browser?.close();server?.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
