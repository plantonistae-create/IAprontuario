/* S11.6 — REAL-PAGE e2e for the Codex S10.16 finding (autosave-owner-recovery review patch).
 * Defect A: after an in-tab account switch (A -> B) the local facade (`nexaEncounterAutosave18101.get/all`) must never return A's clinical content to B.
 * Defect B: a PASSIVE save (pagehide/logout/navigation/before_reset…) with an empty form must not overwrite the same owner's already-saved meaningful draft;
 *           an EXPLICIT edit (reason `input`) must still be able to clear fields.
 * Chromium + WebKit, desktop + mobile viewport (emulated, NOT physical-device evidence), at-rest encryption flag ON and OFF, fixtures for Supabase/AI only, synthetic data only, no hosted call.
 * Usage: node tests/nexa-s116-owner-recovery.e2e.cjs [chromium|webkit|both] */
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const tenSrc=fs.readFileSync(path.join(__dirname,'nexa-ten-visits.main.e2e.cjs'),'utf8');
const syntheticMic=eval('('+tenSrc.match(/const syntheticMic=(\(\)=>\{[\s\S]*?\n)/)[1].replace(/;\s*$/,'')+')');
const which=process.argv[2]||'both',sleep=ms=>new Promise(r=>setTimeout(r,ms)),A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1';
const stamp=Date.now().toString(36),N=3;
function serve(flag){
  return new Promise(res=>{
    const srv=http.createServer((req,rs)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){rs.writeHead(403).end();return}
      try{let body=fs.readFileSync(full);
        if(file==='/index.html'){let h=require('./helpers/pilot.cjs').apply(body.toString(),{mode:'on'});
          if(flag===false){if(!h.includes('localAtRestEncryption:true'))throw new Error('flag marker missing');h=h.replace('localAtRestEncryption:true','localAtRestEncryption:false')}
          body=h.replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script>')}
        rs.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');rs.end(body)}catch{rs.writeHead(404).end()}});
    srv.listen(0,'127.0.0.1',()=>res({srv,port:srv.address().port}));
  });
}
const newCase=async p=>{if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId())};
const typeField=(p,key,v)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate((el,m)=>{el.value=m;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
const silentClear=(p,key)=>p.locator('.field[data-key="'+key+'"] textarea').evaluate(el=>{el.value=''});   // no input event: what a reset / logout path leaves behind
const waitLocal=async(p,enc,mark)=>{for(let i=0;i<150;i++){const ok=await p.evaluate(async([e,m])=>{try{const r=(await window.nexaEncounterAutosave18101.all()).find(x=>x.encounter_id===e);return !!r&&JSON.stringify(r.fields).includes(m)}catch{return false}},[enc,mark]);if(ok)return;await sleep(100)}throw new Error('local save not observed '+enc)};
async function run(kind,flag,mobile){
  const tag=`${kind}/${mobile?'mobile':'desktop'}/atrest-${flag?'on':'off'}`;
  const {srv,port}=await serve(flag);
  const browser=await (kind==='webkit'?webkit:chromium).launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const viewport=mobile?{width:393,height:852}:(kind==='webkit'?{width:1280,height:900}:{width:1440,height:1000});
  const ctx=await browser.newContext({viewport,...(kind==='webkit'?{}:{permissions:['microphone']}),...(mobile?{hasTouch:true,isMobile:kind!=='firefox'}:{})});
  try{
    const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('dialog',d=>d.accept());p.__errors=[];p.on('pageerror',e=>p.__errors.push(e.message));
    if(kind==='webkit')await p.addInitScript(syntheticMic);
    await p.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&document.getElementById('nfStart'));
    // ---- owner A saves N consultations
    const ids=[],marks=[];
    for(let i=0;i<N;i++){
      if(i===0)await newCase(p);else{await silentClear(p,'hda');await p.evaluate(()=>window.nexaEncounterAutosave18101.startNew('new_encounter'))}
      const id=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());const m=`MK116-${stamp}-${i}-HDA`;
      await typeField(p,'hda',m);await waitLocal(p,id,m);ids.push(id);marks.push(m);if(new Set(ids).size!==ids.length)throw new Error("test setup: newCase did not rotate encounter "+JSON.stringify(ids));
    }
    // ---- effective protection, measured on the stored bytes (a configured flag is NOT evidence of applied encryption)
    const eff=await p.evaluate(async()=>{const api=window.nexaEncounterAutosave18101;const rows=async n=>{if(!(await indexedDB.databases()).some(d=>d.name===n))return 0;const d=await new Promise((ok,bad)=>{const r=indexedDB.open(n);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});let c=0;for(const st of d.objectStoreNames)c+=await new Promise(ok=>{const q=d.transaction(st,'readonly').objectStore(st).count();q.onsuccess=()=>ok(q.result)});d.close();return c};
      return{applied:api.atRestEnabled(window.currentProf.id),sealed:await rows(api.ENC_DB),legacy:await rows(api.DB)}});
    if(flag){assert.equal(eff.applied,true,`${tag}: at-rest protection is actually applied`);assert.ok(eff.sealed>=N,`${tag}: sealed rows present (${JSON.stringify(eff)})`);assert.equal(eff.legacy,0,`${tag}: no plaintext legacy rows`)}
    else{assert.equal(eff.applied,false,`${tag}: at-rest protection is actually inactive`);assert.ok(eff.legacy>=N,`${tag}: legacy rows present (${JSON.stringify(eff)})`);assert.equal(eff.sealed,0,`${tag}: no sealed rows`)}
    // ---- A -> B in the same tab
    await p.evaluate(b=>window.__qa.switchUser(b),B);await p.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(1200);
    const iso=await p.evaluate(async ids=>{const api=window.nexaEncounterAutosave18101;const all=await api.all();const gets=[];for(const id of ids){try{gets.push(await api.get(id))}catch(e){gets.push({error:String(e.message||e)})}}
      return{allIds:all.map(r=>r.encounter_id),allJson:JSON.stringify(all),getJson:JSON.stringify(gets)}},ids);
    for(const id of ids)assert.equal(iso.allIds.includes(id),false,`${tag}: all() lists no consultation of A for B`);
    for(const m of marks){assert.equal(iso.allJson.includes(m),false,`${tag}: all() carries no A content`);assert.equal(iso.getJson.includes(m),false,`${tag}: get() carries no A content`)}
    // ---- back to A: nothing was lost, content intact
    await p.evaluate(a=>window.__qa.switchUser(a),A);await p.waitForFunction(a=>window.currentProf?.id===a,A);await sleep(1000);
    for(let i=0;i<N;i++){const r=await p.evaluate(id=>window.nexaEncounterAutosave18101.get(id).then(x=>x&&x.fields&&x.fields.hda),ids[i]);assert.equal(r,marks[i],`${tag}: A reads own consultation ${i} intact (got ${JSON.stringify(r)})`)}
    // ---- passive empty save keeps the meaningful draft (same owner, same encounter)
    const last=ids[N-1],lastMark=marks[N-1];
    await p.evaluate(id=>window.nexaEncounterAutosave18101.adoptExisting(id),last);
    await silentClear(p,'hda');
    for(const reason of ['pagehide','navigation','logout','hidden','before_reset']){
      await p.evaluate(r=>window.nexaEncounterAutosave18101.preserve(r,{sync:false}).catch(e=>String(e.message)),reason);
      const keep=await p.evaluate(id=>window.nexaEncounterAutosave18101.get(id).then(x=>x&&x.fields&&x.fields.hda),last);
      assert.equal(keep,lastMark,`${tag}: passive "${reason}" with an empty form keeps the saved draft`);
    }
    // ---- explicit edit still clears (physician intent is honoured)
    await typeField(p,'hda','');await sleep(1200);
    await p.evaluate(()=>window.nexaEncounterAutosave18101.preserve('input',{sync:false}).catch(e=>String(e.message)));
    const cleared=await p.evaluate(id=>window.nexaEncounterAutosave18101.get(id).then(x=>x&&x.fields&&x.fields.hda),last);
    assert.equal(String(cleared||''),'',`${tag}: explicit clearing is still honoured (got ${JSON.stringify(cleared)})`);
    // ---- reload: earlier consultations survive
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101);await sleep(800);
    for(let i=0;i<N-1;i++){const r=await p.evaluate(id=>window.nexaEncounterAutosave18101.get(id).then(x=>x&&x.fields&&x.fields.hda),ids[i]);assert.equal(r,marks[i],`${tag}: consultation ${i} survives reload`)}
    const real=p.__errors.filter(e=>!/ResizeObserver|Non-Error promise rejection|OWNER_|CHECKPOINT/.test(e));assert.deepEqual(real,[],`${tag}: page errors`);
    console.log('PASS',tag);return true;
  }catch(e){console.log('FAIL',tag,String(e.message).split('\n')[0]);return false}
  finally{await browser.close();srv.close()}
}
(async()=>{
  const kinds=which==='both'?['chromium','webkit']:[which];let ok=true;
  for(const k of kinds)for(const mobile of [false,true])for(const flag of [true,false])ok=(await run(k,flag,mobile))&&ok;
  console.log(ok?'S116_OWNER_RECOVERY_PASS':'S116_OWNER_RECOVERY_FAIL');process.exit(ok?0:1);
})();
