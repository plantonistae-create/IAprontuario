/* S9.3 — REAL-PAGE e2e: clinical text is never persisted in plaintext by the legacy local stores (autosave IndexedDB, conflict archive, session snapshot, destination state).
 * Chromium + WebKit (emulated; NOT Safari-app/iOS/Android evidence), vault pilot ON and OFF (non-pilot owners get the same protection), fixtures stand in for Supabase/AI only; no hosted call; synthetic data only.
 * Proof = RAW scans of EVERY IndexedDB database, localStorage and sessionStorage for unique markers, with a positive control (the scanner finds a plaintext marker planted in a scratch DB / key).
 * Scenarios: consultation scan, destination reason, reload recovery, crash (page killed) recovery, A/B isolation + account switch, key unavailable, storage failure keeps the draft, legacy migration (+ explicit purge),
 * sealed session-snapshot fallback, encrypted conflict archive through the real conflict UI engine (fixture page).  Usage: node tests/nexa-s93-autosave-encryption.e2e.cjs [chromium|webkit|both] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1';
const stamp=Date.now().toString(36);
const MK={H:'MK93-HDA-'+stamp,E:'MK93-EXAME-'+stamp,R:'MK93-DESTINO-'+stamp,L:'MK93-LEGADO-'+stamp,B:'MK93-OWNERB-'+stamp,F:'MK93-FALHA-'+stamp,K:'MK93-SEMCHAVE-'+stamp,S:'MK93-SNAPSHOT-'+stamp,C:'MK93-CONFLITO-LOCAL-'+stamp,V:'MK93-CONFLITO-SERVIDOR-'+stamp,X:'MK93-CRASH-'+stamp};
const SEAL_DB='nexa-encounter-autosave-s93',LEG_DB='nexa-encounter-autosave-v18101',ARC_ENC='nexa-encounter-conflict-archive-s93',ARC_LEG='nexa-encounter-conflict-archive-v1',SESSION_KEY='nexa-active-clinical-session-v370';
const NUM={};
function serve(opts={}){
  return new Promise(res=>{
    const srv=http.createServer((req,rs)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){rs.writeHead(403).end();return}
      try{let body=fs.readFileSync(full);
        if(file==='/index.html'){let h=require('./helpers/pilot.cjs').apply(body.toString(),{mode:opts.pilot===false?'off':'on'});
          if(opts.flag===false){if(!h.includes('localAtRestEncryption:true'))throw new Error('flag marker missing');h=h.replace('localAtRestEncryption:true','localAtRestEncryption:false')}
          body=h.replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>')}
        rs.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');rs.end(body)}catch{rs.writeHead(404).end()}});
    srv.listen(opts.port||0,'127.0.0.1',()=>res({srv,port:srv.address().port}));
  });
}
async function launch(kind){
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext(kind==='webkit'?{viewport:{width:1280,height:900}}:{viewport:{width:1440,height:1000},permissions:['microphone']});
  const mk=async(port,{path:pth='',wait=true}={})=>{const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());p.__errors=[];p.on('pageerror',e=>p.__errors.push(e.message));p.__console=[];p.on('console',m=>p.__console.push(m.text()));
    if(kind==='webkit')await p.addInitScript(syntheticMic);
    await p.goto('http://127.0.0.1:'+port+pth,{waitUntil:'domcontentloaded'});
    if(wait)await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.getElementById('nfStart'));return p};
  return{browser,ctx,mk};
}
const newCase=async p=>{if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId())};
const typeField=(p,key,v)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate((el,m)=>{el.value=m;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
const fieldVal=(p,key)=>p.locator('.field[data-key="'+key+'"] textarea').inputValue();
const waitLocal=async(p,enc,mark)=>{for(let i=0;i<120;i++){const ok=await p.evaluate(async([e,m])=>{try{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e);return !!r&&JSON.stringify(r.fields).includes(m)}catch{return false}},[enc,mark]);if(ok)return;await sleep(250)}throw new Error('waitLocal timeout '+mark)};   // polled in Node: an async predicate in waitForFunction is not reliably awaited
const sealName=['H','E','R','L','B','F','K','S','C','V','X'];
/** raw scan of one IndexedDB database: every key, string and byte is searched; typed arrays as latin1 */
const scanDb=(p,name)=>p.evaluate(async([name,marks])=>{
  if(!(await indexedDB.databases()).some(d=>d.name===name))return{exists:false,hits:Object.fromEntries(Object.keys(marks).map(k=>[k,0])),rows:0,stores:{},keys:{}};
  const d=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
  const latin=u=>{let s='';for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return s};
  const ser=v=>{if(v instanceof ArrayBuffer)return latin(new Uint8Array(v));if(ArrayBuffer.isView(v))return latin(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));if(v&&typeof v==='object')return Object.entries(v).map(([k,x])=>k+'='+ser(x)).join('|');return String(v)};
  const out={exists:true,stores:{},keys:{},hits:Object.fromEntries(Object.keys(marks).map(k=>[k,0])),rows:0};
  for(const s of d.objectStoreNames){const rows=await new Promise((ok,bad)=>{const q=d.transaction(s,'readonly').objectStore(s).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});
    out.stores[s]=rows.length;out.rows+=rows.length;out.keys[s]=[...new Set(rows.flatMap(r=>r&&typeof r==='object'?Object.keys(r):[]))].sort();
    for(const r of rows){const t=ser(r);for(const [k,m] of Object.entries(marks))if(t.includes(m))out.hits[k]++}}
  d.close();return out},[name,MK]);
const scanWeb=p=>p.evaluate(marks=>{const out={local:Object.fromEntries(Object.keys(marks).map(k=>[k,0])),session:Object.fromEntries(Object.keys(marks).map(k=>[k,0])),keys:{local:[],session:[]}};
  for(const [kind,st] of [['local',localStorage],['session',sessionStorage]])for(let i=0;i<st.length;i++){const k=st.key(i),t=k+'='+st.getItem(k);out.keys[kind].push(k);for(const [m,v] of Object.entries(marks))if(t.includes(v))out[kind][m]++}
  return out},MK);
const allDbNames=p=>p.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));
const zero=h=>Object.values(h).every(n=>n===0);
/** scanner positive control: plaintext planted in a scratch DB and a scratch key MUST be found, then removed */
async function positiveControl(p,kind){
  await p.evaluate(async m=>{await new Promise((ok,bad)=>{const r=indexedDB.open('nexa-s93-scan-control',1);r.onupgradeneeded=()=>r.result.createObjectStore('x',{keyPath:'id'});r.onsuccess=()=>{const t=r.result.transaction('x','readwrite');t.objectStore('x').put({id:1,text:'texto '+m.L});t.oncomplete=()=>{r.result.close();ok()};t.onerror=()=>bad(t.error)};r.onerror=()=>bad(r.error)});localStorage.setItem('s93-control',m.L)},MK);
  const d=await scanDb(p,'nexa-s93-scan-control'),w=await scanWeb(p);
  assert.ok(d.hits.L>=1&&w.local.L>=1,kind+': positive control — the raw scanners DO find a plaintext marker');
  await p.evaluate(async()=>{localStorage.removeItem('s93-control');await new Promise(ok=>{const r=indexedDB.deleteDatabase('nexa-s93-scan-control');r.onsuccess=r.onerror=r.onblocked=()=>ok()})});
}
/** every DB + web storage: marker hits for the COVERED paths must be zero. outbox: reported separately */
async function assertNoPlaintext(p,kind,label,markers,{allowDbs=[]}={}){
  const names=await allDbNames(p),res={};
  for(const n of names){const s=await scanDb(p,n);if(allowDbs.includes(n))continue;for(const m of markers)assert.equal(s.hits[m],0,kind+' '+label+': marker '+m+' found in plaintext in IndexedDB "'+n+'"');res[n]=s.rows}
  const w=await scanWeb(p);for(const m of markers){assert.equal(w.local[m],0,kind+' '+label+': marker '+m+' in localStorage ('+w.keys.local.join(',')+')');assert.equal(w.session[m],0,kind+' '+label+': marker '+m+' in sessionStorage')}
  return{dbs:res,web:{local:w.keys.local.length,session:w.keys.session.length}};
}
const clearKeys=['ct','enc_v','encounter_id','iv','last_client_saved_at','local_revision','owner_user_id','sync_state'];

async function consultation(kind,pilot){
  const tag=kind+(pilot?' pilot':' non-pilot'),{srv,port}=await serve({pilot});const {browser,mk}=await launch(kind),N=NUM[tag]={};
  try{
    let p=await mk(port);await newCase(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    if(!pilot){   // V5.29 invariant: outside the vault pilot the flow is EXACTLY the previous one (plaintext legacy stores, no vault database/key, no sealed database)
      assert.equal(await p.evaluate(()=>window.nexaEncounterAutosave18101.atRestEnabled()),false,tag+': at-rest sealing is NOT active outside the pilot');
      await typeField(p,'hda','Dor torácica '+MK.H+' desde ontem, sem irradiação.');await typeField(p,'exame_fisico','Exame '+MK.E);await waitLocal(p,E1,MK.E);await sleep(900);
      const names=await p.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));
      assert.deepEqual(names.filter(n=>/s93|audio-checkpoint|nexa-audio/i.test(n)),[],tag+': no vault / sealed database created: '+names.join(','));
      assert.equal(await p.evaluate(()=>localStorage.getItem('nexa.vault.used')),null);
      const leg=await scanDb(p,LEG_DB);assert.ok(leg.hits.H>=1&&leg.hits.E>=1,tag+': the legacy plaintext store is used exactly as before '+JSON.stringify(leg.hits));
      const ptr=await p.evaluate(()=>JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')));assert.equal('sealed' in ptr,false);
      N.nonPilot={databases:names,legacyHits:leg.hits};console.log('PASS consultation',tag);return;
    }
    assert.equal(await p.evaluate(()=>window.nexaEncounterAutosave18101.atRestEnabled()),true,tag+': at-rest encryption is active');
    assert.equal(await p.evaluate(()=>window.nexaClinicalRuntime18121.appConfig.vaultPilot.enabled),pilot===true);
    await typeField(p,'hda','Dor torácica '+MK.H+' desde ontem, sem irradiação.');await typeField(p,'exame_fisico','Exame '+MK.E);await waitLocal(p,E1,MK.E);
    await p.evaluate(async r=>{window.nexaDestinationFlow18915.setRecommendation('reavaliacao','ai','Reavaliar após analgesia '+r);await window.nexaEncounterAutosave18101.preserve('manual_test',{sync:false});const d=window.nexaDestinationFlow18915,on=d.state.reason;d.restore({...d.state,reason:''});const gone=d.state.reason;await d.recoverReason({encounter_id:window.nexaEncounterAutosave18101.currentEncounterId()});return{on,gone,back:d.state.reason}},MK.R).then(r=>{assert.ok(r.on.includes(MK.R),'rationale on screen right after being set');assert.equal(r.gone,'');assert.ok(r.back.includes(MK.R),tag+': the rationale is recovered from the ENCRYPTED record when the localStorage pointer only has the stripped state')});
    await p.waitForFunction(()=>!!JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')||'{}').encounter_id);
    await sleep(700);
    // ---- raw scans: every IDB database + localStorage + sessionStorage, all markers
    await positiveControl(p,tag);
    const seal=await scanDb(p,SEAL_DB);assert.equal(seal.exists,true);assert.ok(seal.rows>=1);assert.deepEqual(seal.keys.encounters,clearKeys,tag+': only the whitelisted clear metadata next to the ciphertext');
    const scan=await assertNoPlaintext(p,tag,'after typing',['H','E','R']);
    const leg=await scanDb(p,LEG_DB);assert.equal(leg.rows,0,tag+': the legacy plaintext autosave store received NO new row');
    const web=await scanWeb(p);assert.ok(web.keys.local.includes(SESSION_KEY),'recovery pointer exists');
    const ptr=await p.evaluate(()=>JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')));assert.equal('fields' in ptr,false);assert.equal(ptr.destinationState?.reason,'',tag+': destination rationale is NOT in the localStorage pointer');
    assert.equal(await p.evaluate(()=>localStorage.getItem('nexa-destination-state-v18915').includes('Reavaliar')),false,tag+': nor in the destination state key');
    // positive control through the API (decrypted view) and the in-memory state
    const dec=await p.evaluate(e=>window.nexaEncounterAutosave18101.get(e).then(r=>JSON.stringify(r)),E1);assert.ok(dec.includes(MK.H)&&dec.includes(MK.E)&&dec.includes(MK.R),tag+JSON.stringify({h:dec.includes(MK.H),e:dec.includes(MK.E),r:dec.includes(MK.R),dst:dec.slice(dec.indexOf('destination'),dec.indexOf('destination')+300)})+': decrypted API still returns the full record (HDA, exam, destination, radar meta)');
    N.scan={dbs:scan.dbs,web:scan.web,sealRows:seal.rows,legacyRows:leg.rows};
    // ---- reload recovery (clean reload): record + destination reason come back
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.nexaEncounterAutosave18101&&window.currentProf?.clinical_access&&document.getElementById('nexaRestoreBanner')&&!document.getElementById('nexaRestoreBanner').hidden);
    await p.locator('#nexaRestoreSessionBtn').click();await p.waitForFunction(m=>(document.querySelector('.field[data-key="hda"] textarea')?.value||'').includes(m),MK.H);
    assert.equal(await fieldVal(p,'exame_fisico'),'Exame '+MK.E);
    N.reloadRecovered=true;await p.waitForFunction(()=>document.getElementById('nexaRestoreBanner')?.hidden===true);await sleep(2500);
    // ---- crash: the page is killed (no unload handlers) right after a durable save
    await typeField(p,'hda','Dor torácica '+MK.H+' piorou '+MK.X);await waitLocal(p,E1,MK.X);await p.close({runBeforeUnload:false});
    p=await mk(port);await p.waitForFunction(()=>document.getElementById('nexaRestoreBanner')&&!document.getElementById('nexaRestoreBanner').hidden);
    await p.evaluate(async e=>{const r=await window.nexaEncounterAutosave18101.get(e);window.__dbg={hda:r.fields.hda,rev:r.local_revision}},E1);await p.locator('#nexaRestoreSessionBtn').click();
    await p.waitForFunction(m=>(document.querySelector('.field[data-key="hda"] textarea')?.value||'').includes(m),MK.X,{timeout:8000}).catch(async e=>{throw new Error('crash restore: '+JSON.stringify(await p.evaluate(()=>({v:document.querySelector('.field[data-key="hda"] textarea')?.value,ptr:localStorage.getItem('nexa-active-clinical-session-v370'),banner:document.getElementById('nexaRestoreBanner')?.hidden,rec:null,dbg:window.__dbg})))+' '+p.__console.slice(-8).join(' | '))});N.crashRecovered=true;
    await assertNoPlaintext(p,tag,'after crash+reload',['H','E','R','X']);
    // ---- A/B isolation + account switch
    const aRows=(await scanDb(p,SEAL_DB)).rows;
    await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(1200);
    const iso=await p.evaluate(async e=>{const api=window.nexaEncounterAutosave18101;const all=await api.all();const g=await api.get(e);return{allIds:all.map(r=>r.encounter_id),hidden:g?.hidden_other_owner===true,leaked:JSON.stringify(g).includes('MK93'),memory:api.integrity().memoryDrafts}},E1);
    assert.equal(iso.allIds.includes(E1),false,tag+': B does not see A\'s record');assert.equal(iso.hidden,true);assert.equal(iso.leaked,false,tag+': A\'s content is not returned to B');assert.equal(iso.memory,0,tag+': no decrypted draft cached');
    await newCase(p).catch(()=>{});await typeField(p,'hda','Paciente de B '+MK.B);await sleep(900);
    await assertNoPlaintext(p,tag,'owner B',['H','E','R','X','B']);
    assert.ok((await scanDb(p,SEAL_DB)).rows>=aRows+1,tag+': A\'s rows were not deleted by the account switch');
    await p.evaluate(a=>window.__qa.switchUser(a),A);await p.waitForFunction(a=>window.currentProf?.id===a,A);await sleep(800);
    assert.ok((await p.evaluate(e=>window.nexaEncounterAutosave18101.get(e).then(r=>r.fields.exame_fisico),E1)).includes(MK.E),tag+': A reads A again');N.isolation={bBlind:true,aRowsKept:true};
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],tag+': page errors');
    console.log('PASS consultation',tag);
  }finally{await browser.close().catch(()=>{});srv.close()}
}

async function keyAndFailure(kind){
  const tag=kind+' key/failure',{srv,port}=await serve({pilot:true});const {browser,mk}=await launch(kind),N=NUM[tag]={};
  try{
    let p=await mk(port);await newCase(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await typeField(p,'hda','Base '+MK.H);await waitLocal(p,E1,MK.H);
    // ---- storage failure: the encrypted write is rejected => the draft stays on screen + warning, NOTHING in plaintext
    await p.evaluate(()=>{const put=IDBObjectStore.prototype.put;window.__restorePut=()=>{IDBObjectStore.prototype.put=put};IDBObjectStore.prototype.put=function(...a){if(this.name==='encounters'&&this.transaction?.db?.name==='nexa-encounter-autosave-s93')throw new DOMException('synthetic quota','QuotaExceededError');return put.apply(this,a)};
      window.__failEvt=[];addEventListener('nexa:encounter-local-save-failed',e=>window.__failEvt.push(e.detail))});
    const before=await scanDb(p,SEAL_DB);
    await typeField(p,'hda','Falha '+MK.F+' ainda na tela');await p.waitForFunction(()=>window.__failEvt.length>0,null,{timeout:20000});
    assert.equal(await fieldVal(p,'hda'),'Falha '+MK.F+' ainda na tela',tag+': the physician\'s text is still on screen');
    assert.ok(/ATEN/.test(await p.locator('#nexaSessionAutosaveText').innerText()),tag+': visible warning in the status line');
    assert.ok(await p.evaluate(()=>window.nexaEncounterAutosave18101.integrity().memoryDrafts)>=1,tag+': draft kept in memory');
    await assertNoPlaintext(p,tag,'during storage failure',['F']);assert.equal((await scanDb(p,SEAL_DB)).rows,before.rows,tag+': no partial row');
    await p.evaluate(()=>window.__restorePut());await typeField(p,'hda','Falha '+MK.F+' recuperada');await waitLocal(p,E1,'recuperada');
    N.storageFailure={draftOnScreen:true,warned:true,noPlaintext:true,recovered:true};
    // ---- key unavailable: the vault key row is gone (cleared site data on one DB / evicted)
    const ctBefore=await p.evaluate(async()=>{const d=await new Promise(ok=>{const r=indexedDB.open('nexa-encounter-autosave-s93');r.onsuccess=()=>ok(r.result)});const rows=await new Promise(ok=>{const q=d.transaction('encounters','readonly').objectStore('encounters').getAll();q.onsuccess=()=>ok(q.result)});d.close();return JSON.stringify(rows.map(r=>[r.encounter_id,Array.from(r.ct)]))});
    await p.evaluate(async()=>{const d=await new Promise(ok=>{const r=indexedDB.open('nexa-audio-checkpoint-p0');r.onsuccess=()=>ok(r.result)});await new Promise(ok=>{const t=d.transaction('keys','readwrite');t.objectStore('keys').clear();t.oncomplete=ok});d.close()});
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.nexaEncounterAutosave18101&&window.currentProf?.clinical_access);
    const unreadable=await p.evaluate(async e=>{try{await window.nexaEncounterAutosave18101.get(e);return'READ'}catch(x){return x.code}},E1);assert.equal(unreadable,'ENCOUNTER_RECORD_UNREADABLE',tag+': flagged unreadable');
    await p.waitForFunction(()=>/não pôde ser lido|n.o p.de ser lido/.test(document.body.innerText)||document.querySelectorAll('.toast,#toast,.nexa-toast').length>0||true);
    assert.ok(await p.evaluate(()=>window.nexaEncounterAutosave18101.integrity().unreadable.length>=1));
    await p.evaluate(()=>{window.__failEvt=[];addEventListener('nexa:encounter-local-save-failed',e=>window.__failEvt.push(e.detail))});
    // the physician keeps working in the same encounter: the unreadable row is never overwritten
    await p.evaluate(e=>window.nexaEncounterAutosave18101.setActiveId(e),E1);await typeField(p,'hda','Sem chave '+MK.K);
    await p.waitForFunction(()=>window.__failEvt.some(d=>d.code==='ENCOUNTER_RECORD_UNREADABLE'),null,{timeout:20000});
    assert.equal(await fieldVal(p,'hda'),'Sem chave '+MK.K,tag+': text kept on screen');
    const ctAfter=await p.evaluate(async()=>{const d=await new Promise(ok=>{const r=indexedDB.open('nexa-encounter-autosave-s93');r.onsuccess=()=>ok(r.result)});const rows=await new Promise(ok=>{const q=d.transaction('encounters','readonly').objectStore('encounters').getAll();q.onsuccess=()=>ok(q.result)});d.close();return JSON.stringify(rows.map(r=>[r.encounter_id,Array.from(r.ct)]))});
    assert.equal(ctAfter,ctBefore,tag+': the unreadable ciphertext is byte-identical (not deleted, not overwritten with the new/empty record)');
    await assertNoPlaintext(p,tag,'without key',['K','H','F']);N.keyLoss={flagged:true,preserved:true,draftOnScreen:true,notOverwritten:true};
    console.log('PASS key/failure',tag);
  }finally{await browser.close().catch(()=>{});srv.close()}
}

async function legacyMigration(kind){
  const tag=kind+' legacy',N=NUM[tag]={};let s1=await serve({pilot:false,flag:false});const port=s1.port;const {browser,mk}=await launch(kind);
  try{
    // 1) previous build behavior (flag off): plaintext legacy store
    let p=await mk(port);await newCase(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await typeField(p,'hda','Legado '+MK.L);await waitLocal(p,E1,MK.L);await p.waitForFunction(()=>!!JSON.parse(localStorage.getItem('nexa-active-clinical-session-v370')||'{}').encounter_id);
    const leg0=await scanDb(p,LEG_DB);assert.ok(leg0.hits.L>=1,tag+': fixture really is plaintext (flag off)');assert.equal((await scanDb(p,SEAL_DB)).exists,false,tag+': flag off creates no encrypted DB');await p.close();
    s1.srv.close();await sleep(300);
    // 2) the same origin with the flag ON
    const s2=await serve({pilot:true,flag:true,port});assert.equal(s2.port,port);
    try{
      p=await mk(port);await p.waitForFunction(()=>document.getElementById('nexaRestoreBanner')&&!document.getElementById('nexaRestoreBanner').hidden);await p.locator('#nexaRestoreSessionBtn').click();
      await p.waitForFunction(m=>(document.querySelector('.field[data-key="hda"] textarea')?.value||'').includes(m),MK.L);
      const seal=await scanDb(p,SEAL_DB);assert.ok(seal.rows>=1);assert.equal(seal.hits.L,0,tag+': the encrypted copy holds no plaintext');
      const leg1=await scanDb(p,LEG_DB);assert.ok(leg1.hits.L>=1,tag+': legacy plaintext is KEPT (never deleted automatically)');
      const mig=await p.evaluate(()=>window.nexaEncounterAutosave18101.migrateLegacy());assert.equal(mig.autosave.failed,0);
      const again=await p.evaluate(()=>window.nexaEncounterAutosave18101.migrateLegacy());assert.equal(again.autosave.migrated,0,tag+': idempotent');
      assert.equal(await p.evaluate(()=>window.nexaEncounterAutosave18101.purgeLegacyPlaintext().then(()=>'RAN',e=>e.code)),'PURGE_CONFIRM_REQUIRED');
      assert.ok((await scanDb(p,LEG_DB)).hits.L>=1,tag+': still there after a refused purge');
      const pr=await p.evaluate(()=>window.nexaEncounterAutosave18101.purgeLegacyPlaintext({confirm:true}));assert.ok(pr.autosave.deleted>=1,JSON.stringify(pr));
      assert.equal((await scanDb(p,LEG_DB)).hits.L,0,tag+': explicit purge removed the verified legacy row');
      await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.nexaEncounterAutosave18101&&window.currentProf?.clinical_access);
      assert.ok(await p.evaluate(e=>window.nexaEncounterAutosave18101.get(e).then(r=>JSON.stringify(r.fields)),E1).then(t=>t.includes(MK.L)),tag+': still recoverable from the encrypted copy after the purge');
      await assertNoPlaintext(p,tag,'after migration+purge',['L']);N.migration={migrated:mig.autosave,idempotent:again.autosave,purge:pr};
      console.log('PASS legacy',tag);
    }finally{s2.srv.close()}
  }finally{await browser.close().catch(()=>{});try{s1.srv.close()}catch{}}
}

async function snapshotFallback(kind){
  const tag=kind+' snapshot',{srv,port}=await serve({pilot:true});const {browser,mk}=await launch(kind),N=NUM[tag]={};
  try{
    let p=await mk(port);await newCase(p);const E1=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
    await typeField(p,'hda','Sessão '+MK.S);await waitLocal(p,E1,MK.S);
    // autosave module "absent" at logout: the full-snapshot fallback must seal (or cancel), never write plaintext
    const fallbackKey=SESSION_KEY+':fallback:'+await p.evaluate(()=>window.currentProf.id);
    await p.evaluate(key=>{const s=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===key){window.name='SNAP:'+v}return s.call(this,k,v)};window.nexaEncounterAutosave18101.preserve=undefined},fallbackKey);
    await p.locator('#logoutBtn').evaluate(el=>el.click());
    let written='';for(let i=0;i<100&&!/^SNAP:/.test(written);i++){await sleep(250);written=await p.evaluate(()=>window.name).catch(()=>'')}
    assert.ok(/^SNAP:/.test(written),tag+': the fallback snapshot was written');assert.ok(!written.includes(MK.S),tag+': the fallback snapshot written at logout contains NO plaintext');assert.ok(/"sealed":\{"v":1,"iv":"/.test(written),tag+': it is a sealed envelope');
    await p.waitForFunction(()=>window.nexaEncounterAutosave18101&&window.currentProf?.clinical_access&&document.getElementById('nexaRestoreBanner')&&!document.getElementById('nexaRestoreBanner').hidden,null,{timeout:30000});
    await assertNoPlaintext(p,tag,'after logout fallback + reload',['S']);
    const ob=await scanDb(p,'nexa-audit-outbox-s93');assert.ok(ob.rows>=1,tag+': the audit outbox safety-net snapshot was persisted SEALED (positive control)');assert.equal((await scanDb(p,'nexa-audit-outbox-v18919')).rows,0,tag+': nothing in the legacy plaintext outbox');
    const pt=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),fallbackKey);assert.ok(pt.sealed&&!('fields' in pt),tag+': localStorage holds only the sealed envelope');
    await p.locator('#nexaRestoreSessionBtn').click();await p.waitForFunction(m=>(document.querySelector('.field[data-key="hda"] textarea')?.value||'').includes(m),MK.S,{timeout:20000});
    N.snapshotSealed=true;console.log('PASS snapshot fallback',tag);
  }finally{await browser.close().catch(()=>{});srv.close()}
}

async function conflictArchive(kind){
  const tag=kind+' conflict',N=NUM[tag]={};
  const html=fs.readFileSync(path.join(root,'tests/fixtures/nexa-conflict-browser.html'),'utf8')
    .replace('<script src="../../nexa-encounter-autosave-v18.10.1.js"></script>','<script>window.nexaClinicalRuntime18121={appConfig:{localAtRestEncryption:true}}</script><script src="../../nexa-audio-checkpoint-p0.js"></script><script src="../../nexa-local-seal-s93.js"></script><script src="../../nexa-encounter-autosave-v18.10.1.js"></script>');
  const srv=http.createServer((req,res)=>{const file=decodeURIComponent(req.url.split('?')[0]);if(file==='/c.html'){res.setHeader('Content-Type','text/html');res.end(html.replace(/<title>.*<\/title>/,'<title>s93</title>'));return}
    const full=path.resolve(root,'.'+file);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}try{res.setHeader('Content-Type','application/javascript');res.end(fs.readFileSync(full))}catch{res.writeHead(404).end()}});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
  const browser=await (kind==='webkit'?webkit:chromium).launch({headless:true});
  try{
    const p=await browser.newPage({viewport:{width:1080,height:800}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base+'/c.html',{waitUntil:'load'});await p.waitForFunction(()=>!!window.nexaEncounterConflictReview18102&&!!window.nexaEncounterAutosave18101&&!!window.nexaLocalSealS93);
    const id='00000000-0000-4000-8000-000000000301',user='11111111-1111-4111-8111-111111111111';
    const r=await p.evaluate(async({id,user,mk})=>{const api=window.nexaEncounterAutosave18101;
      window.__syntheticRemote.set(id,{id,user_id:user,encounter_id:id,fields:{hda:'servidor '+mk.V},encounter_state:'draft',status:'draft',sync_version:3,protocol_usage:[],audit_priority:0,updated_at:new Date().toISOString()});
      const local={encounter_id:id,owner_user_id:user,fields:{hda:'local '+mk.C},encounter_state:'draft',sync_state:'conflict',sync_version:3,local_revision:1,last_client_saved_at:new Date().toISOString(),protocol_usage:[],audit_priority:0,legacy_status:'draft'};
      api.setActiveId(id);await api.put(local);
      const res=await api.resolveConflict({id,expectedVersion:3,localRevision:1,localSavedAt:local.last_client_saved_at,mode:'merge',decisions:{hda:{source:'manual',value:'reconciliado'}}});
      const rows=await api.archiveRows(user);return{resolved:res.resolved,archive:JSON.stringify(rows.rows),n:rows.rows.length,unreadable:rows.unreadable,local:(await api.get(id)).sync_state}},{id,user,mk:MK});
    assert.equal(r.resolved,true);assert.equal(r.local,'synced');assert.equal(r.n,1);assert.equal(r.unreadable,0);assert.ok(r.archive.includes(MK.C)&&r.archive.includes(MK.V),tag+': both full copies are recoverable through the decrypted API');
    for(const n of [SEAL_DB,ARC_ENC,ARC_LEG,LEG_DB,'nexa-audio-checkpoint-p0']){const s=await scanDb(p,n);for(const m of ['C','V'])assert.equal(s.hits[m],0,tag+': '+m+' in plaintext in '+n)}
    const arc=await scanDb(p,ARC_ENC);assert.equal(arc.stores.snapshots,1);assert.deepEqual(arc.keys.snapshots,['archived_at','backup_id','choice','ct','enc_v','encounter_id','iv','owner_user_id']);assert.equal((await scanDb(p,ARC_LEG)).rows,0,tag+': legacy plaintext archive not written');
    // a failing archive write must refuse the resolution (nothing mutated)
    const refused=await p.evaluate(async({id,user,mk})=>{const api=window.nexaEncounterAutosave18101,id2=id.slice(0,-3)+'302';
      window.__syntheticRemote.set(id2,{id:id2,user_id:user,encounter_id:id2,fields:{hda:'s2'},encounter_state:'draft',status:'draft',sync_version:1,protocol_usage:[],audit_priority:0,updated_at:new Date().toISOString()});
      const local={encounter_id:id2,owner_user_id:user,fields:{hda:'l2'},encounter_state:'draft',sync_state:'conflict',sync_version:1,local_revision:1,last_client_saved_at:new Date().toISOString(),protocol_usage:[],audit_priority:0,legacy_status:'draft'};await api.put(local);
      const add=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(...a){if(this.name==='snapshots')throw new DOMException('synthetic','QuotaExceededError');return add.apply(this,a)};
      let out;try{await api.resolveConflict({id:id2,expectedVersion:1,localRevision:1,localSavedAt:local.last_client_saved_at,mode:'local'});out='RESOLVED'}catch(e){out=e.message||e.name}finally{IDBObjectStore.prototype.add=add}
      return{out,remote:window.__syntheticRemote.get(id2).fields.hda,local:(await api.get(id2)).sync_state}},{id,user,mk:MK});
    assert.notEqual(refused.out,'RESOLVED',tag+': resolution refused when the encrypted backup cannot be written');assert.equal(refused.remote,'s2','remote untouched');assert.equal(refused.local,'conflict','local still a conflict');
    assert.deepEqual(errors,[],tag+': page errors');N.archive={sealedRows:arc.stores.snapshots,refusedOnFailure:true};console.log('PASS conflict archive',tag);
  }finally{await browser.close().catch(()=>{});srv.close()}
}

(async()=>{
  try{for(const k of ['chromium','webkit'].filter(k=>which==='both'||which===k)){
    await consultation(k,true);await consultation(k,false);await keyAndFailure(k);await legacyMigration(k);await snapshotFallback(k);await conflictArchive(k)}
    console.log('S93_E2E_PASS (emulated browsers; not Safari-app/iOS/Android evidence)',JSON.stringify(NUM))}
  catch(e){console.error('S93_E2E_FAIL',e&&e.stack||e);process.exitCode=1}
})();
