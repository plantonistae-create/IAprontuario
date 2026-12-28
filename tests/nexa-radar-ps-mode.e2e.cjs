const {chromium,webkit}=require('playwright');
const fs=require('fs');
const http=require('http');
const path=require('path');
const assert=require('node:assert/strict');

const watchdog=setTimeout(()=>{console.error('Radar 3.3 viewport E2E exceeded 240 seconds');process.exit(1);},240000);watchdog.unref();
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
/* Radar 3.3 replaced the Radar 2 "Modo PS / Modo completo" switch with ONE visible layout (the old markup is retained but hidden).
 * This file keeps its intent for the real UI: the same phone widths, view-only interactions NEVER mutate clinical state or call a backend,
 * the recorder/timer stay intact, the mobile priority order holds, and the flow reaches review without errors or horizontal overflow. */
async function openCase(page){
  await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&window.nexaRadarAutoReview1812&&document.getElementById('nfStart'));
  if(await page.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult'))await page.evaluate(()=>document.getElementById('nexaNewCaseBtn')?.click());
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&document.getElementById('nexaR3'));
}
function seconds(value){const parts=String(value||'0:0').split(':').map(Number);return (parts[0]||0)*60+(parts[1]||0)}
async function assertNoOverflow(page,label){const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(overflow<=1,label+' must not overflow horizontally')}
const snap=page=>page.evaluate(()=>JSON.stringify({facts:window.nexaRadar.state.facts,ledger:window.nexaRadar.snapshot().ledger}));
async function chromiumFlow(browser,port,viewport){
  const page=await browser.newPage({viewport,permissions:['microphone']});await page.addInitScript(()=>{window.NEXA_MODO_CONSULTA=false}); /* Radar 3.3: código legado, fora da tela do médico */page.setDefaultTimeout(26000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openCase(page);
  assert.equal(await page.evaluate(()=>document.body.dataset.r3Phase),'pre');
  await page.waitForFunction(()=>window.nexaRadar.state&&Object.prototype.hasOwnProperty.call(window.nexaRadar.state,'ledger')&&Boolean(window.nexaRadar.state.encounter));
  await assertNoOverflow(page,'Chromium '+viewport.width+' initial');

  if(!(await page.locator('#consent').isChecked()))await page.locator('#consent').check();
  await page.locator('#nfStart').click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording'&&window.nexaRadarTransport.recording());
  await page.locator('#nexaR3').waitFor({state:'visible'});
  const pause=()=>page.locator('#nfTopPause:visible,#nfPause:visible').first();
  await pause().click();await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='paused');
  await pause().click();await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording');
  await page.waitForFunction(()=>window.__qa.channels.length>0&&window.nexaRadar.state.transcriptStatus==='live');
  await page.evaluate(()=>window.__qa.speak('ps-mode-1','Cefaleia desde hoje.'));
  await page.waitForFunction(()=>document.querySelectorAll('#r3Focus .r3-card').length>0);

  // Mobile priority order: header/status, essentials, then the focused question.
  if(viewport.width<=820){
    const order=await page.evaluate(()=>({head:document.getElementById('r3Head').getBoundingClientRect().top,ess:document.getElementById('r3Ess').getBoundingClientRect().top,focus:document.getElementById('r3Focus').getBoundingClientRect().top}));
    assert.ok(order.head<=order.ess&&order.ess<=order.focus,'mobile order: status, essential pending, focused question');
  }
  assert.ok(await page.locator('#r3Focus .r3-card').count()<=3,'at most three priority questions');
  const hero=await page.locator('#r3Focus .r3-card').first().innerText();
  const engineIds=await page.evaluate(()=>window.nexaRadar.state.items.map(i=>i.id));
  const heroId=await page.locator('#r3Focus .r3-card').first().getAttribute('data-r3item');
  assert.ok(hero.trim().length>0&&engineIds.includes(heroId),'the focused question is a real Radar item');

  // The spoken phrase schedules a legitimate remote analysis; wait for its ACK before measuring that view-only actions add no call.
  await page.waitForFunction(()=>window.__qa.requests.some(r=>r.url.includes('realtime-radar')&&r.body?.includes('Cefaleia desde hoje.'))&&window.nexaRadar.state.busy===false);
  const before={state:await snap(page),recorder:await page.evaluate(()=>document.getElementById('recBtn')?.dataset.recordingState),timer:await page.evaluate(()=>document.getElementById('timer')?.textContent),requests:await page.evaluate(()=>window.__qa.requests.length),hero:heroId};
  // View-only interactions: open/close the live transcript panel and skip to the next question without answering.
  await page.locator('#nexaR3 [data-r3="tr-toggle"]').click();await page.locator('#nexaR3 [data-r3="tr-toggle"]').click();
  const skip=page.locator('#r3Focus .r3-card [data-r3="skip"]').first();if(await skip.count()&&await skip.isVisible())await skip.click();
  const after={state:await snap(page),recorder:await page.evaluate(()=>document.getElementById('recBtn')?.dataset.recordingState),timer:await page.evaluate(()=>document.getElementById('timer')?.textContent),requests:await page.evaluate(()=>window.__qa.requests.length)};
  assert.equal(after.state,before.state,'view-only interactions must preserve clinical Radar state');
  assert.equal(after.recorder,'recording','view-only interactions must preserve recorder state');
  assert.equal(after.requests,before.requests,'view-only interactions must not call a clinical backend');
  assert.ok(seconds(after.timer)>=seconds(before.timer),'the real timer keeps running');
  await page.screenshot({path:path.join(root,'test-results','radar-ps-live-'+viewport.width+'.png'),fullPage:true});

  await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
  await page.waitForFunction(()=>!document.getElementById('processBtn')?.disabled&&document.getElementById('recBtn')?.dataset.recordingState==='stopped');
  const processCta=page.locator('#nfTopProcess:visible,#nfProcess:visible,#processBtn:visible').first();
  await processCta.waitFor({state:'visible'});
  await page.evaluate(()=>{window.__qa.processingStates=[];window.addEventListener('nexa:clinical-processing',event=>window.__qa.processingStates.push(event.detail?.state))});
  await processCta.click();
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
  assert.ok(await page.evaluate(()=>window.__qa.processingStates.includes('processing')),'the consultation must enter processing even if its UI phase was brief');
  await page.locator('#nexaFlowHistory').waitFor({state:'visible'});
  await assertNoOverflow(page,'Chromium '+viewport.width+' final');
  assert.deepEqual(errors,[],'Chromium '+viewport.width+' must have no page errors');
  console.log('Radar 3.3 Chromium '+viewport.width+'px: PASS');
  await page.close();
}
async function webkitSmoke(browser,port,viewport){
  const page=await browser.newPage({viewport});await page.addInitScript(()=>{window.NEXA_MODO_CONSULTA=false}); /* Radar 3.3: código legado, fora da tela do médico */page.setDefaultTimeout(24000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openCase(page);
  assert.equal(await page.locator('#nfStart').evaluate(el=>el.tagName),'BUTTON');
  await assertNoOverflow(page,'WebKit '+viewport.width);
  assert.deepEqual(errors,[],'WebKit '+viewport.width+' must have no page errors');
  console.log('Radar 3.3 WebKit '+viewport.width+'px: PASS');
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
