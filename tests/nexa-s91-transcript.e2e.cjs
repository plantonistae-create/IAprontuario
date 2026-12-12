/* S9.1 - REAL-PAGE e2e (Chromium + WebKit; vault pilot via tests/helpers/pilot.cjs; fixtures stand in for Supabase/AI only; NO hosted call) of the physician's ORIGINAL and REVISED transcript preservation.
 * Proves: pilot ON sends x-nexa-capture-transcript (the fixture rejects any header outside the hosted Access-Control-Allow-Headers list, emulating the CORS preflight) -> transcript_final recorded in the LOCAL queue ->
 * explicit transcript corrections are separate versioned records linked by digest -> the reviewed version is recorded ONLY on the physician's "Salvar revisao" click -> encrypted export -> independent verify/import ->
 * the package carries original / revised / AI-output / physician-correction / final_reviewed(attested) / provenance separately; an un-clicked consultation stays present_unattested. Pilot OFF: no header, no capture, no panel.
 * EMULATED browsers + synthetic microphone. Usage: node tests/nexa-s91-transcript.e2e.cjs [chromium|webkit|both] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),os=require('os'),http=require('http'),path=require('path'),assert=require('node:assert/strict'),{execFileSync}=require('child_process'),{pathToFileURL}=require('url'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1',C='cccccccc-0000-4000-8000-0000000000c1';
/** S9.3: Playwright's page.waitForFunction does NOT await an async predicate (a returned Promise is truthy, so the wait resolves at once: verified on Playwright 1.62.1). Every wait whose condition needs IndexedDB/async reads polls from Node instead. */
const waitAsync=async(p,fn,arg,{timeout=30000}={})=>{const end=Date.now()+timeout;for(;;){if(await p.evaluate(fn,arg))return;if(Date.now()>end)throw new Error('waitAsync timeout after '+timeout+' ms: '+String(fn).slice(0,160));await new Promise(r=>setTimeout(r,100))}};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex'),TS=2000;   // test-only vault cadence (2 s) so an unfinished recording has a durable prefix quickly; the default 10 s is measured by tests/nexa-vault-timeslice.e2e.cjs
const NUM={};   // real numbers reported at the end
let tool,canonical;
function serve(opts={}){
  return new Promise(res=>{const baseline=opts.baseline?execFileSync('git',['show',opts.baseline+':index.html'],{cwd:root,maxBuffer:1<<28}).toString():null;
    const srv=http.createServer((req,rs)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){rs.writeHead(403).end();return}
      try{let body=file==='/index.html'&&baseline!==null?Buffer.from(baseline):fs.readFileSync(full);
        if(file==='/index.html')body=require('./helpers/pilot.cjs').apply(body.toString(),{mode:opts.pilot===false?'off':'on'}).replace('vaultTimesliceMs:10000','vaultTimesliceMs:'+(opts.timeslice||TS)).replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>');
        rs.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');rs.end(body)}catch{rs.writeHead(404).end()}});
    srv.listen(0,'127.0.0.1',()=>res({srv,port:srv.address().port}))});
}
async function launch(kind){
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext(kind==='webkit'?{viewport:{width:1280,height:900},acceptDownloads:true}:{viewport:{width:1440,height:1000},permissions:['microphone'],acceptDownloads:true});
  const mk=async(port,{needVault=true}={})=>{const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());p.__errors=[];p.on('pageerror',e=>p.__errors.push(e.message));p.__reqs=[];p.on('request',r=>p.__reqs.push(r.url().replace(/^http:\/\/127\.0\.0\.1:\d+/,'')));
    if(kind==='webkit')await p.addInitScript(syntheticMic);
    (async()=>{while(!p.isClosed()){await p.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await sleep(250)}})();
    await p.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.getElementById('nfStart'));return p};
  return{browser,ctx,mk};
}
const newCase=async p=>{if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId())};
const consent=p=>p.locator('#consent').evaluate(el=>{if(!el.checked){el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}});
const typeField=(p,key,v)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate((el,m)=>{el.value=m;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
const start=async p=>{await consent(p);await p.locator('#nfStart').click();await p.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'))};
const finishAndProcess=async p=>{await p.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();await p.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent||''));
  await p.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''))};
const waitLocal=(p,enc,mark)=>waitAsync(p,async([e,m])=>{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e);return !!r&&JSON.stringify(r.fields).includes(m)},[enc,mark],{timeout:30000});
const durable=async(p,owner,min)=>{const t0=Date.now();let n=0;while(Date.now()-t0<30000&&n<min){n=await p.evaluate(async o=>{const V=window.nexaAudioCheckpointP0,l=await V.listOwned(o);let m=0;for(const s of l){try{m=Math.max(m,(await V.recover({ownerId:o,encounterId:s.encounterId,sessionId:s.sessionId})).chunks)}catch{}}return m},owner);if(n<min)await sleep(400)}return n};
/** hashes read straight from the page's IndexedDB stores (independent of the export module) */
const sourceHashes=(p,owner)=>p.evaluate(async o=>{
  const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
  const rows=(await window.nexaEncounterAutosave18101.all()).filter(r=>r.owner_user_id===o);
  const db=await new Promise((ok,bad)=>{const r=indexedDB.open('nexa-audio-checkpoint-p0');r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
  const all=(st)=>new Promise((ok,bad)=>{const q=db.transaction(st,'readonly').objectStore(st).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});
  const sessions=(await all('sessions')).filter(s=>s.ownerId===o),chunks=await all('chunks');db.close();
  return{owner_ref:await sha(o),encounters:Object.fromEntries(rows.filter(r=>Object.values(r.fields||{}).some(v=>typeof v==='string'&&v.trim())||sessions.some(s=>s.encounterId===r.encounter_id)).map(r=>[r.encounter_id,{fields:r.fields,audio:Object.fromEntries(sessions.filter(s=>s.encounterId===r.encounter_id).map(s=>[s.sessionId,chunks.filter(c=>c.sessionId===s.sessionId).sort((a,b)=>a.seq-b.seq).map(c=>c.sha256)]))}]))}},owner)
  .then(s=>({owner_ref:s.owner_ref,encounters:Object.fromEntries(Object.entries(s.encounters).map(([e,v])=>[e,{fields_sha256:sha(canonical(v.fields)),audio:v.audio}]))}));
async function uiExport(p,pub,dir,{audio=true}={}){
  await p.evaluate(()=>{window.__fetches=[];if(!window.__fetchWrapped){window.__fetchWrapped=true;const f=window.fetch;window.fetch=function(...a){try{window.__fetches.push(String(a[0]?.url||a[0]).replace(/^https?:\/\/[^/]+/,'').slice(0,80)+(/nexa-local-export-s90/.test(new Error().stack||'')?' <FROM-EXPORT-MODULE>':''))}catch{}return f.apply(this,a)}}});
  const reqs0=p.__reqs.length,btn=p.locator('#nexaLocalExportBtn');if(!(await p.locator('#nexaExportPub').isVisible().catch(()=>false)))await btn.click();await p.locator('#nexaExportPub').fill(pub);await p.locator('#nexaExportAudio').setChecked(audio);   // S9.2: audio is opt-in, set it explicitly
  const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('#nexaExportGo').click()]);const file=path.join(dir,dl.suggestedFilename());await dl.saveAs(file);
  await p.waitForFunction(()=>/Arquivo gerado/.test(document.getElementById('nexaExportMsg')?.textContent||''));
  const msg=await p.locator('#nexaExportMsg').innerText(),fetches=await p.evaluate(()=>window.__fetches);
  assert.equal(p.__reqs.length,reqs0,'the export action must make NO network request (page requests: '+p.__reqs.slice(reqs0).join(',')+')');assert.deepEqual(fetches.filter(u=>/FROM-EXPORT-MODULE/.test(u)||!/consultation_history|rest\/v1|\/rpc\/|functions\/v1\/(realtime-radar|process-consultation|realtime-call|clinical-assistant)/.test(u)),[],'the export action must make NO fetch call of its own (page autosave traffic aside: '+fetches.join(',')+')');NUM.fetchUrlsDuringExport=(NUM.fetchUrlsDuringExport||[]).concat(fetches);
  return{file,msg,name:dl.suggestedFilename()};
}
const toConsult=async p=>{for(let t=0;t<30;t++){await p.locator('#resetBtn').evaluate(el=>el.click());if(await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult')};
const verify=(file,kf)=>tool.verifyBuffer(fs.readFileSync(file),{keyFile:kf});

const FIXTURE_TRANSCRIPT='Paciente refere cefaleia desde hoje, início súbito, nega febre. (transcrição sintética)';
const sha256=s=>crypto.createHash('sha256').update(s).digest('hex');
const events=(p,o)=>p.evaluate(async o=>window.nexaCaptureV516.events(o),o);
const waitKind=async(p,o,enc,kind,n=1)=>{const t0=Date.now();while(Date.now()-t0<30000){const e=(await events(p,o)).filter(x=>x.encounterId===enc&&x.kind===kind);if(e.length>=n)return e;await sleep(300)}throw new Error('timeout waiting for '+kind+' x'+n)};
const lastCall=p=>p.evaluate(()=>window.__qa.processCalls.at(-1));
async function run(kind){
  const {srv,port}=await serve();const {browser,mk}=await launch(kind);const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexa-s91-e2e-'));const k=tool.keygen(),kf=path.join(dir,'owner.key');tool.writePrivateKeyFile(kf,k.privateJson);
  const out=path.join(dir,'imported'),N=NUM[kind]={};
  try{
    let p=await mk(port);await newCase(p);await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl'),null,{timeout:30000});
    // ---------- visit 1: process, correct the transcript twice, edit a field, DO NOT review yet
    await start(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());await sleep(2500);await finishAndProcess(p);
    const c1=await lastCall(p);assert.equal(c1.captureHeader,true,kind+': pilot ON sends the opt-in header');assert.deepEqual(c1.headers.filter(h=>!['authorization','apikey','x-nexa-encounter-id'].includes(h)),['x-nexa-capture-transcript'],kind+': only the allow-listed header was added');
    const fin=await waitKind(p,A,E1,'transcript_final');assert.equal(fin.length,1);assert.equal(fin[0].payload.text,FIXTURE_TRANSCRIPT);assert.equal(fin[0].payload.source,'server_transcription');assert.equal(fin[0].payload.training_label,false);assert.equal(fin[0].payload.text_digest,sha256(FIXTURE_TRANSCRIPT));
    const prov=await waitKind(p,A,E1,'provenance');assert.equal(prov[0].payload.model,'synthetic');assert.equal(prov[0].payload.provider,'test');assert.equal(prov[0].payload.pipeline_version,'unreported','model/pipeline names only when present in the response');assert.equal(prov[0].payload.app_version,'3.7.1-nonintrusive-status');assert.equal(prov[0].payload.transcript_returned,true);
    // explicit transcript corrections (separate versioned records)
    await p.evaluate(()=>{document.getElementById('nexaTranscriptPanel').open=true});await p.locator('#nexaTranscriptEdit').click();
    const T1=FIXTURE_TRANSCRIPT+' REV1',T2=FIXTURE_TRANSCRIPT+' REV2';
    await p.locator('#nexaTranscriptText').fill(T1);await p.locator('#nexaTranscriptSave').click();await waitKind(p,A,E1,'transcript_corrected',1);
    await p.locator('#nexaTranscriptEdit').click();await p.locator('#nexaTranscriptText').fill(T2);await p.locator('#nexaTranscriptSave').click();const corr=await waitKind(p,A,E1,'transcript_corrected',2);
    assert.equal(corr[0].payload.base_digest,sha256(FIXTURE_TRANSCRIPT));assert.equal(corr[0].payload.version,1);assert.equal(corr[1].payload.version,2);assert.equal(corr[1].payload.previous_digest,corr[0].payload.corrected_digest);assert.equal(corr[1].payload.base_digest,sha256(FIXTURE_TRANSCRIPT),kind+': every revision names the original');assert.equal((await events(p,A)).filter(x=>x.encounterId===E1&&x.kind==='transcript_final').length,1,'the original is never rewritten');
    const MK='SINT-S91-'+Date.now();await typeField(p,'exame_fisico','Exame '+MK);await waitLocal(p,E1,MK);await sleep(2500);
    assert.equal((await events(p,A)).filter(x=>x.encounterId===E1&&x.payload.physician_review===true).length,0,kind+': NOTHING is marked reviewed automatically (edit + autosave + transcript corrections happened)');
    // ---------- the explicit physician action
    await p.locator('#updateHistoryBtn').evaluate(el=>el.click());
    const rev=await (async()=>{const t0=Date.now();while(Date.now()-t0<30000){const e=(await events(p,A)).filter(x=>x.encounterId===E1&&x.payload.physician_review===true);if(e.length)return e;await sleep(300)}return[]})();
    assert.equal(rev.length,1,kind+': exactly one review record after one click');assert.equal(rev[0].payload.explicit_action,'salvar_revisao');assert.ok(JSON.stringify(rev[0].payload.fields).includes(MK));
    // ---------- visit 2: processed, never reviewed
    await toConsult(p);await start(p);const E2=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());assert.notEqual(E1,E2);await sleep(2500);await finishAndProcess(p);await waitKind(p,A,E2,'transcript_final');await sleep(1500);
    assert.equal((await events(p,A)).filter(x=>x.encounterId===E2&&x.payload.physician_review===true).length,0,kind+': visit 2 never clicked review -> no review record');
    await waitAsync(p,async o=>(await window.nexaAudioCheckpointP0.listOwned(o)).every(s=>s.finalized),A,{timeout:30000});await toConsult(p);await sleep(5000);   // let the page's own post-save traffic (history/audit hooks of Salvar revisao) settle before the export's no-network assertion window
    // ---------- export -> independent verify/import
    const x=await uiExport(p,k.publicKey,dir);const v=verify(x.file,kf);assert.equal(v.integrity,'ok',JSON.stringify(v.errors));
    const body=JSON.parse(tool.decrypt(fs.readFileSync(x.file),{keyFile:kf}).plain[0]);const r1=body.records.find(r=>r.encounter_id===E1),r2=body.records.find(r=>r.encounter_id===E2);
    assert.equal(r1.transcript.original.status,'present');assert.equal(r1.transcript.original.text,FIXTURE_TRANSCRIPT);assert.equal(r1.transcript.original.text_digest,sha256(FIXTURE_TRANSCRIPT));
    assert.equal(r1.transcript.revised.status,'present');assert.equal(r1.transcript.revised.versions.length,2);assert.equal(r1.transcript.revised.latest_text,T2);assert.equal(r1.transcript.revised.versions[0].payload.text,T1,'older revision kept, not overwritten');
    assert.equal(r1.ai_output_original.status,'present');assert.equal(r1.physician_correction.status,'present');assert.ok(r1.physician_correction.changed_keys.includes('exame_fisico'),'AI original vs physician correction are separate and diffed');assert.ok(!JSON.stringify(r1.ai_output_original.fields).includes(MK),'AI output does not contain the physician text');
    assert.equal(r1.final_reviewed.status,'attested_by_physician_action');assert.equal(r1.final_reviewed.review_count,1);assert.ok(r1.final_reviewed.latest_reviewed_at);
    assert.equal(r1.provenance.app_version,'3.7.1-nonintrusive-status');assert.equal(r1.provenance.provenance_events[0].payload.model,'synthetic');assert.equal(r1.provenance.model_version,'unreported');
    assert.equal(r2.transcript.original.status,'present');assert.equal(r2.transcript.revised.status,'none_recorded');assert.equal(r2.final_reviewed.status,'present_unattested',kind+': an unclicked consultation is NOT attested');
    assert.equal(r1.trainingAuthorized,false);
    const imp=tool.importPackage(fs.readFileSync(x.file),{keyFile:kf},out,{syntheticLab:true});assert.equal(imp.status,'imported');
    N.records=body.records.length;N.revisions=r1.transcript.revised.versions.length;N.finalReviewed=[r1.final_reviewed.status,r2.final_reviewed.status];N.integrity=v.integrity;
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],kind+': page errors');
    console.log('PASS',kind,JSON.stringify(N));
  }finally{await browser.close().catch(()=>{});srv.close();fs.rmSync(dir,{recursive:true,force:true})}
}
/** pilot OFF: no opt-in header, nothing captured, no transcript panel, no export button; request headers are exactly the previous ones */
async function offCheck(kind){
  const {srv,port}=await serve({pilot:false,timeslice:10000});const {browser,mk}=await launch(kind);
  try{const p=await mk(port);await newCase(p);await start(p);await sleep(1500);await finishAndProcess(p);await sleep(1500);
    const c=await lastCall(p);assert.equal(c.captureHeader,false,kind+': pilot OFF sends NO opt-in header');assert.deepEqual(c.headers.filter(h=>!['authorization','apikey'].includes(h)),[],kind+': request headers identical to the previous page');
    const info=await p.evaluate(()=>({panel:document.querySelectorAll('#nexaTranscriptPanel').length,btn:document.querySelectorAll('#nexaLocalExportBtn').length,cap:window.nexaCaptureV516.configured(),only:window.nexaCaptureV516.localOnlyActive()}));
    assert.deepEqual([info.panel,info.btn,info.cap,info.only],[0,0,false,false]);
    assert.equal(await p.evaluate(async()=>(await window.nexaCaptureV516.pending()).length),0,kind+': nothing queued');
    await p.locator('#updateHistoryBtn').evaluate(el=>el.click());await sleep(1500);assert.equal(await p.evaluate(async()=>(await window.nexaCaptureV516.pending()).length),0,kind+': Salvar revisão records nothing outside the pilot');
    console.log('PASS',kind,'pilot OFF: no header, no capture, no panel');
  }finally{await browser.close().catch(()=>{});srv.close()}
}
(async()=>{
  const tp=await import(pathToFileURL(path.join(root,'scripts/nexa-export-tool.mjs')).href);tool=tp;
  try{for(const k of ['chromium','webkit'].filter(k=>which==='both'||which===k)){await run(k);await offCheck(k)}console.log('S91_TRANSCRIPT_E2E_PASS (emulated; not Safari-app/iOS/Android evidence)',JSON.stringify(NUM))}
  catch(e){console.error('S91_TRANSCRIPT_E2E_FAIL',e&&e.stack||e);process.exitCode=1}
})();
