const {novoAtendimento}=require('./helpers/start-visit.cjs');
const {chromium,webkit}=require('playwright');
const fs=require('fs');
const http=require('http');
const path=require('path');
const assert=require('node:assert/strict');

const watchdog=setTimeout(()=>{console.error('Radar visual flow E2E exceeded 210 seconds');process.exit(1);},210000);watchdog.unref();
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
async function openNewCase(page){
  await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&window.nexaRadarAutoReview1812&&window.nexaRadarPsMode18131&&document.getElementById('nfStart'));
  await novoAtendimento(page);
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&document.getElementById('nexaR3'));
}
async function chromiumFlow(browser,port,viewport){
  const page=await browser.newPage({viewport,permissions:['microphone']});await page.addInitScript(()=>{window.NEXA_MODO_CONSULTA=false}); /* Radar 3.3: código legado, fora da tela do médico */page.setDefaultTimeout(24000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>{
    window.__nexaVisualScrolls=[];
    const nativeScroll=window.scrollTo.bind(window);
    window.scrollTo=function(...args){window.__nexaVisualScrolls.push({kind:'window',value:args[0]});return nativeScroll(...args)};
    const nativeInto=Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView=function(options){window.__nexaVisualScrolls.push({kind:'element',id:this.id||'',value:options});return nativeInto?.call(this,options)};
  });
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openNewCase(page);
  // Radar 3.3: one visible layout (the Radar 2 ops header/grid/mode switch remain in the DOM, hidden, and are not driven).
  const pre=await page.evaluate(()=>({phase:document.body.dataset.r3Phase,overflow:document.documentElement.scrollWidth-innerWidth}));
  assert.equal(pre.phase,'pre');assert.ok(pre.overflow<=1,'no overflow before recording');

  if(!(await page.locator('#consent').isChecked()))await page.locator('#consent').check();
  await page.evaluate(()=>window.__nexaVisualScrolls.length=0);
  await page.locator('#nfStart').click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording'&&window.nexaRadarTransport.recording());
  await page.waitForFunction(()=>document.body.dataset.nexaStage==='radar'&&!document.body.classList.contains('doctor-home-open'));
  await page.locator('#nexaR3').waitFor({state:'visible'});
  assert.ok(await page.locator('#r3Head .r3-chip').isVisible(),'status chip visible while recording');
  assert.match(await page.locator('#r3Head').innerText(),/AO VIVO|GRAVANDO|Gravando|ao vivo/i);
  const pause=page.locator('#nfTopPause:visible,#nfPause:visible').first();
  await pause.click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='paused');
  await page.locator('#nfTopPause:visible,#nfPause:visible').first().click();
  await page.waitForFunction(()=>document.getElementById('recBtn')?.dataset.recordingState==='recording');

  await page.waitForFunction(()=>window.__qa.channels.length>0&&window.nexaRadar.state.transcriptStatus==='live');
  await page.evaluate(()=>window.__qa.speak('visual-flow-1','Cefaleia desde hoje.'));
  await page.waitForFunction(()=>document.querySelectorAll('#r3Focus .r3-card').length>0);
  assert.ok(await page.locator('#r3Focus .r3-card').count()<=3,'at most three priority questions');
  assert.ok(await page.locator('#r3Ess').isVisible(),'essential pending items visible');

  await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
  await page.waitForFunction(()=>!document.getElementById('processBtn')?.disabled&&document.getElementById('recBtn')?.dataset.recordingState==='stopped');
  // The visible processing action in Radar 3.3 is the shell control (#nfProcess / #nfTopProcess); #processBtn is the retained legacy element.
  const processCta=page.locator('#nfTopProcess:visible,#nfProcess:visible,#processBtn:visible').first();
  await processCta.waitFor({state:'visible'});
  await page.waitForFunction(()=>{
    const el=[...document.querySelectorAll('#nfTopProcess,#nfProcess,#processBtn')].find(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden');
    if(!el)return false;const r=el.getBoundingClientRect(),c=window.__visualCta||(window.__visualCta={});
    const ok=r.top>=0&&r.bottom<=innerHeight&&!el.disabled;
    if(!ok||c.top!==r.top||c.bottom!==r.bottom){c.top=r.top;c.bottom=r.bottom;c.at=performance.now();return false}
    return performance.now()-c.at>=600;
  },null,{timeout:10000});
  assert.equal(await processCta.isVisible(),true,'Canonical Transcrever e estruturar action must be visible after finalization');
  assert.equal(await processCta.isEnabled(),true,'processing action enabled after finalization');

  await page.evaluate(()=>{
    window.__visualProcessing=false;
    new MutationObserver(records=>{
      if(document.body.dataset.nexaClinicalPhase==='processing'||records.some(r=>r.oldValue==='processing'))window.__visualProcessing=true;
    }).observe(document.body,{attributes:true,attributeFilter:['data-nexa-clinical-phase'],attributeOldValue:true});
  });
  await processCta.click();
  await page.waitForFunction(()=>window.__visualProcessing,null,{timeout:10000});
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
  await page.locator('#nexaFlowHistory').waitFor({state:'visible'});
  assert.equal(await page.locator('#nexaFlowHistory').isVisible(),true,'Existing structured review must remain the destination');
  // Review visibility follows an animated scroll; do not sample its first frame.
  await page.waitForFunction(()=>{
    const el=document.getElementById('nexaReviewHeader')||document.getElementById('nexaFlowHistory');
    if(!el)return false;const r=el.getBoundingClientRect();
    const c=window.__visualReview||(window.__visualReview={});
    if(!(r.bottom>0&&r.top<innerHeight)||c.top!==r.top||c.bottom!==r.bottom){c.top=r.top;c.bottom=r.bottom;c.at=performance.now();return false}
    return performance.now()-c.at>=600;
  },null,{timeout:10000});
  const reviewVisible=await page.evaluate(()=>{
    const el=document.getElementById('nexaReviewHeader')||document.getElementById('nexaFlowHistory'),r=el.getBoundingClientRect();
    return r.bottom>0&&r.top<innerHeight;
  });
  assert.equal(reviewVisible,true,'Structured completion must guide the viewport to review');

  await page.screenshot({path:path.join(root,'test-results',`radar-visual-flow-${viewport.width}.png`),fullPage:true});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(overflow<=1,`No horizontal overflow at ${viewport.width}px`);
  assert.deepEqual(errors,[],`No unhandled JavaScript errors at ${viewport.width}px`);
  console.log('Radar visual flow Chromium '+viewport.width+'px: PASS');
  await page.close();
}

async function webkitSmoke(browser,port,viewport){
  const page=await browser.newPage({viewport});await page.addInitScript(()=>{window.NEXA_MODO_CONSULTA=false}); /* Radar 3.3: código legado, fora da tela do médico */page.setDefaultTimeout(22000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
  await openNewCase(page);
  await page.locator('#nexaR3').waitFor({state:'attached'});
  assert.equal(await page.locator('#nfStart').evaluate(el=>el.tagName),'BUTTON');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(overflow<=1,`WebKit must not overflow at ${viewport.width}px`);
  assert.deepEqual(errors,[],`WebKit must have no unhandled errors at ${viewport.width}px`);
  console.log('Radar visual flow WebKit '+viewport.width+'px: PASS');
  await page.close();
}

(async()=>{
  const server=serve();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const port=server.address().port;
  let chromiumBrowser,webkitBrowser;
  try{
    chromiumBrowser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844}])await chromiumFlow(chromiumBrowser,port,viewport);
    await chromiumBrowser.close();chromiumBrowser=null;

    webkitBrowser=await webkit.launch({headless:true});
    for(const viewport of [{width:1280,height:900},{width:390,height:844}])await webkitSmoke(webkitBrowser,port,viewport);
  }finally{
    await chromiumBrowser?.close().catch(()=>{});
    await webkitBrowser?.close().catch(()=>{});
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
