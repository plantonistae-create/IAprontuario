/* S9.4 — REAL-PAGE e2e: the legacy localStorage clinical stores (nexa-v1897-history-<uid>, nexa-v1897-auditqueue-<uid>) are sealed with the per-owner vault key while the pilot is active.
 * Raw localStorage scans with a positive control; reload readback; A/B isolation; copy-only legacy migration (legacy plaintext kept until purgeLegacyPlaintext({confirm:true})); an unreadable envelope is never overwritten
 * and nothing falls back to plaintext; pilot OFF keeps the exact previous plaintext flow (no vault DB, no sealed key). Fixtures stand in for Supabase/AI; no hosted call; synthetic data. Usage: node tests/nexa-s94-localstorage-seal.e2e.cjs */
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1';
const stamp=Date.now().toString(36),M=n=>'MK94-'+n+'-'+stamp;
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

const HK=u=>'nexa-v1897-history-'+u,QK=u=>'nexa-v1897-auditqueue-'+u;
const rawLocal=p=>p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
const hits=(o,m)=>Object.entries(o).filter(([k,v])=>(k+'='+v).includes(m)).map(([k])=>k);
const ready=p=>p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaHistoryStoreS94&&window.nexaLocalSealS93);
async function main(){
  // ---------- pilot ON
  let {srv,port}=await serve({pilot:true});const {browser,ctx,mk}=await launch('chromium');
  try{
    let p=await mk(port);await ready(p);
    assert.equal(await p.evaluate(()=>window.nexaLocalAtRestActive(window.currentProf.id)),true,'pilot active');
    // positive control
    await p.evaluate(m=>localStorage.setItem('s94-control',m),M('CTRL'));assert.equal(hits(await rawLocal(p),M('CTRL')).length,1,'scanner finds a planted plaintext marker');await p.evaluate(()=>localStorage.removeItem('s94-control'));
    const ok=await p.evaluate(async([h,q])=>{window.__sf=[];addEventListener('nexa:local-seal-failed',e=>window.__sf.push(e.detail.code));const S=window.nexaHistoryStoreS94;const r1=await S.mirrorRows([{id:'s94-h1',fields:{hda:h},created_at:new Date().toISOString(),_local_pending:true}]);const r2=await S.queueAudit({id:'s94-h1',fields:{hda:q}},'offline');return[r1,r2]},[M('HIST'),M('AUDQ')]);
    assert.deepEqual(ok,[true,true],'durable sealed writes acknowledged '+JSON.stringify(await p.evaluate(()=>window.__sf)));
    let raw=await rawLocal(p);const uid=await p.evaluate(()=>window.currentProf.id);
    for(const m of[M('HIST'),M('AUDQ')])assert.deepEqual(hits(raw,m),[],'marker '+m+' absent from every localStorage key');
    assert.ok(raw[HK(uid)+'-s94']&&raw[QK(uid)+'-s94'],'sealed envelopes exist');assert.equal(raw[HK(uid)],undefined,'no plaintext history key created');assert.equal(raw[QK(uid)],undefined,'no plaintext queue key created');
    const env=JSON.parse(raw[HK(uid)+'-s94']);assert.deepEqual(Object.keys(env).sort(),['ct','iv','v']);
    // reload readback
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);
    const back=await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');await S.hydrate('auditqueue');return{h:S.rowsSync('history').map(r=>r.fields.hda),q:S.rowsSync('auditqueue').map(r=>r.row.fields.hda)}});
    assert.deepEqual(back,{h:[M('HIST')],q:[M('AUDQ')]},'readable after reload');
    // A/B isolation
    await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(600);
    const bView=await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');const w=await S.mirrorRows([{id:'s94-b1',fields:{hda:'B-'+1},created_at:new Date().toISOString()}]);return{rows:S.rowsSync('history').map(r=>r.id),w}});
    assert.deepEqual(bView.rows,['s94-b1']);assert.equal(bView.w,true);
    await p.evaluate(a=>window.__qa.switchUser(a),A);await p.waitForFunction(a=>window.currentProf?.id===a,A);await sleep(600);
    const aAgain=await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');return S.rowsSync('history').map(r=>r.id)});assert.deepEqual(aAgain,['s94-h1'],'A reads A again, B rows not visible');
    // cross-owner decrypt is impossible: B cannot open A's envelope
    const cross=await p.evaluate(async([a,b])=>{const S=window.nexaLocalSealS93,env=JSON.parse(localStorage.getItem('nexa-v1897-history-'+a+'-s94'));try{await S.openJson({ownerId:b,queue:'nexa-v1897-history',recordId:'nexa-v1897-history-'+a,seq:0},env);return'opened'}catch(e){return e.code||'err'}},[A,B]);assert.notEqual(cross,'opened','owner B cannot decrypt owner A envelope ('+cross+')');
    // legacy plaintext migration is copy-only; purge needs confirm and a verified sealed copy
    await p.evaluate(([k,m])=>localStorage.setItem(k,JSON.stringify([{id:'s94-legacy',fields:{hda:m},created_at:new Date().toISOString()}])),[HK(A),M('LEG')]);
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);
    const mig=await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');await new Promise(r=>setTimeout(r,400));return S.rowsSync('history').map(r=>r.id).sort()});assert.deepEqual(mig,['s94-h1','s94-legacy']);
    raw=await rawLocal(p);assert.ok(hits(raw,M('LEG')).includes(HK(A)),'legacy plaintext NOT deleted automatically');assert.ok(!hits(raw,M('LEG')).includes(HK(A)+'-s94'),'sealed copy holds no plaintext');
    assert.equal((await p.evaluate(()=>window.nexaHistoryStoreS94.purgeLegacyPlaintext())).reason,'CONFIRM_REQUIRED');assert.ok(hits(await rawLocal(p),M('LEG')).length>=1,'no purge without confirm');
    const purge=await p.evaluate(()=>window.nexaHistoryStoreS94.purgeLegacyPlaintext({confirm:true}));assert.ok(purge.purged>=1);assert.deepEqual(hits(await rawLocal(p),M('LEG')),[],'legacy plaintext purged only after confirm');
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);
    assert.deepEqual(await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');return S.rowsSync('history').map(r=>r.id).sort()}),['s94-h1','s94-legacy'],'sealed rows survive the purge');
    // unreadable envelope: never overwritten, never plaintext
    await p.evaluate(a=>{const k='nexa-v1897-history-'+a+'-s94',e=JSON.parse(localStorage.getItem(k));e.ct=e.ct.slice(0,-8)+'AAAAAAAA';localStorage.setItem(k,JSON.stringify(e));window.__bad=localStorage.getItem(k)},A);
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);
    const bad=await p.evaluate(async([m,a])=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');const r=await S.mirrorRows([{id:'s94-x',fields:{hda:m}}]);return{r,same:localStorage.getItem('nexa-v1897-history-'+a+'-s94')===window.__bad||'reloaded'}},[M('BAD'),A]);
    assert.equal(bad.r,false,'write refused when the sealed store is unreadable');raw=await rawLocal(p);assert.deepEqual(hits(raw,M('BAD')),[],'unreadable store: nothing falls back to plaintext');
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],'page errors');
    console.log('PASS s94 localStorage seal (pilot ON): sealed, readback, A/B, migration copy-only, purge confirm, unreadable fail-closed');
  }finally{await browser.close();srv.close()}
  // ---------- pilot OFF: exact previous plaintext flow
  ({srv,port}=await serve({pilot:false}));const L=await launch('chromium');
  try{
    const p=await L.mk(port);await ready(p);assert.equal(await p.evaluate(()=>window.nexaLocalAtRestActive(window.currentProf.id)),false);
    await p.evaluate(async m=>{await window.nexaHistoryStoreS94.mirrorRows([{id:'s94-off',fields:{hda:m},created_at:new Date().toISOString()}])},M('OFF'));
    const raw=await rawLocal(p),uid=await p.evaluate(()=>window.currentProf.id);assert.ok(hits(raw,M('OFF')).includes(HK(uid)),'pilot OFF: previous plaintext flow unchanged');assert.equal(raw[HK(uid)+'-s94'],undefined,'pilot OFF: no sealed key');
    const names=await p.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));assert.deepEqual(names.filter(n=>/s93|audio-checkpoint|nexa-audio/i.test(n)),[],'pilot OFF: no vault database');
    console.log('PASS s94 localStorage seal (pilot OFF unchanged)');
  }finally{await L.browser.close();srv.close()}
  console.log('S94_LOCALSTORAGE_SEAL_PASS');
}
main().catch(e=>{console.error('S94_LOCALSTORAGE_SEAL_FAIL',e&&e.stack||e);process.exit(1)});
