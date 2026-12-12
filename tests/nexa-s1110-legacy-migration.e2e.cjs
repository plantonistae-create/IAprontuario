/* S11.10 — local, versioned migration lab: legacy PLAINTEXT autosave rows -> sealed (at-rest) rows, with interruption and recovery.
 * Real page + real IndexedDB, Chromium + WebKit, synthetic fixtures only; no hosted call. Nothing is migrated automatically in production by this test.
 * Phases (same browser profile and origin; the server is restarted between them to flip the configured flag):
 *   P1 flag OFF : owner A saves 12 consultations, owner B saves 3 (legacy plaintext rows, as in production before S9.3).
 *   P2 flag ON  : A signs in; migration is INTERRUPTED (fault injected into the seal call after 5 rows). Every A consultation stays readable, no row is lost.
 *   P3 reload   : page killed (new JS context) -> migration resumes; all 12 sealed, idempotent, B untouched (still legacy only, other owner is never migrated).
 *   P4 purge    : explicit purge removes only A's verified legacy rows; B's legacy rows remain; every A field still equals the original after purge.
 * Usage: node tests/nexa-s1110-legacy-migration.e2e.cjs [chromium|webkit|both] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1';
const stamp=Date.now().toString(36),NA=12,NB=3,CUT=5;
const LEG='nexa-encounter-autosave-v18101',SEAL='nexa-encounter-autosave-s93';
function serve(port,flag){
  return new Promise((res,rej)=>{
    const srv=http.createServer((req,rs)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){rs.writeHead(403).end();return}
      try{let body=fs.readFileSync(full);
        if(file==='/index.html'){let h=require('./helpers/pilot.cjs').apply(body.toString(),{mode:'on'});
          if(flag===false){if(!h.includes('localAtRestEncryption:true'))throw new Error('flag marker missing');h=h.replace('localAtRestEncryption:true','localAtRestEncryption:false')}
          body=h.replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>')}
        rs.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');rs.end(body)}catch{rs.writeHead(404).end()}});
    srv.on('error',rej);srv.listen(port,'127.0.0.1',()=>res(srv));
  });
}
const freePort=()=>new Promise(r=>{const s=http.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
const newCase=async p=>{if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId())};
const typeField=(p,key,v)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate((el,m)=>{el.value=m;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
const silentClear=(p,key)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate(el=>{el.value=''});
const waitLocal=async(p,enc,mark)=>{for(let i=0;i<150;i++){const ok=await p.evaluate(async([e,m])=>{try{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e);return !!r&&JSON.stringify(r.fields).includes(m)}catch{return false}},[enc,mark]);if(ok)return;await sleep(100)}throw new Error('local save not observed '+enc)};
const rows=(p,name)=>p.evaluate(async n=>{if(!(await indexedDB.databases()).some(d=>d.name===n))return[];const d=await new Promise((ok,bad)=>{const r=indexedDB.open(n);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});const out=[];for(const s of d.objectStoreNames)out.push(...await new Promise(ok=>{const q=d.transaction(s,'readonly').objectStore(s).getAll();q.onsuccess=()=>ok(q.result)}));d.close();return out.map(r=>({id:r.encounter_id,owner:r.owner_user_id,enc:!!r.ct,plain:JSON.stringify(r).includes('MK1110')}))},name);
async function run(kind){
  const tag=kind;const port=await freePort();let srv=await serve(port,false);
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext({viewport:{width:1280,height:900},...(kind==='webkit'?{}:{permissions:['microphone']})});
  const open=async(fault)=>{const p=await ctx.newPage();if(fault)await p.addInitScript(cut=>{let v;window.__SEAL_CALLS=0;Object.defineProperty(window,'nexaLocalSealS93',{configurable:true,get:()=>v,set:x=>{if(x&&typeof x.seal==='function'){const real=x.seal;x=Object.freeze({...x,seal:async(...a)=>{if(++window.__SEAL_CALLS>cut)throw new Error('INJECTED_INTERRUPTION');return real(...a)}})}v=x}})},CUT);p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());p.__errors=[];p.on('pageerror',e=>p.__errors.push(e.message));if(kind==='webkit')await p.addInitScript(syntheticMic);
    await p.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.getElementById('nfStart'));return p};
  try{
    // ---------- P1: flag OFF, legacy plaintext rows for A and B
    let p=await open();const orig={};
    const save=async(owner,n)=>{const out=[];for(let i=0;i<n;i++){if(i===0&&!(await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId())))await newCase(p);else if(i>0){await silentClear(p,'hda');await p.evaluate(()=>window.nexaEncounterAutosave18101.startNew('new_encounter'))}
      const id=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());const m=`MK1110-${stamp}-${owner}${i}`;await typeField(p,'hda',m);await waitLocal(p,id,m);out.push([id,m])}return out};
    for(const [id,m] of await save('A',NA))orig[id]=m;
    await silentClear(p,'hda');await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(900);
    await p.evaluate(()=>window.nexaEncounterAutosave18101.startNew('new_encounter').catch(()=>null));
    const origB={};for(const [id,m] of await save('B',NB))origB[id]=m;
    const leg1=await rows(p,LEG);assert.equal(leg1.filter(r=>r.owner===A).length,NA,tag+': P1 A legacy rows');assert.equal(leg1.filter(r=>r.owner===B).length,NB,tag+': P1 B legacy rows');
    assert.equal((await rows(p,SEAL)).length,0,tag+': P1 nothing sealed while the flag is off');
    await p.close();srv.close();
    // ---------- P2: flag ON, A, interrupted migration
    srv=await serve(port,true);p=await open(true);
    await p.evaluate(a=>window.__qa.switchUser(a),A);await p.waitForFunction(a=>window.currentProf?.id===a,A);await sleep(1200);
    assert.equal(await p.evaluate(()=>window.nexaEncounterAutosave18101.atRestEnabled(window.currentProf.id)),true,tag+': P2 at-rest actually applied');
    const cut=await p.evaluate(()=>window.nexaEncounterAutosave18101.migrateLegacy().catch(e=>({error:String(e.message)})));
    const sealedMid=(await rows(p,SEAL)).filter(r=>r.owner===A).length;
    assert.ok(sealedMid>0&&sealedMid<NA,tag+': P2 migration was genuinely interrupted (sealed '+sealedMid+'/'+NA+') '+JSON.stringify(cut));
    for(const [id,m] of Object.entries(orig)){const f=await p.evaluate(i=>window.nexaEncounterAutosave18101.get(i).then(r=>r&&r.fields&&r.fields.hda),id);assert.equal(f,m,tag+': P2 every A consultation still readable after interruption')}
    assert.equal((await rows(p,LEG)).filter(r=>r.owner===A).length,NA,tag+': P2 legacy rows untouched by the interrupted migration');
    // ---------- P3: page killed, new JS context, migration resumes
    await p.close();p=await open(false);await p.evaluate(a=>window.__qa.switchUser(a),A).catch(()=>null);await p.waitForFunction(a=>window.currentProf?.id===a,A);await sleep(900);
    const r1=await p.evaluate(()=>window.nexaEncounterAutosave18101.migrateLegacy());
    assert.equal(r1.autosave.failed,0,tag+': P3 no failures after resume '+JSON.stringify(r1.autosave));
    const r2=await p.evaluate(()=>window.nexaEncounterAutosave18101.migrateLegacy());assert.equal(r2.autosave.migrated,0,tag+': P3 idempotent second run');assert.equal(r2.autosave.exists,NA,tag+': P3 all A rows sealed');
    const sealed=await rows(p,SEAL);assert.equal(sealed.filter(r=>r.owner===A&&r.enc&&!r.plain).length,NA,tag+': P3 sealed rows carry no plaintext marker');assert.equal(sealed.filter(r=>r.owner===B).length,0,tag+': P3 B is never migrated by A');
    for(const [id,m] of Object.entries(orig)){const f=await p.evaluate(i=>window.nexaEncounterAutosave18101.get(i).then(r=>r.fields.hda),id);assert.equal(f,m,tag+': P3 content identical after migration')}
    // ---------- P4: explicit purge, A only, verified copies only
    await assert.rejects(p.evaluate(()=>window.nexaEncounterAutosave18101.purgeLegacyPlaintext({})),/PURGE_CONFIRM_REQUIRED/,tag+': purge requires explicit confirmation');
    const pr=await p.evaluate(()=>window.nexaEncounterAutosave18101.purgeLegacyPlaintext({confirm:true}));assert.equal(pr.autosave.deleted,NA,tag+': P4 A legacy rows purged '+JSON.stringify(pr.autosave));assert.equal(pr.autosave.kept,0);
    const leg4=await rows(p,LEG);assert.equal(leg4.filter(r=>r.owner===A).length,0,tag+': P4 no A plaintext left');assert.equal(leg4.filter(r=>r.owner===B).length,NB,tag+': P4 B legacy rows preserved (other owner)');
    for(const [id,m] of Object.entries(orig)){const f=await p.evaluate(i=>window.nexaEncounterAutosave18101.get(i).then(r=>r.fields.hda),id);assert.equal(f,m,tag+': P4 content identical after purge')}
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection|OWNER_|CHECKPOINT|INJECTED/.test(e));assert.deepEqual(real,[],tag+': page errors');
    console.log('PASS legacy migration',tag,JSON.stringify({interrupted:{sealedMid},resumed:r1.autosave,purged:pr.autosave}));return true;
  }catch(e){console.log('FAIL legacy migration',tag,String(e.stack||e.message).split('\n').slice(0,3).join(' | '));return false}
  finally{await browser.close();try{srv.close()}catch{}}
}
(async()=>{const kinds=which==='both'?['chromium','webkit']:[which];let ok=true;for(const k of kinds)ok=(await run(k))&&ok;console.log(ok?'S1110_LEGACY_MIGRATION_PASS':'S1110_LEGACY_MIGRATION_FAIL');process.exit(ok?0:1)})();
