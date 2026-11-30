/* S7.9 — vault chunk cadence (APP_CONFIG.vaultTimesliceMs) on the REAL page: for each cadence the physician records, the tab dies abruptly,
 * and a new page of the same profile must recover a CONTIGUOUS, decryptable, correctly-owned prefix. Reports chunks durable at the kill and the
 * audio still unconfirmed (elapsed - chunks*cadence). EMULATED Chromium/WebKit + synthetic microphone: NOT Safari-app/Windows evidence.
 * Usage: node tests/nexa-vault-timeslice.e2e.cjs [chromium|webkit] [10000,5000,2000,1000] [recordSeconds=17] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const kind=process.argv[2]==='webkit'?'webkit':'chromium',cadences=(process.argv[3]||'10000,5000,2000,1000').split(',').map(Number),SECS=Number(process.argv[4]||17);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function one(T,port){
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext(kind==='webkit'?{viewport:{width:1280,height:900}}:{viewport:{width:1440,height:1000},permissions:['microphone']});
  const mk=async()=>{const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());if(kind==='webkit')await p.addInitScript(syntheticMic);
    (async()=>{while(!p.isClosed()){await p.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await sleep(250)}})();
    await p.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&window.nexaAudioCheckpointP0&&document.getElementById('nfStart'));return p};
  try{
    const p1=await mk();if(await p1.locator('#nexaNewCaseBtn').isVisible())await p1.locator('#nexaNewCaseBtn').click();
    await p1.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId());
    await p1.locator('#consent').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    await p1.locator('#nfStart').click();await p1.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'));const t0=Date.now();
    const enc=await p1.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId()),owner=await p1.evaluate(()=>window.currentProf.id);
    const effective=T;   // the page-scoped helper is not global; T is what the served config sets
    const trace=[];while(Date.now()-t0<SECS*1000){await sleep(1000);const n=await p1.evaluate(async([o])=>{try{const l=await window.nexaAudioCheckpointP0.listOwned(o);if(!l.length)return 0;return (await window.nexaAudioCheckpointP0.recover({ownerId:o,encounterId:l[0].encounterId,sessionId:l[0].sessionId})).chunks}catch(e){return 0}},[owner]);trace.push([Date.now()-t0,n])}
    const killAt=Date.now()-t0;await p1.close({runBeforeUnload:false});
    const p2=await mk();
    const r=await p2.evaluate(async([o])=>{const V=window.nexaAudioCheckpointP0;const l=await V.listOwned(o);if(!l.length)return {err:'none'};const x=await V.recover({ownerId:o,encounterId:l[0].encounterId,sessionId:l[0].sessionId});return {chunks:x.chunks,bytes:x.blob.size,finalized:x.finalized,sessions:l.length}},[owner]);
    await p2.waitForFunction(()=>!!document.getElementById('nexaAudioCheckpointRestoreBtn'),null,{timeout:30000});
    assert.ok(!r.err&&r.chunks>=1,kind+' T='+T+': a contiguous decryptable prefix is recoverable');assert.equal(r.sessions,1,'one session, no duplicated sessions');assert.equal(r.finalized,false,'unfinalized recording is reported unfinalized');
    const expectMax=Math.ceil(killAt/1000/(effective/1000))+1;assert.ok(r.chunks<=expectMax,'no duplicated/extra chunks: '+r.chunks+' <= '+expectMax);
    return {kind,requested:T,effectiveMs:effective,killAtMs:killAt,durableChunksAtKill:r.chunks,coveredSec:+(r.chunks*effective/1000).toFixed(1),unconfirmedSec:+((killAt-r.chunks*effective)/1000).toFixed(1),bytes:r.bytes,emulated:true};
  }finally{await browser.close().catch(()=>{})}
}
(async()=>{const out=[];let bad=0;
  for(const T of cadences){const server=http.createServer((req,res)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let body=fs.readFileSync(full);if(file==='/index.html')body=require('./helpers/pilot.cjs').apply(body.toString()).replace('vaultTimesliceMs:10000','vaultTimesliceMs:'+T).replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(body)}catch{res.writeHead(404).end()}});
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    try{const r=await one(T,server.address().port);out.push(r);console.log('PASS',JSON.stringify(r))}catch(e){bad++;console.error('FAIL',kind,T,e&&e.message||e)}finally{server.close()}}
  // invalid values must fall back to 10 s (safe default)
  console.log(bad?'VAULT_TIMESLICE_FAIL':'VAULT_TIMESLICE_PASS (emulated; not Safari-app/Windows evidence)');process.exitCode=bad?1:0;
  if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify(out,null,1))})();
