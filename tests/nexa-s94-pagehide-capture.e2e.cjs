// S9.4 — pagehide/hidden edit capture: an edit followed IMMEDIATELY by visibilitychange(hidden) is captured as physician_edit (trigger=hidden, server_confirmed=false) without waiting for the server ack; no duplicate afterwards.
// (derived from) V5.19 MAIN-TREE VARIANT of the ten-visits test: runs on main + incremental patches (no Draft, no Gate C containment). Mode via argv[4]: default (flag OFF = production) | enforce (assistAuthority=true + synthetic issuer).
// V5.18: ten (configurable) CONSECUTIVE synthetic consultations on the REAL page (fixtures stand in for Supabase/AI only), in Chromium and WebKit.
// Proves per-visit separation (no carry-over in form, Radar, recorder, processed meta), unique encounter identities, a server-side history with exactly one row per
// visit containing ONLY its own marker, local records synced without conflicts, and that Gate C containment holds (no audit submission leaves the browser).
// V5.23 capture inventory: two consecutive visits on the real page; every preserved record kind, original-vs-corrected separation and per-visit chain isolation. Usage: node tests/nexa-capture-inventory.e2e.cjs [chromium|webkit|both]
const {novoAtendimento}=require('./helpers/start-visit.cjs');
const {chromium,webkit}=require('playwright');
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const which=process.argv[2]||'both';   // nohdr: tree WITHOUT the incremental patches (plain main)
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const KEYS=['queixa_principal','hda','antecedentes','alergias','comorbidades','medicacoes','exame_fisico','sinais_vitais','hipotese_diagnostica','conduta'];
const watchdog=setTimeout(()=>{console.error('ten-visits exceeded 900 s');process.exit(1)},900000);watchdog.unref();
// WebKit has no fake capture device: the DEVICE is replaced by a WebAudio oscillator stream; MediaRecorder, IndexedDB, WebCrypto and the page code are real.
const syntheticMic=()=>{const fake=async()=>{const c=new (window.AudioContext||window.webkitAudioContext)();(window.__ctxs=window.__ctxs||[]).push(c);c.resume().catch(()=>{});const o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream};try{Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}try{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}};

const INMEM=`window.__chain={};window.__capLog=[];window.__capTransport={
 append:async(e,k,p,s)=>{const c=(window.__chain[e]=window.__chain[e]||[]);const next=c.length+1;
   if(s!==next){return{appended:false,reason:'SEQUENCE_CONFLICT',next_seq:next}}
   const r={seq:s,kind:k,payload:JSON.parse(JSON.stringify(p)),record_digest:'d'+e.slice(0,6)+s,at:Date.now()};c.push(r);window.__capLog.push(k);return{appended:true,seq:s,record_digest:r.record_digest}},
 readChain:async e=>JSON.parse(JSON.stringify(window.__chain[e]||[])),verifyChain:async e=>({valid:true,records:(window.__chain[e]||[]).length})}`;
async function run(kind,viewport,port){
  const launcher=kind==='webkit'?webkit:chromium;
  const browser=await launcher.launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const label=kind+' '+viewport.width+'px';
  try{
    const page=await browser.newPage(kind==='webkit'?{viewport}:{viewport,permissions:['microphone']});page.setDefaultTimeout(30000);page.on('dialog',d=>d.accept());
    if(kind==='webkit')await page.addInitScript(syntheticMic);
    (async()=>{while(!page.isClosed()){await page.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await sleep(250)}})();
    await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&window.nexaCaptureV516&&document.getElementById('nfStart'));
    await novoAtendimento(page);
    await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId());
    await page.evaluate(INMEM+';window.nexaCaptureV516.configure({transport:window.__capTransport,owner:()=>window.currentProf.id})');
    const mark='SINT-PH-'+Date.now().toString(36);
    await page.locator('#consent').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    await page.locator('#nfStart').click();await page.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'));
    const enc=await page.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await sleep(1300);await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
    await page.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent||''));
    await page.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();
    await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
    await page.waitForFunction(async id=>{
      const a=window.nexaEncounterAutosave18101,cap=window.nexaCaptureV516,rec=await a.get(id),digest=await cap.digestFields(collect());
      return rec?.sync_state==='synced'&&await cap.digestFields(rec.fields)===await cap.digestFields(a.collectFields())&&
        nexaCaptureLast.get(id)===digest&&!(await window.nexaCaptureV516.pending()).some(e=>e.encounterId===id);
    },enc,{timeout:15000});   // structuring autosave and capture have settled
    // Edit and, in the SAME task, hide the page (tab switch / mobile app switch). The server-confirmed path needs >=350 ms debounce + a network round-trip.
    const out=await page.evaluate(async m=>{
      window.__syncedAt=null;window.__editAckCaptured=false;
      const original=nexaCaptureFields;
      nexaCaptureFields=async function(kind,fields,trigger){
        const result=await original(kind,fields,trigger);
        if(kind==='physician_edit'&&!trigger&&JSON.stringify(fields).includes(m))window.__editAckCaptured=true;
        return result;
      };
      addEventListener('nexa:encounter-synced',()=>{window.__syncedAt=window.__syncedAt||performance.now()},{once:true});
      const el=document.querySelector('.field[data-key="exame_fisico"] textarea');el.value='Exame '+m;el.dispatchEvent(new Event('input',{bubbles:true}));
      const t0=performance.now();Object.defineProperty(document,'hidden',{value:true,configurable:true});Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));
      return{t0}},mark);
    await page.waitForFunction(([id,m])=>(window.__chain[id]||[]).some(r=>r.kind==='physician_edit'&&JSON.stringify(r.payload).includes(m)),[enc,mark],{timeout:5000});
    const st=await page.evaluate(([id,m])=>{const r=(window.__chain[id]||[]).find(x=>x.kind==='physician_edit'&&JSON.stringify(x.payload).includes(m));return{trigger:r.payload.trigger,confirmed:r.payload.server_confirmed,syncedYet:window.__syncedAt!==null,digestOk:/^[0-9a-f]{64}$/.test(r.payload.after_digest),n:(window.__chain[id]||[]).filter(x=>x.kind==='physician_edit'&&JSON.stringify(x.payload).includes(m)).length}},[enc,mark]);
    assert.equal(st.trigger,'hidden');assert.equal(st.confirmed,false);assert.ok(st.digestOk);
    await page.waitForFunction(async ([id,m])=>{
      const rec=await window.nexaEncounterAutosave18101.get(id);
      return window.__editAckCaptured&&rec?.sync_state==='synced'&&rec.fields?.exame_fisico?.includes(m)&&
        !(await window.nexaCaptureV516.pending()).some(e=>e.encounterId===id);
    },[enc,mark],{timeout:15000});   // later server-confirmed capture and queue drain
    const n2=await page.evaluate(([id,m])=>(window.__chain[id]||[]).filter(x=>x.kind==='physician_edit'&&JSON.stringify(x.payload).includes(m)).length,[enc,mark]);
    assert.equal(n2,1,label+': exactly one physician_edit for that content (hidden capture not duplicated by the later server ack)');
    console.log('PAGEHIDE_CAPTURE '+label+': PASS (captured on hidden before any server ack: '+(!st.syncedYet)+', events '+n2+')');
    const real=await page.evaluate(()=>0);
  }finally{await browser.close()}
}
(async()=>{
  const server=http.createServer((req,res)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let body=fs.readFileSync(full);if(file==='/index.html')body=require('./helpers/pilot.cjs').apply(body.toString()).replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(body)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  try{if(which!=='webkit')await run('chromium',{width:1440,height:1000},port);if(which!=='chromium')await run('webkit',{width:1280,height:900},port);console.log('S94_PAGEHIDE_CAPTURE_PASS (in-page chain transport; the server-side chain is covered by the PG16 test)')}catch(e){console.error('CAPTURE_INVENTORY_FAIL',e&&e.stack||e);process.exitCode=1}finally{server.close()}
})();
