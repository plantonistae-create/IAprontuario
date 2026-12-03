const {chromium,webkit}=require('playwright');
const fs=require('fs');
const http=require('http');
const path=require('path');
const assert=require('node:assert/strict');

const watchdog=setTimeout(()=>{console.error('Radar PS E2E exceeded 240 seconds');process.exit(1);},240000);watchdog.unref();
const root=path.resolve(__dirname,'..');
const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});

function serve(){
  return http.createServer((req,res)=>{
    let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';
    const full=path.join(root,file);
    if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{
      let body=fs.readFileSync(full);
      if(file==='/index.html')body=body.toString()
        .replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'')
        .replace('<head>','<head><script>'+fixture+'</script>');
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');
      res.end(body);
    }catch{res.writeHead(404).end()}
  });
}
async function openCase(page){
  await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&window.nexaRadarVisualFlow18130&&window.nexaRadarAutoReview1812&&window.nexaRadarPsMode18131&&document.getElementById('nfStart'));
  if(await page.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult')){
    // Test setup only: invoke the product's real Novo atendimento click handler.
    // Home-button visibility is covered by the general browser regression; this avoids a WebKit responsive actionability race.
    await page.evaluate(()=>document.getElementById('nexaNewCaseBtn')?.click());
  }
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&document.getElementById('nexaRadarPsView18131')&&document.getElementById('nexaRadarModePs18131')&&document.body.dataset.nexaRadarViewMode);
}
function seconds(value){
  const parts=String(value||'0:0').split(':').map(Number);
  return (parts[0]||0)*60+(parts[1]||0);
}
async function assertNoOverflow(page,label){
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(overflow<=1,label+' must not overflow horizontally');
}
async function chromiumFlow(browser,port,viewport){
  const page=await browser.newPage({viewport,permissions:['microphone']});page.setDefaultTimeout(26000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openCase(page);

  assert.equal(await page.locator('#nexaRadarModePs18131').evaluate(el=>el.tagName),'BUTTON');
  assert.equal(await page.locator('#nexaRadarModeComplete18131').evaluate(el=>el.tagName),'BUTTON');
  assert.equal(await page.locator('#nexaRadarModePs18131').getAttribute('aria-pressed'),'true');
  await page.locator('#nexaRadarPsView18131').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  assert.equal(await page.locator('#nexaRadarVisualQuestions18130').isVisible(),false);
  assert.equal(await page.locator('#nexaPsCoverageProgress').getAttribute('role'),'progressbar');

  // New dynamic focus remains present in both PS and Complete, without overwriting clinical facts.
  await page.waitForFunction(()=>window.nexaRadarDynamicFocus18160&&document.querySelector('#nexaRadarDynamic18160 .nexa-focus-shell18160'));
  assert.equal(await page.locator('#nexaFocusHistory18160 .nexa-focus-history-row18160').count(),3);
  // The silent-focus design intentionally removed three redundant category filters.
  // Keep the essential history, alert navigation and invariant that display
  // changes NEVER mutate clinical facts, answers or the audit ledger.
  assert.equal(await page.locator('#nexaRadarDynamic18160 [data-focus-filter]').count(),0);
  assert.match(await page.locator('#nexaFocusHistoryCount18160').innerText(),/^[0-3]\/3$/);
  assert.ok(await page.locator('#nexaFocusQuestions18160 [data-focus-item]').count()<=1);
  assert.equal(await page.locator('#ngQuestionsTab').count(),1);
  assert.equal(await page.locator('#ngRisksTab').count(),1);
  assert.equal(await page.locator('#nexaRadarDynamic18160 [data-focus-alert]').count(),1);
  const beforeFocusRender=await page.evaluate(()=>JSON.stringify({
    facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger
  }));
  await page.evaluate(()=>window.nexaRadarDynamicFocus18160.render());
  assert.equal(await page.evaluate(()=>JSON.stringify({
    facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger
  })),beforeFocusRender);
  await assertNoOverflow(page,'dynamic Radar '+viewport.width);

  const jump=page.locator('#nexaFocusQuestions18160 [data-focus-item]').first();
  if(await jump.count()){
    const id=await jump.getAttribute('data-focus-item');
    await jump.click();
    await page.waitForFunction(()=>document.getElementById('nexaRadarModeComplete18131')?.getAttribute('aria-pressed')==='true');
    assert.equal(await page.locator('#ngQuestionsTab').getAttribute('aria-selected'),'true');
    assert.ok(await page.locator('#radarQuestions [data-item="'+id+'"]').count()>0,'Focus shortcut opens the existing clinical question');
    await page.locator('#nexaRadarModePs18131').click();
  }
  // Risks shortcut remains an existing tab; it must not create a new clinical decision.
  await page.locator('#nexaRadarDynamic18160 [data-focus-alert]').click();
  assert.equal(await page.locator('#nexaRadarModeComplete18131').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#ngRisksTab').getAttribute('aria-selected'),'true');
  await page.locator('#nexaRadarModePs18131').click();
  assert.equal(await page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger})),beforeFocusRender);



  // The initial encounter setup emits asynchronous Radar revisions. Wait for
  // its state to be fully initialized before asserting the view toggle is pure.
  try{
    await page.waitForFunction(() => {
      const state=window.nexaRadar?.state;
      return state && Object.prototype.hasOwnProperty.call(state,'revision')
        && Object.prototype.hasOwnProperty.call(state,'ledger')
        && Boolean(state.encounter);
    });
  }catch(e){   // S10.3d: a timeout here must explain itself in the CI log (same timeout; diagnostic only)
    const d=await page.evaluate(()=>{const s=window.nexaRadar?.state;return JSON.stringify({hasRadar:!!window.nexaRadar,keys:s?Object.keys(s).length:0,revision:s?.revision,hasLedger:s?Object.prototype.hasOwnProperty.call(s,'ledger'):null,encounter:s?.encounter||null,phase:document.body.dataset.nexaClinicalPhase||null,viewport:[innerWidth,innerHeight]});}).catch(x=>'evaluate failed: '+x.message);
    console.error('PS-MODE INIT TIMEOUT DIAGNOSTIC '+d);throw e;
  }
  const state0=await page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger}));
  const requests0=await page.evaluate(()=>window.__qa.requests.length);
  await page.locator('#nexaRadarModeComplete18131').click();
  assert.equal(await page.locator('#nexaRadarModeComplete18131').getAttribute('aria-pressed'),'true');
  await page.locator('#nexaRadarVisualQuestions18130').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  assert.equal(await page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger})),state0);
  assert.equal(await page.evaluate(()=>window.__qa.requests.length),requests0);
  await page.locator('#nexaRadarModePs18131').click();
  await page.locator('#nexaRadarPsView18131').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible

  if(viewport.width===1440){
    await page.locator('#nexaRadarModeComplete18131').click();
    await page.reload({waitUntil:'domcontentloaded'});
    await openCase(page);
    assert.equal(await page.locator('#nexaRadarModeComplete18131').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>localStorage.getItem('radar_view_mode')),'complete');
    await page.locator('#nexaRadarModePs18131').click();
    await page.reload({waitUntil:'domcontentloaded'});
    await openCase(page);
    assert.equal(await page.locator('#nexaRadarModePs18131').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>localStorage.getItem('radar_view_mode')),'ps');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.nexaRadar.state).includes('radar_view_mode')),false);
  }

  if(viewport.width<=820){
    const order=await page.evaluate(()=>({
      title:document.querySelector('.nexa-radar-ops-title').getBoundingClientRect().top,
      toggle:document.getElementById('nexaRadarViewToggle18131').getBoundingClientRect().top,
      controls:document.querySelector('.nexa-radar-ops-controls').getBoundingClientRect().top,
      next:document.querySelector('.nexa-ps-next18131').getBoundingClientRect().top,
      pending:document.querySelector('.nexa-ps-pending18131').getBoundingClientRect().top,
      attention:document.querySelector('.nexa-ps-att18131').getBoundingClientRect().top,
      vitals:document.getElementById('nexaRadarPsVitals18131').closest('.nexa-ps-section18131').getBoundingClientRect().top,
      covered:document.getElementById('nexaRadarPsCoveredList18131').closest('.nexa-ps-section18131').getBoundingClientRect().top
    }));
    assert.ok(order.title<=order.toggle&&order.toggle<=order.controls&&order.controls<order.next,'mobile order must start title, selector, recorder, next question');
    assert.ok(order.next<order.pending&&order.pending<order.attention&&order.attention<order.vitals&&order.vitals<order.covered,'mobile PS content order must preserve priority');
  }
  await assertNoOverflow(page,'Chromium '+viewport.width+' initial PS');

  try{await page.locator('#nexaRadarPsCoveredToggle18131').click({timeout:20000})}
  catch(e){   // S11.10: a persistent invisibility must explain itself in the CI log (same failure, diagnostic only)
    const d=await page.evaluate(()=>{const t=document.getElementById('nexaRadarPsCoveredToggle18131');const chain=[];for(let n=t;n&&chain.length<8;n=n.parentElement){const c=getComputedStyle(n),r=n.getBoundingClientRect();chain.push({id:n.id||n.className||n.tagName,display:c.display,vis:c.visibility,op:c.opacity,w:Math.round(r.width),h:Math.round(r.height),hidden:n.hidden||undefined})}return JSON.stringify({mode:document.body.dataset.nexaRadarViewMode,phase:document.body.dataset.nexaClinicalPhase,chain})}).catch(x=>String(x));
    console.error('PS-MODE COVERED-TOGGLE DIAGNOSTIC '+d);throw e}
  assert.equal(await page.locator('#nexaRadarPsCoveredToggle18131').getAttribute('aria-expanded'),'true');
  await page.locator('#nexaRadarPsCoveredToggle18131').click();

  if(!(await page.locator('#consent').isChecked()))await page.locator('#consent').check();
  await page.locator('#nfStart').click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording'&&document.body.dataset.nexaStage==='radar');
  await page.waitForFunction(()=>document.getElementById('nexaRadarRecordingTimer18130')?.textContent===document.getElementById('timer')?.textContent);
  await page.locator('#nexaRadarLivePause18130').click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='paused');
  await page.locator('#nexaRadarLivePause18130').click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording');

  await page.waitForFunction(()=>window.__qa.channels.length>0&&window.nexaRadar.state.transcriptStatus==='live');
  await page.evaluate(()=>window.__qa.speak('ps-mode-1','Cefaleia desde hoje.'));
  await page.waitForFunction(()=>document.getElementById('nexaRadarPsUse18131')&&!document.getElementById('nexaRadarPsUse18131').disabled);

  const hero=await page.locator('#nexaRadarPsQuestion18131').innerText();
  const engineHero=await page.evaluate(()=>window.nexaRadar.state.items?.[0]?.question||window.nexaRadar.state.questions?.[0]||'');
  assert.equal(hero,engineHero,'PS hero must reuse the real first Radar question');

  const counts=await page.evaluate(()=>{
    const m=window.nexaRadarVisualFlow18130.derive();
    return{alerts:m.attentionCount,pending:m.pendingCount,covered:m.coveredCount};
  });
  assert.equal(Number(await page.locator('#nexaPsAttCount').innerText()),counts.alerts);
  assert.equal(Number(await page.locator('#nexaPsPendCount').innerText()),counts.pending);
  assert.equal(Number(await page.locator('#nexaPsCovCount').innerText()),counts.covered);

  // The spoken phrase schedules a legitimate remote analysis. Wait for its
  // request and ACK before measuring whether view-only toggles add a call.
  await page.waitForFunction(()=>window.__qa.requests.some(request=>
    request.url.includes('realtime-radar')&&request.body?.includes('Cefaleia desde hoje.'))&&
    window.nexaRadar.state.busy===false);

  const before=await page.evaluate(()=>({
    state:JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger}),
    recorder:document.getElementById('recBtn')?.dataset.recordingState,
    timer:document.getElementById('timer')?.textContent,
    question:document.getElementById('nexaRadarPsQuestion18131')?.textContent,
    requests:window.__qa.requests.length
  }));
  await page.locator('#nexaRadarModeComplete18131').click();
  await page.locator('#nexaRadarVisualQuestions18130').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await page.locator('#nexaRadarModePs18131').click();
  const after=await page.evaluate(()=>({
    state:JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger}),
    recorder:document.getElementById('recBtn')?.dataset.recordingState,
    timer:document.getElementById('timer')?.textContent,
    question:document.getElementById('nexaRadarPsQuestion18131')?.textContent,
    requests:window.__qa.requests.length
  }));
  assert.equal(after.state,before.state,'mode switch must preserve clinical Radar state');
  assert.equal(after.recorder,'recording','mode switch must preserve recorder state');
  assert.equal(after.question,before.question,'mode switch must preserve the active question');
  assert.equal(after.requests,before.requests,'mode switch must not call a clinical backend');
  assert.ok(seconds(after.timer)>=seconds(before.timer),'mode switch must keep the real timer running');

  const nextDisabled=await page.locator('#nexaRadarPsNext18131').isDisabled();
  if(!nextDisabled){
    const clinicalBefore=await page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger}));
    await page.locator('#nexaRadarPsNext18131').click();
    assert.equal(await page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger})),clinicalBefore,'next question navigation must not discard or reorder clinical state');
  }

  await page.screenshot({path:path.join(root,'test-results','radar-ps-live-'+viewport.width+'.png'),fullPage:true});
  await page.locator('#nexaRadarModeComplete18131').click();
  await page.screenshot({path:path.join(root,'test-results','radar-complete-live-'+viewport.width+'.png'),fullPage:true});
  await page.locator('#nexaRadarModePs18131').click();

  await page.locator('#nexaRadarLiveFinish18130').click();
  await page.waitForFunction(()=>!document.getElementById('processBtn')?.disabled&&document.getElementById('recBtn')?.dataset.recordingState==='stopped');
  assert.equal(await page.locator('#nexaRadarPost18130').count(),0);
  await page.locator('#processBtn').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await page.locator('#resetBtn').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await page.evaluate(()=>{
    window.__qa.processingStates=[];
    window.addEventListener('nexa:clinical-processing',event=>
      window.__qa.processingStates.push(event.detail?.state));
  });
  await page.locator('#processBtn').click();
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
  assert.ok(await page.evaluate(()=>window.__qa.processingStates.includes('processing')),
    'the consultation must enter processing even if its UI phase was brief');
  await page.locator('#nexaFlowHistory').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await assertNoOverflow(page,'Chromium '+viewport.width+' final');
  assert.deepEqual(errors,[],'Chromium '+viewport.width+' must have no page errors');
  console.log('Radar PS Chromium '+viewport.width+'px: PASS');
  await page.close();
}
async function webkitSmoke(browser,port,viewport){
  const page=await browser.newPage({viewport});page.setDefaultTimeout(24000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openCase(page);
  assert.equal(await page.locator('#nexaRadarModePs18131').getAttribute('aria-pressed'),'true');
  await page.locator('#nexaRadarPsView18131').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await page.locator('#nexaRadarModeComplete18131').click();
  await page.locator('#nexaRadarVisualQuestions18130').waitFor({state:'visible'});   // S11.10: bounded wait (mode switch renders on the next frame); still fails if it never becomes visible
  await page.evaluate(()=>{const b=document.getElementById('nexaRadarModePs18131');if(b)b.dataset.s1110Probe='1'});   // S11.10 diagnostic marker: detects a replaced (re-rendered) button
  await page.locator('#nexaRadarModePs18131').click();
  try{await page.locator('#nexaRadarPsView18131').waitFor({state:'visible',timeout:12000})}
  catch(e){const d=await page.evaluate(()=>{const b=document.getElementById('nexaRadarModePs18131');return JSON.stringify({buttonReplaced:!b||b.dataset.s1110Probe!=='1',pressed:b?.getAttribute('aria-pressed'),bodyMode:document.body.dataset.nexaRadarViewMode,stored:localStorage.getItem('radar_view_mode')})}).catch(x=>String(x));
    console.error('PS-MODE SWITCH DIAGNOSTIC '+d);throw e}
  if(viewport.width<=820)assert.equal(await page.locator('.nexa-ps-grid18131').evaluate(el=>getComputedStyle(el).flexDirection),'column');
  await assertNoOverflow(page,'WebKit '+viewport.width);
  assert.deepEqual(errors,[],'WebKit '+viewport.width+' must have no page errors');
  console.log('Radar PS WebKit '+viewport.width+'px: PASS');
  await page.close();
}

(async()=>{
  const server=serve();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  let chromiumBrowser,webkitBrowser;
  try{
    chromiumBrowser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:393,height:852},{width:414,height:896},{width:430,height:932}].filter(v=>!process.env.PS_ONLY_WIDTH||String(v.width)===process.env.PS_ONLY_WIDTH))await chromiumFlow(chromiumBrowser,port,viewport);   // PS_ONLY_WIDTH: diagnostic filter only
    await chromiumBrowser.close();chromiumBrowser=null;
    webkitBrowser=await webkit.launch({headless:true});
    for(const viewport of [{width:1280,height:900},{width:390,height:844},{width:430,height:932}])await webkitSmoke(webkitBrowser,port,viewport);
  }finally{
    await chromiumBrowser?.close().catch(()=>{});
    await webkitBrowser?.close().catch(()=>{});
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
