/* S9.0 — REAL-PAGE e2e of the encrypted local export (Chromium + WebKit, synthetic microphone, vault pilot enabled through tests/helpers/pilot.cjs, fixtures stand in for Supabase/AI only; no hosted call).
 * Flow: fictitious consultation -> audio preserved in the vault -> fields saved locally -> physician clicks "Exportar cópia cifrada" -> .nexa-export downloaded -> INDEPENDENT Node verify/import ->
 * hash comparison against hashes read straight from the page's IndexedDB stores. Also: export during an unfinished recording (partial prefix, flagged incomplete), a second consecutive consultation,
 * two owners (A cannot export B), reload before export, pilot OFF = no button and the same network traffic as the previous page, export itself makes no network request.
 * EMULATED browsers + synthetic microphone: not evidence for Safari-app / iOS / Android. Usage: node tests/nexa-local-export.e2e.cjs [chromium|webkit|both] */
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
  const reqs0=p.__reqs.length,btn=p.locator('#nexaLocalExportBtn');if(!(await p.locator('#nexaExportPub').isVisible().catch(()=>false)))await btn.click();await p.locator('#nexaExportPub').fill(pub);await p.locator('#nexaExportAudio').setChecked(audio);
  const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('#nexaExportGo').click()]);const file=path.join(dir,dl.suggestedFilename());await dl.saveAs(file);
  await p.waitForFunction(()=>/Arquivo gerado/.test(document.getElementById('nexaExportMsg')?.textContent||''));
  const msg=await p.locator('#nexaExportMsg').innerText(),fetches=await p.evaluate(()=>window.__fetches);
  assert.equal(p.__reqs.length,reqs0,'the export action must make NO network request (page requests: '+p.__reqs.slice(reqs0).join(',')+')');assert.deepEqual(fetches.filter(u=>/FROM-EXPORT-MODULE/.test(u)||!/consultation_history|rest\/v1|\/rpc\/|functions\/v1\/(realtime-radar|process-consultation|realtime-call|clinical-assistant|submit-audit-case)/.test(u)),[],'the export action must make NO fetch call of its own (page autosave traffic aside: '+fetches.join(',')+')');NUM.fetchUrlsDuringExport=(NUM.fetchUrlsDuringExport||[]).concat(fetches);
  return{file,msg,name:dl.suggestedFilename()};
}
const toConsult=async p=>{for(let t=0;t<30;t++){await p.locator('#resetBtn').evaluate(el=>el.click());if(await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult')};
const verify=(file,kf)=>tool.verifyBuffer(fs.readFileSync(file),{keyFile:kf});

async function run(kind){
  const {srv,port}=await serve();const {browser,mk}=await launch(kind);const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexa-s90-e2e-'));const k=tool.keygen(),kf=path.join(dir,'owner.key');tool.writePrivateKeyFile(kf,k.privateJson);
  const out=path.join(dir,'imported'),N=NUM[kind]={};
  try{
    let p=await mk(port);await newCase(p);
    await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl'),null,{timeout:30000});
    // ---------- consultation 1: full flow
    const M1='SINT-EXP-01-'+Date.now();await start(p);await typeField(p,'sinais_vitais','PA 120x80 '+M1);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await sleep(3000);   // > 1 vault timeslice while recording
    // ---------- export WHILE the recording is unfinished
    N.partialDurableChunks=await durable(p,A,1);assert.ok(N.partialDurableChunks>=1,kind+': a durable prefix exists mid-recording');
    await waitLocal(p,E1,M1);
    const src0=await sourceHashes(p,A);const x0=await uiExport(p,k.publicKey,dir);const v0=verify(x0.file,kf);
    assert.equal(v0.integrity,'ok',JSON.stringify(v0.errors));assert.equal(v0.completeness,'incomplete');
    const a0=v0.audio.find(a=>a.encounter===E1.slice(0,8));assert.ok(a0&&a0.status==='partial'&&a0.finalized===false&&a0.included_chunks>=1,kind+': unfinished recording exported as a flagged PARTIAL prefix '+JSON.stringify(a0));
    assert.ok(v0.incomplete.some(x=>x.item.startsWith('audio.session:')&&x.status==='partial'));assert.match(x0.msg,/INCOMPLETO/);assert.match(x0.msg,/NÃO é um backup aprovado/);
    N.partialExportChunks=a0.included_chunks;N.partialExportIncompleteItems=v0.incomplete.length;
    // ---------- finish, process, edit, then reload BEFORE exporting
    await finishAndProcess(p);const M1b='SINT-EXP-01b-'+Date.now();await typeField(p,'exame_fisico','Exame '+M1b);await waitLocal(p,E1,M1b);
    await waitAsync(p,async o=>(await window.nexaAudioCheckpointP0.listOwned(o)).every(s=>s.finalized),A,{timeout:30000});await sleep(1500);
    p.close({runBeforeUnload:false}).catch(()=>{});p=await mk(port);await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl')&&!!document.getElementById('nexaLocalExportBtn'),null,{timeout:30000});   // reload = a NEW page of the same profile
    const src1=await sourceHashes(p,A);const x1=await uiExport(p,k.publicKey,dir);const v1=verify(x1.file,kf);
    assert.equal(v1.integrity,'ok',JSON.stringify(v1.errors));const a1=v1.audio.find(a=>a.encounter===E1.slice(0,8));assert.ok(a1&&a1.status==='present'&&a1.finalized===true,kind+': finalized audio present after reload '+JSON.stringify(a1));
    N.fullConsultChunks=a1.included_chunks;N.exportBytes=fs.statSync(x1.file).size;
    const body=JSON.parse(tool.decrypt(fs.readFileSync(x1.file),{keyFile:kf}).plain[0]);const r1=body.records.find(r=>r.encounter_id===E1);
    N.sections=Object.fromEntries([['transcript.original',r1.transcript.original.status],['transcript.provisional',r1.transcript.provisional.status],['ai_output_original',r1.ai_output_original.status],['physician_correction',r1.physician_correction.status],['radar.snapshot',r1.radar.snapshot.status],['radar.events',r1.radar.events.status],['final_reviewed',r1.final_reviewed.status],['physician_edit_events',r1.change_history.physician_edit_events.status],['audio',r1.audio.status]]);
    assert.ok(JSON.stringify(r1.structured_fields.fields_all).includes(M1b),kind+': the physician\'s post-structuring edit is in the export');assert.equal(r1.trainingAuthorized,false);assert.equal(r1.trainingEligibility.status,'not_assessed');
    assert.equal(r1.ai_output_original.status,'present');assert.equal(r1.provenance.app_version,'3.7.1-nonintrusive-status');assert.equal(r1.provenance.vault_timeslice_ms,TS);
    // independent import + hash comparison
    const imp=tool.importPackage(fs.readFileSync(x1.file),{keyFile:kf},out,{syntheticLab:true});assert.equal(imp.status,'imported');
    const cmp=tool.compareImport(out,src1);assert.equal(cmp.ok,true,JSON.stringify(cmp));assert.equal(cmp.results.find(r=>r.encounter===E1.slice(0,8)).fields,'MATCH_LATEST');
    assert.deepEqual(Object.values(cmp.results.find(r=>r.encounter===E1.slice(0,8)).audio),['MATCH']);
    // assembled audio is byte-identical to the vault's own recovery of the same session
    const sid=Object.keys(src1.encounters[E1].audio)[0],assembled=fs.readFileSync(path.join(imp.root,'audio',sid+'.webm'));
    const vaultBytes=Buffer.from(await p.evaluate(async([o,e,s])=>{const b=(await window.nexaAudioCheckpointP0.recover({ownerId:o,encounterId:e,sessionId:s})).blob;return Array.from(new Uint8Array(await b.arrayBuffer()))},[A,E1,sid]));
    assert.ok(assembled.equals(vaultBytes),kind+': imported audio == vault recovery, byte for byte ('+assembled.length+' bytes)');N.audioBytes=assembled.length;
    assert.equal(tool.importPackage(fs.readFileSync(x1.file),{keyFile:kf},out,{syntheticLab:true}).status,'already_imported');
    // ---------- consultation 2, consecutively
    await p.locator('#resetBtn').evaluate(el=>el.click());await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:30000}).catch(async()=>{for(let t=0;t<30;t++){await p.locator('#resetBtn').evaluate(el=>el.click());if(await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}});
    const E2=await p.evaluate(()=>{window.nexaEncounterAutosave18101.currentEncounterId();return window.nexaEncounterAutosave18101.currentEncounterId()});
    const M2='SINT-EXP-02-'+Date.now();await start(p);await typeField(p,'sinais_vitais','PA 110x70 '+M2);const E2b=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());assert.notEqual(E2b,E1,kind+': second consultation has its own encounter');
    await sleep(1500);await finishAndProcess(p);await typeField(p,'exame_fisico','Exame '+M2);await waitLocal(p,E2b,M2);await waitAsync(p,async o=>(await window.nexaAudioCheckpointP0.listOwned(o)).every(s=>s.finalized),A,{timeout:30000});await sleep(1200);
    await toConsult(p);   // the export control lives with the pilot control on the home/consult screen
    const src2=await sourceHashes(p,A);const x2=await uiExport(p,k.publicKey,dir);const v2=verify(x2.file,kf);assert.equal(v2.integrity,'ok',JSON.stringify(v2.errors));assert.equal(v2.counts.encounters,2);
    const body2=JSON.parse(tool.decrypt(fs.readFileSync(x2.file),{keyFile:kf}).plain[0]);assert.ok(JSON.stringify(body2.records.find(r=>r.encounter_id===E1)).includes(M1)&&!JSON.stringify(body2.records.find(r=>r.encounter_id===E1)).includes(M2),'no cross-contamination E1/E2');assert.ok(!JSON.stringify(body2.records.find(r=>r.encounter_id===E2b)).includes(M1));
    const imp2=tool.importPackage(fs.readFileSync(x2.file),{keyFile:kf},out,{syntheticLab:true});assert.equal(imp2.new_records,1,'E1 unchanged -> only E2 is a new record');assert.ok(imp2.existing_chunks>=1,'E1 chunks already present: not duplicated');
    assert.equal(tool.compareImport(out,src2).ok,true);N.secondExportEncounters=v2.counts.encounters;N.secondImportNewRecords=imp2.new_records;N.secondImportNewChunks=imp2.new_chunks;N.secondImportExistingChunks=imp2.existing_chunks;
    // ---------- two owners
    const objsBefore=fs.readdirSync(out).length;
    await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(1500);
    const rejectA=await p.evaluate(async([a,pub])=>{try{await window.nexaLocalExportS90.build({ownerId:a,recipientPublicKey:pub});return'NOT_REJECTED'}catch(e){return e.code}},[A,k.publicKey]);assert.equal(rejectA,'EXPORT_OWNER_NOT_SIGNED_IN',kind+': B signed in cannot export A');
    await p.waitForFunction(()=>!!document.getElementById('nexaLocalExportBtn'),null,{timeout:20000}).catch(()=>{});
    assert.equal(await p.locator('#nexaLocalExportBtn').count(),1,kind+': owner B is eligible for this synthetic test');
    {
      await newCase(p);const MB='SINT-EXP-B-'+Date.now();await typeField(p,'hda','HDA '+MB);const EB=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());await waitLocal(p,EB,MB);
      await waitAsync(p,async([e,m,b])=>{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e&&x.owner_user_id===b);return !!r&&JSON.stringify(r.fields).includes(m)},[EB,MB,B],{timeout:30000});await sleep(1500);   // S9.2: the owner-B draft must be durable under B before exporting (autosave debounce)
      await p.locator('#nexaLocalExportBtn').click();
      await p.locator('#nexaExportPub').waitFor({state:'visible'});
      assert.equal(await p.locator('#nexaExportPub').inputValue(),'',kind+': the previous owner recovery key must never be prefilled');
      assert.equal(await p.locator('#nexaExportAudio').isChecked(),false,kind+': audio is opt-in');
      N.ownerRecoveryKeySeparated=true;
      const xb=await uiExport(p,k.publicKey,dir);const bb=JSON.parse(tool.decrypt(fs.readFileSync(xb.file),{keyFile:kf}).plain[0]);const txt=JSON.stringify(bb);
      assert.ok(txt.includes(MB)&&!txt.includes(M1)&&!txt.includes(M2),kind+': B\'s export holds only B\'s data');assert.ok(bb.records.every(r=>r.owner_id===B));assert.equal(bb.manifest.audio.length,0);
      const impB=tool.importPackage(fs.readFileSync(xb.file),{keyFile:kf},out,{syntheticLab:true});assert.notEqual(impB.root,imp.root);N.ownerBExportEncounters=bb.records.length}
    // a non-pilot user: the button disappears
    await p.evaluate(c=>window.__qa.switchUser(c),C);await p.waitForFunction(c=>window.currentProf?.id===c,C);await sleep(1500);
    assert.equal(await p.locator('#nexaLocalExportBtn').count(),0,kind+': no export button for a physician outside the pilot');
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],kind+': page errors');
    console.log('PASS',kind,JSON.stringify(N));
  }finally{await browser.close().catch(()=>{});srv.close();fs.rmSync(dir,{recursive:true,force:true})}
}
/** pilot OFF: no button, and the same network traffic as the previous page (baseline index.html + capture module of origin/main) */
async function offCheck(kind){
  const base=process.env.NEXA_BASELINE||'8e658a0b';const trace=async(opts)=>{const {srv,port}=await serve(opts);const {browser,mk}=await launch(kind);try{
      const p=await mk(port);await newCase(p);await typeField(p,'hda','HDA SINT-OFF');await sleep(3500);
      const info=await p.evaluate(()=>({btn:document.querySelectorAll('#nexaLocalExportBtn,#nexaLocalExportPanel').length,ctl:document.querySelectorAll('#nexaVaultPilotControl').length,idb:null,qa:(window.__qa.requests||[]).map(r=>typeof r==='string'?r:(r.url||r.u||JSON.stringify(r)).replace(/\?.*$/,'')),capCfg:window.nexaCaptureV516?.configured?.()}));
      return{info,reqs:p.__reqs.filter(u=>!/nexa-local-export-s90/.test(u)).map(u=>u.replace(/\?.*$/,'')).sort(),errors:p.__errors}}finally{await browser.close().catch(()=>{});srv.close()}};
  const now=await trace({pilot:false,timeslice:10000}),before=await trace({pilot:false,timeslice:10000,baseline:base});
  assert.equal(now.info.btn,0,kind+': pilot OFF => no export button/panel');assert.equal(now.info.ctl,0,kind+': pilot OFF => no pilot control');assert.equal(now.info.capCfg,false);
  assert.deepEqual(now.reqs.filter(u=>!/nexa-local-seal-s93\.js$/.test(u)),before.reqs.filter(u=>!/nexa-local-export-s90/.test(u)),kind+': page requests identical to the previous index.html');assert.deepEqual(now.info.qa,before.info.qa,kind+': fixture-level (Supabase/AI) calls identical');
  NUM[kind+'_off']={buttons:now.info.btn,pageRequests:now.reqs.length,fixtureCalls:now.info.qa.length,identicalToPrevious:true};console.log('PASS',kind,'pilot OFF',JSON.stringify(NUM[kind+'_off']));
}
(async()=>{
  const tp=await import(pathToFileURL(path.join(root,'scripts/nexa-export-tool.mjs')).href);tool=tp;canonical=(await import(pathToFileURL(path.join(root,'preservation/util.mjs')).href)).canonical;
  try{for(const k of ['chromium','webkit'].filter(k=>which==='both'||which===k)){await run(k);await offCheck(k)}console.log('LOCAL_EXPORT_E2E_PASS (emulated; not Safari-app/iOS/Android evidence)',JSON.stringify(NUM))}
  catch(e){console.error('LOCAL_EXPORT_E2E_FAIL',e&&e.stack||e);process.exitCode=1}
})();
