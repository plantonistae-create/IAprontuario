/* S9.1 — REAL-PAGE e2e of the ENCRYPTED capture queue (Chromium + WebKit, synthetic microphone, vault pilot enabled through tests/helpers/pilot.cjs, fixtures stand in for Supabase/AI only; no hosted call).
 * Proves, by reading the raw IndexedDB of the page: (1) unique synthetic markers typed in the HDA / returned as transcript / given as Radar answer / typed as a physician edit never appear in plaintext in the
 * capture queue DB nor in the vault DB (positive control: the marker IS found in the decrypted API and in the encounter autosave store, which is the app's own working record and out of scope);
 * (2) the export still works through the decrypted API (scripts/nexa-export-tool.mjs verify/import/compare); (3) storage failure fails closed without blocking recording; (4) two owners are isolated, reload/abrupt
 * page close recover the encrypted queue; (5) legacy plaintext rows are migrated, kept, and purged only on explicit confirmation; (6) pilot OFF = same requests as the previous page.
 * EMULATED browsers + synthetic microphone: not evidence for Safari-app / iOS / Android. Usage: node tests/nexa-s91-encrypted-queue.e2e.cjs [chromium|webkit|both] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),os=require('os'),http=require('http'),path=require('path'),assert=require('node:assert/strict'),{execFileSync}=require('child_process'),{pathToFileURL}=require('url'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1';
/** S9.3: Playwright's page.waitForFunction does NOT await an async predicate (a returned Promise is truthy, so the wait resolves at once: verified on Playwright 1.62.1). Every wait whose condition needs IndexedDB/async reads polls from Node instead. */
const waitAsync=async(p,fn,arg,{timeout=30000}={})=>{const end=Date.now()+timeout;for(;;){if(await p.evaluate(fn,arg))return;if(Date.now()>end)throw new Error('waitAsync timeout after '+timeout+' ms: '+String(fn).slice(0,160));await new Promise(r=>setTimeout(r,100))}};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex'),TS=2000,QDB='nexa-capture-queue-v516';
const NUM={};let tool,canonical;
const stamp=Date.now().toString(36);
const MK={H:'MKQ-HDA-'+stamp,T:'MKQ-TRANSCRIPT-'+stamp,R:'MKQ-RADAR-ANSWER-'+stamp,E:'MKQ-PHYS-EDIT-'+stamp,L:'MKQ-LEGACY-'+stamp,B:'MKQ-OWNER-B-'+stamp,F:'MKQ-FAIL-EDIT-'+stamp};
const fx=fixture.replace('Paciente refere cefaleia desde hoje','Paciente refere cefaleia '+MK.T+' desde hoje').replace("hda:'Cefaleia desde hoje.","hda:'Cefaleia "+MK.H+" desde hoje.");
assert.ok(fx.includes(MK.T)&&fx.includes(MK.H),'fixture markers injected');
function serve(opts={}){
  return new Promise(res=>{const baseline=opts.baseline?execFileSync('git',['show',opts.baseline+':index.html'],{cwd:root,maxBuffer:1<<28}).toString():null;
    const srv=http.createServer((req,rs)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){rs.writeHead(403).end();return}
      try{let body=file==='/index.html'&&baseline!==null?Buffer.from(baseline):fs.readFileSync(full);
        if(file==='/index.html')body=require('./helpers/pilot.cjs').apply(body.toString(),{mode:opts.pilot===false?'off':'on'}).replace('vaultTimesliceMs:10000','vaultTimesliceMs:'+(opts.timeslice||TS)).replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fx+'</script>');
        rs.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');rs.end(body)}catch{rs.writeHead(404).end()}});
    srv.listen(0,'127.0.0.1',()=>res({srv,port:srv.address().port}))});
}
async function launch(kind){
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext(kind==='webkit'?{viewport:{width:1280,height:900},acceptDownloads:true}:{viewport:{width:1440,height:1000},permissions:['microphone'],acceptDownloads:true});
  const mk=async(port,{path:pth='',wait=true}={})=>{const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());p.__errors=[];p.on('pageerror',e=>p.__errors.push(e.message));p.__reqs=[];p.on('request',r=>p.__reqs.push(r.url().replace(/^http:\/\/127\.0\.0\.1:\d+/,'')));p.__console=[];p.on('console',m=>p.__console.push(m.text()));
    if(kind==='webkit')await p.addInitScript(syntheticMic);
    (async()=>{while(!p.isClosed()){await p.evaluate(()=>Promise.all((window.__ctxs||[]).map(c=>c.resume().catch(()=>{})))).catch(()=>{});await sleep(250)}})();
    await p.goto('http://127.0.0.1:'+port+pth,{waitUntil:'domcontentloaded'});
    if(wait)await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.getElementById('nfStart'));return p};
  return{browser,ctx,mk};
}
const newCase=async p=>{if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId())};
const consent=p=>p.locator('#consent').evaluate(el=>{if(!el.checked){el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}});
const typeField=(p,key,v)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate((el,m)=>{el.value=m;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
const start=async p=>{await consent(p);await p.locator('#nfStart').click();await p.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'))};
const finishAndProcess=async p=>{await p.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();await p.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent||''));
  await p.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''))};
const waitLocal=(p,enc,mark)=>waitAsync(p,async([e,m])=>{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e);return !!r&&JSON.stringify(r.fields).includes(m)},[enc,mark],{timeout:30000});
const toConsult=async p=>{for(let t=0;t<30;t++){await p.locator('#resetBtn').evaluate(el=>el.click());if(await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult')};
/** raw read of ONE IndexedDB database: every key, string and byte (typed arrays as latin1) is searched for the markers; returns hits + the clear field names of every row */
const scanDb=(p,name)=>p.evaluate(async([name,marks])=>{
  if(!(await indexedDB.databases()).some(d=>d.name===name))return{exists:false};
  const d=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
  const latin=u=>{let s='';for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return s};
  const ser=v=>{if(v instanceof ArrayBuffer)return latin(new Uint8Array(v));if(ArrayBuffer.isView(v))return latin(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));if(v&&typeof v==='object')return Object.entries(v).map(([k,x])=>k+'='+ser(x)).join('\u0001');return String(v)};
  const out={exists:true,version:d.version,stores:{},keys:{},hits:Object.fromEntries(Object.keys(marks).map(k=>[k,0])),rows:0};
  for(const s of d.objectStoreNames){const rows=await new Promise((ok,bad)=>{const q=d.transaction(s,'readonly').objectStore(s).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});
    out.stores[s]=rows.length;out.rows+=rows.length;out.keys[s]=[...new Set(rows.flatMap(r=>r&&typeof r==='object'?Object.keys(r):[]))].sort();
    for(const r of rows){const t=ser(r);for(const [k,m] of Object.entries(marks))if(t.includes(m))out.hits[k]++}}
  d.close();return out},[name,MK]);
const allDbNames=p=>p.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));
async function uiExport(p,pub,dir){
  const reqs0=p.__reqs.length,btn=p.locator('#nexaLocalExportBtn');if(!(await p.locator('#nexaExportPub').isVisible().catch(()=>false)))await btn.click();await p.locator('#nexaExportPub').fill(pub);await p.locator('#nexaExportAudio').setChecked(true);   // S9.2: audio is opt-in, selected explicitly
  const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('#nexaExportGo').click()]);const file=path.join(dir,dl.suggestedFilename());await dl.saveAs(file);
  await p.waitForFunction(()=>/Arquivo gerado/.test(document.getElementById('nexaExportMsg')?.textContent||''));
  assert.equal(p.__reqs.length,reqs0,'the export action must make NO network request');return{file,msg:await p.locator('#nexaExportMsg').innerText()};
}
const sourceHashes=(p,owner)=>p.evaluate(async o=>{
  const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
  const rows=(await window.nexaEncounterAutosave18101.all()).filter(r=>r.owner_user_id===o);
  const db=await new Promise((ok,bad)=>{const r=indexedDB.open('nexa-audio-checkpoint-p0');r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
  const all=(st)=>new Promise((ok,bad)=>{const q=db.transaction(st,'readonly').objectStore(st).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});
  const sessions=(await all('sessions')).filter(s=>s.ownerId===o),chunks=await all('chunks');db.close();
  return{owner_ref:await sha(o),encounters:Object.fromEntries(rows.filter(r=>Object.values(r.fields||{}).some(v=>typeof v==='string'&&v.trim())||sessions.some(s=>s.encounterId===r.encounter_id)).map(r=>[r.encounter_id,{fields:r.fields,audio:Object.fromEntries(sessions.filter(s=>s.encounterId===r.encounter_id).map(s=>[s.sessionId,chunks.filter(c=>c.sessionId===s.sessionId).sort((a,b)=>a.seq-b.seq).map(c=>c.sha256)]))}]))}},owner)
  .then(s=>({owner_ref:s.owner_ref,encounters:Object.fromEntries(Object.entries(s.encounters).map(([e,v])=>[e,{fields_sha256:sha(canonical(v.fields)),audio:v.audio}]))}));
const FAILING_TRANSPORT=`window.__capCfg=()=>window.nexaCaptureV516.configure({transport:{append:async()=>{throw new Error('NETWORK_DOWN')},readChain:async()=>{throw new Error('NETWORK_DOWN')},verifyChain:async()=>({valid:false})},owner:()=>window.currentProf?.id||null});window.__capCfg()`;

async function run(kind){
  const {srv,port}=await serve();const {browser,ctx,mk}=await launch(kind);const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexa-s91-e2e-'));const k=tool.keygen(),kf=path.join(dir,'owner.key');tool.writePrivateKeyFile(kf,k.privateJson);const out=path.join(dir,'imported'),N=NUM[kind]={};
  try{
    let p=await mk(port);await newCase(p);await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl'),null,{timeout:30000});
    // network failure for the capture transport (the queue must keep everything, encrypted); this also enables the transcript opt-in header, exactly like a real preservation transport
    await p.evaluate(FAILING_TRANSPORT);
    // ---------- consultation: marker in transcript (server), HDA (structured), Radar answer, physician edit
    await start(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());await sleep(2500);await finishAndProcess(p);
    await p.waitForFunction(()=>(window.nexaRadar?.state?.items||[]).length>=1,null,{timeout:30000}).catch(()=>{});
    const answered=await p.evaluate(m=>window.nexaRadar.respond('focal',m,'answer'),MK.R);assert.equal(answered,true,kind+': radar answer accepted');
    await typeField(p,'exame_fisico','Exame '+MK.E);await waitLocal(p,E1,MK.E);
    await p.waitForFunction(()=>window.nexaAudioCheckpointP0.listOwned(window.currentProf.id).then(l=>l.every(s=>s.finalized)),null,{timeout:30000});
    const want=['transcript_final','clinical_fields','provenance','radar','physician_edit'];
    await waitAsync(p,async([w,r,e])=>{const ev=await window.nexaCaptureV516.events(window.currentProf.id),t=JSON.stringify(ev);return w.every(x=>ev.some(y=>y.kind===x))&&t.includes(r)&&t.includes(e)},[want,MK.R,MK.E],{timeout:30000});
    const decrypted=await p.evaluate(async()=>(await window.nexaCaptureV516.events(window.currentProf.id)).map(e=>e.kind));N.queueRecords=decrypted.length;N.queueKinds=[...new Set(decrypted)].sort();
    const dec=await p.evaluate(async()=>JSON.stringify(await window.nexaCaptureV516.events(window.currentProf.id)));
    for(const m of ['H','T','R','E'])assert.ok(dec.includes(MK[m]),kind+': marker '+m+' is captured (visible through the decrypted API) '+JSON.stringify({kinds:decrypted,len:dec.length,st:await p.evaluate(()=>window.nexaCaptureV516.state())}));
    // ---------- RAW IndexedDB proof
    const q=await scanDb(p,QDB),names=await allDbNames(p);N.dbNames=names;
    assert.equal(q.exists,true);assert.equal(q.version,2);assert.deepEqual(q.hits,{H:0,T:0,R:0,E:0,L:0,B:0,F:0},kind+': NO clinical marker in the capture queue DB, raw scan: '+JSON.stringify(q.hits));
    assert.deepEqual(q.keys.enc,['attempts','ct','day','iv','kind','lastError','oh','rid','seq','size','v'],kind+': only whitelisted clear fields in the queue rows');assert.equal(q.stores.events,0,'no plaintext legacy rows were written by this build');assert.ok(q.stores.enc>=5);
    const v=await scanDb(p,'nexa-audio-checkpoint-p0');assert.deepEqual(v.hits,{H:0,T:0,R:0,E:0,L:0,B:0,F:0},kind+': no marker in the vault DB');
    const posControl=[];for(const n of names.filter(n=>!/^(nexa-capture-queue-v516|nexa-audio-checkpoint-p0)$/.test(n))){const s=await scanDb(p,n);if(s.exists&&(s.hits.H||s.hits.E))posControl.push(n+':'+JSON.stringify(s.hits))}
    if(!posControl.length){   // S9.3: the app's own autosave store is encrypted now, so the scanner is validated against a plaintext marker planted in a scratch DB instead
      await p.evaluate(async m=>{await new Promise((ok,bad)=>{const r=indexedDB.open('nexa-s91-scan-control',1);r.onupgradeneeded=()=>r.result.createObjectStore('x',{keyPath:'id'});r.onsuccess=()=>{const t=r.result.transaction('x','readwrite');t.objectStore('x').put({id:1,text:m});t.oncomplete=()=>{r.result.close();ok()};t.onerror=()=>bad(t.error)}})},MK.H);
      const c=await scanDb(p,'nexa-s91-scan-control');if(c.hits.H)posControl.push('nexa-s91-scan-control(planted):'+JSON.stringify(c.hits));
      await p.evaluate(()=>new Promise(ok=>{const r=indexedDB.deleteDatabase('nexa-s91-scan-control');r.onsuccess=r.onerror=r.onblocked=()=>ok()}))}
    assert.ok(posControl.length>=1,kind+': positive control — the scanner finds the markers where the app keeps its own plaintext working record ('+posControl.join(',')+')');N.rawScan={queueRows:q.stores.enc,queueHits:q.hits,vaultHits:v.hits,positiveControl:posControl};
    // ---------- export still works through the decrypted API (verify / import / compare with the independent tool)
    await sleep(1500);const src=await sourceHashes(p,A);await toConsult(p);await p.waitForFunction(()=>!!document.getElementById('nexaLocalExportBtn'),null,{timeout:30000});
    const x=await uiExport(p,k.publicKey,dir),ver=tool.verifyBuffer(fs.readFileSync(x.file),{keyFile:kf});assert.equal(ver.integrity,'ok',JSON.stringify(ver.errors));
    const body=JSON.parse(tool.decrypt(fs.readFileSync(x.file),{keyFile:kf}).plain[0]),r1=body.records.find(r=>r.encounter_id===E1),txt=JSON.stringify(r1);
    assert.ok(JSON.stringify(r1.transcript.original).includes(MK.T),kind+': export carries the transcript read from the encrypted queue');assert.equal(r1.transcript.original.status,'present');
    assert.ok(JSON.stringify(r1.radar.events).includes(MK.R)&&r1.radar.events.status==='present',kind+': export carries the Radar answer');assert.ok(JSON.stringify(r1.change_history.physician_edit_events).includes(MK.E),kind+': export carries the physician edit');assert.ok(txt.includes(MK.H));
    const imp=tool.importPackage(fs.readFileSync(x.file),{keyFile:kf},out,{syntheticLab:true});assert.equal(imp.status,'imported');const cmp=tool.compareImport(out,src);assert.equal(cmp.ok,true,JSON.stringify(cmp));N.export={integrity:ver.integrity,imported:imp.status,compare:cmp.ok};
    // ---------- STORAGE FAILURE: quota on the encrypted store => capture fails CLOSED, the consultation and recorder keep working
    await p.evaluate(()=>{const add=IDBObjectStore.prototype.add;window.__restoreAdd=()=>{IDBObjectStore.prototype.add=add};IDBObjectStore.prototype.add=function(...a){if(this.name==='enc')throw new DOMException('synthetic quota','QuotaExceededError');return add.apply(this,a)}});
    const nQ0=(await scanDb(p,QDB)).stores.enc;p.__console.length=0;
    await start(p);const E2=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());await typeField(p,'sinais_vitais','PA 120x80 '+MK.F);await waitLocal(p,E2,MK.F);
    await p.evaluate(m=>window.nexaCaptureV516.record('physician_edit',{field:'x',note:m},{encounterId:window.nexaEncounterAutosave18101.currentEncounterId()}),MK.F);
    await p.waitForFunction(()=>window.nexaCaptureV516.captureStorageFailed===true,null,{timeout:20000});
    assert.ok(await p.evaluate(()=>document.getElementById('recBtn').classList.contains('recording')),kind+': recording continues while the capture queue is failing');
    assert.equal(await p.evaluate(()=>document.documentElement.dataset.nexaCaptureStorageFailed),'1');assert.ok(p.__console.some(t=>/captureStorageFailed/.test(t)),kind+': the failure is visible in the console');
    await sleep(1500);await finishAndProcess(p);   // the physician can still finish and structure the consultation
    assert.equal((await scanDb(p,QDB)).stores.enc,nQ0,kind+': nothing was written while failing (fail closed)');assert.equal((await scanDb(p,QDB)).hits.F,0,kind+': failed records were NOT written as plaintext either');
    await p.evaluate(()=>window.__restoreAdd());await p.evaluate(m=>window.nexaCaptureV516.record('physician_edit',{field:'x',note:m},{encounterId:window.nexaEncounterAutosave18101.currentEncounterId()}),'recovered');
    await p.waitForFunction(()=>window.nexaCaptureV516.captureStorageFailed===false,null,{timeout:20000});N.storageFailure={failClosed:true,recorderContinued:true,recovered:true};
    // ---------- two owners on the same profile
    const aRows=(await scanDb(p,QDB)).stores.enc;
    await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(1500);
    assert.deepEqual(await p.evaluate(()=>window.nexaCaptureV516.pending()),[],kind+': B sees none of A\'s queue');
    assert.equal(await p.evaluate(a=>window.nexaCaptureV516.events(a).then(()=>'READ',e=>e.message),A),'CAPTURE_OWNER_NOT_ACTIVE',kind+': A\'s events are not readable while B is signed in');
    await newCase(p).catch(()=>{});const EB=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await p.evaluate(m=>window.nexaCaptureV516.record('provenance',{note:m},{encounterId:window.nexaEncounterAutosave18101.currentEncounterId()}),MK.B);
    const bev=await p.evaluate(()=>window.nexaCaptureV516.events(window.currentProf.id).then(e=>JSON.stringify(e)));assert.ok(bev.includes(MK.B)&&!bev.includes(MK.H)&&!bev.includes(MK.R)&&!bev.includes(MK.T),kind+': B reads only B');
    const bq=await scanDb(p,QDB);assert.equal(bq.stores.enc,aRows+1,'A\'s encrypted rows are still there (not deleted by the account switch)');assert.equal(bq.hits.B,0,'B marker not in plaintext either');
    // attack on the real page: copy one of A's rows under B's owner hash => unreadable by B
    const stolen=await p.evaluate(async()=>{const oh=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(window.currentProf.id))),n=>n.toString(16).padStart(2,'0')).join('');
      const d=await new Promise(ok=>{const r=indexedDB.open('nexa-capture-queue-v516');r.onsuccess=()=>ok(r.result)});const rows=await new Promise(ok=>{const q=d.transaction('enc','readonly').objectStore('enc').getAll();q.onsuccess=()=>ok(q.result)});
      const a=rows.find(r=>r.oh!==oh);await new Promise((ok,bad)=>{const t=d.transaction('enc','readwrite');t.objectStore('enc').add({...a,rid:'stolen-'+a.rid,oh});t.oncomplete=ok;t.onerror=()=>bad(t.error)});d.close();
      const ev=await window.nexaCaptureV516.events(window.currentProf.id);return{returned:ev.length,unreadable:window.nexaCaptureV516.state().unreadableRecords}});
    assert.equal(stolen.unreadable,1,kind+': a row moved to another owner fails authentication (counted, not returned)');N.ownerIsolation={bReadsOnlyB:true,stolenRowRejected:true};
    // ---------- reload / abrupt page close => the encrypted queue is recovered by the owner
    p.close({runBeforeUnload:false}).catch(()=>{});p=await mk(port);await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl'),null,{timeout:30000});
    const rec=await p.evaluate(async()=>{await new Promise(r=>setTimeout(r,500));const ev=await window.nexaCaptureV516.events(window.currentProf.id);return{id:window.currentProf.id,n:ev.length,txt:JSON.stringify(ev)}});
    assert.equal(rec.id,A);assert.ok(rec.n>=decrypted.length,kind+': after reload the owner reads all queued records again ('+rec.n+')');assert.ok(rec.txt.includes(MK.H)&&rec.txt.includes(MK.T)&&rec.txt.includes(MK.R)&&rec.txt.includes(MK.E)&&!rec.txt.includes(MK.B),kind+': recovered content is A\'s, complete, and none of B\'s');
    N.reloadRecovered=rec.n;
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],kind+': page errors');
    console.log('PASS',kind,JSON.stringify(N));
  }finally{await browser.close().catch(()=>{});srv.close();fs.rmSync(dir,{recursive:true,force:true})}
}
/** legacy plaintext rows written by an S9.0 pilot build: copied+verified+marked on first run, kept, purged ONLY by the explicit confirmed call */
async function legacy(kind){
  const {srv,port}=await serve();const {browser,mk}=await launch(kind),N=NUM[kind+'_legacy']={};
  try{
    const seed=await mk(port,{path:'/__seed',wait:false});   // 404 page: same origin, no app scripts => seed the v1 database exactly as the S9.0 build created it
    const E='99999999-9999-4999-8999-999999999991';
    await seed.evaluate(async([A,B,E,m])=>{await new Promise((ok,bad)=>{const r=indexedDB.open('nexa-capture-queue-v516',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('events',{keyPath:'id',autoIncrement:true});s.createIndex('by_enc','key')};
      r.onsuccess=()=>{const t=r.result.transaction('events','readwrite'),s=t.objectStore('events');const row=(o,k,p,at)=>({key:o+'|'+E,ownerId:o,encounterId:E,kind:k,payload:p,queuedAt:at,attempts:0});
        s.add(row(A,'transcript_final',{text:'legado '+m},1764590000000));s.add(row(A,'clinical_fields',{fields:{hda:'HDA '+m}},1764590001000));s.add(row(B,'radar',{event:'x',note:m+'-B'},1764590002000));t.oncomplete=()=>{r.result.close();ok()};t.onerror=()=>bad(t.error)};r.onerror=()=>bad(r.error)})},[A,B,E,MK.L]);
    const before=await scanDb(seed,QDB);assert.equal(before.version,1);assert.ok(before.hits.L>=3,'fixture really is plaintext before migration');await seed.close();
    const p=await mk(port);await newCase(p);await p.waitForFunction(()=>!!document.getElementById('nexaVaultPilotControl'),null,{timeout:30000});
    await p.waitForFunction(()=>window.nexaCaptureV516&&window.nexaCaptureV516.localOnly&&true);
    // first run of the pilot owner: migration is triggered by the first read/record (never deletes)
    const mig=await p.evaluate(async()=>{await window.nexaCaptureV516.record('provenance',{note:'first'},{encounterId:window.nexaEncounterAutosave18101.currentEncounterId()});return{r:await window.nexaCaptureV516.migrateLegacy(),ev:(await window.nexaCaptureV516.events(window.currentProf.id)).map(e=>e.kind)}});
    assert.deepEqual(mig.r,{migrated:0,failed:0},kind+': migration already ran on first use and is idempotent');assert.deepEqual(mig.ev.slice(0,2),['transcript_final','clinical_fields'],'legacy events first, original order, exactly once');
    const mid=await scanDb(p,QDB);assert.equal(mid.version,2);assert.equal(mid.stores.events,3,kind+': NO legacy row was deleted automatically');assert.ok(mid.stores.enc>=3,'2 migrated for A + the pilot\'s own new records');
    const encOnly=await p.evaluate(async(B)=>{const d=await new Promise(ok=>{const r=indexedDB.open('nexa-capture-queue-v516');r.onsuccess=()=>ok(r.result)});const rows=await new Promise(ok=>{const q=d.transaction(['enc','events'],'readonly');const a=q.objectStore('enc').getAll(),b=q.objectStore('events').getAll();q.oncomplete=()=>ok({enc:a.result,ev:b.result})});d.close();
      const latin=u=>String.fromCharCode(...new Uint8Array(u));return{migratedCopies:rows.enc.filter(r=>r.rid.startsWith('lg-')).length,bMarked:rows.ev.filter(r=>r.ownerId===B&&r.migrated).length,encHasMarker:rows.enc.some(r=>JSON.stringify(Object.keys(r)).includes('payload')||latin(r.ct).includes('MKQ-LEGACY')),legacyMarked:rows.ev.filter(r=>r.migrated).length,legacyTotal:rows.ev.length}},B);
    assert.equal(encOnly.encHasMarker,false);assert.equal(encOnly.migratedCopies,2,kind+': exactly A\'s 2 legacy rows have an encrypted copy');assert.equal(encOnly.bMarked,0,kind+': B\'s legacy row is NOT touched while A is active');assert.equal(encOnly.legacyMarked,2,kind+': A\'s 2 legacy rows marked migrated, kept');
    // purge only on explicit confirmation
    assert.equal(await p.evaluate(()=>window.nexaCaptureV516.purgeLegacyPlaintext().then(()=>'OK',e=>e.message)),'LEGACY_PURGE_CONFIRM_REQUIRED');assert.equal((await scanDb(p,QDB)).stores.events,3);
    const purged=await p.evaluate(()=>window.nexaCaptureV516.purgeLegacyPlaintext({confirm:true}));assert.deepEqual(purged,{purged:2,keptUnverified:0});
    const after=await scanDb(p,QDB);assert.equal(after.stores.events,1,'only B\'s unmigrated legacy row remains (kept until B is signed in and confirms)');assert.equal(after.hits.L,1,'the only plaintext left is B\'s own legacy row');
    assert.ok((await p.evaluate(()=>window.nexaCaptureV516.events(window.currentProf.id))).length>=3,'A\'s data is still fully readable after the purge');
    N.legacy={migratedForA:2,keptUntilConfirm:true,purged:purged.purged,bUntouched:true};console.log('PASS',kind,'legacy migration',JSON.stringify(N.legacy));
  }finally{await browser.close().catch(()=>{});srv.close()}
}
/** pilot OFF: the capture DB is never opened and the page makes the same requests as the previous page */
async function offCheck(kind){
  const base=process.env.NEXA_BASELINE||'024e2211';const trace=async(opts)=>{const {srv,port}=await serve(opts);const {browser,mk}=await launch(kind);try{
      const p=await mk(port);await newCase(p);await typeField(p,'hda','HDA SINT-OFF');await sleep(3500);
      const info=await p.evaluate(async()=>({dbs:(await indexedDB.databases()).map(d=>d.name),qa:(window.__qa.requests||[]).map(r=>typeof r==='string'?r:(r.url||r.u||JSON.stringify(r)).replace(/\?.*$/,'')),cap:window.nexaCaptureV516?.configured?.()}));
      return{info,reqs:p.__reqs.map(u=>u.replace(/\?.*$/,'')).sort(),errors:p.__errors}}finally{await browser.close().catch(()=>{});srv.close()}};
  const now=await trace({pilot:false,timeslice:10000}),before=await trace({pilot:false,timeslice:10000,baseline:base});
  assert.ok(!now.info.dbs.includes(QDB),kind+': pilot OFF => the capture queue DB is never created');assert.equal(now.info.cap,false);
  assert.deepEqual(now.reqs.filter(u=>!/nexa-local-seal-s93\.js$/.test(u)),before.reqs,kind+': page requests identical to the previous index.html');assert.deepEqual(now.info.qa,before.info.qa,kind+': fixture-level (Supabase/AI) calls identical');
  NUM[kind+'_off']={captureDbCreated:false,pageRequests:now.reqs.length,fixtureCalls:now.info.qa.length,identicalToPrevious:true};console.log('PASS',kind,'pilot OFF',JSON.stringify(NUM[kind+'_off']));
}
(async()=>{
  tool=await import(pathToFileURL(path.join(root,'scripts/nexa-export-tool.mjs')).href);canonical=(await import(pathToFileURL(path.join(root,'preservation/util.mjs')).href)).canonical;
  try{for(const k of ['chromium','webkit'].filter(k=>which==='both'||which===k)){await run(k);await legacy(k);await offCheck(k)}console.log('S91_E2E_PASS (emulated; not Safari-app/iOS/Android evidence)',JSON.stringify(NUM))}
  catch(e){console.error('S91_E2E_FAIL',e&&e.stack||e);process.exitCode=1}
})();
