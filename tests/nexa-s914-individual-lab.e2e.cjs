/* S9.14 (derived from the S9.13 lab) — INDIVIDUAL SCOPE + RECOVERY UI + INDICATORS. Original S9.13 description: FULL LAB FLOW of remote versioned preservation: REAL page + REAL M1/M2 migrations on a disposable local PostgreSQL 16 (nothing hosted, nothing paid, synthetic data only).
 * Page: pilot ON + remotePreservation=true + assistAuthority=true (served copy of index.html only; repository defaults stay false). Supabase REST/Auth/AI = the existing fixture; the nexa_assist_* / nexa_capture_*
 * RPCs of the page's own adapters are bridged to the lab database under the signed-in user's identity (auth.uid() shim); audio-backup is answered 503 AUDIO_BACKUP_DISABLED (no audio egress).
 * Per physician: consult -> original transcript -> two corrections -> explicit "Salvar revisão" -> encrypted local queue -> M2 append (ACK) -> server readback + verify_chain -> recovery on a fresh device.
 * Isolation: TWO physicians with ACTIVE clinical access (A,B) + one without (Z): cross reads empty, cross append refused, per-owner chains, revoked grant blocks appends. Usage: node tests/nexa-s913-m2-lab.e2e.cjs */
const {chromium}=require('playwright');
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const A='aaaaaaaa-0000-4000-8000-0000000000a1',B='bbbbbbbb-0000-4000-8000-0000000000b1',Z='cccccccc-0000-4000-8000-0000000000c1';
const BRIDGE=`(()=>{const orig=window.supabase.createClient;window.supabase.createClient=(u,k,o)=>{const c=orig(u,k,o),r=c.rpc;c.rpc=async(name,args)=>{if(/^nexa_(assist|capture)_/.test(name)){try{const data=await window.__pgRpc(name,args||{},(typeof currentProf!=='undefined'&&currentProf&&currentProf.id)||null);return{data,error:null}}catch(e){return{data:null,error:{code:'P0001',message:String(e&&e.message).slice(0,80)}}}}return r.call(c,name,args)};return c};
 const f=window.fetch;window.fetch=async(u,i)=>{const s=String((u&&u.url)||u);if(s.includes('/functions/v1/audio-backup')){window.__audioBackupAttempts=(window.__audioBackupAttempts||0)+1;return new Response(JSON.stringify({error:'AUDIO_BACKUP_DISABLED'}),{status:503,headers:{'content-type':'application/json'}})}return f.call(window,u,i)}})();`;
const syntheticMic=()=>{const fake=async()=>{const c=new (window.AudioContext||window.webkitAudioContext)();(window.__ctxs=window.__ctxs||[]).push(c);c.resume().catch(()=>{});const o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream};try{Object.defineProperty(MediaDevices.prototype,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}try{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:fake,configurable:true,writable:true})}catch{}};



async function main(){
  const {startLab}=await import('./lab/s913-pg-lab.mjs');const lab=startLab(root);
  const calls={};const rpc=(sub,name,args)=>{(calls[sub]=calls[sub]||[]).push(name);return lab.rpc(sub,name,args)};
  lab.addUser(A,'Medico A',true);lab.addUser(B,'Medico B',true);lab.addUser(Z,'Medico C fora do piloto',true);
  lab.applyProposal('supabase/proposals/S914/pilot_scope_and_list.PROPOSAL.sql');lab.psql(`insert into nexa_assist.pilot_enrollment(owner_id,note) values ('${A}','lab'),('${B}','lab');`);
  const server=http.createServer((req,res)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let body=fs.readFileSync(full);if(file==='/index.html'){let h=require('./helpers/pilot.cjs').apply(body.toString(),{ids:[A,B]});if(!h.includes('assistAuthority:false,remotePreservation:false'))throw new Error('flags marker missing');h=h.replace('assistAuthority:false,remotePreservation:false','assistAuthority:true,remotePreservation:true');body=h.replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script><script>'+BRIDGE+'</script>')}
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(body)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const report={};
  const open=async(ctx,as)=>{const page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('dialog',d=>d.accept());page.__errors=[];page.on('pageerror',e=>page.__errors.push(e.message));await page.exposeFunction('__pgRpc',(name,args,sub)=>rpc(sub,name,args));
    await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&window.nexaCaptureV516&&window.nexaTranscriptV524&&window.nexaRemoteRecoveryS914&&document.getElementById('nfStart'));
    if(as&&as!==A){await page.evaluate(b=>window.__qa.switchUser(b),as);await page.waitForFunction(b=>window.currentProf?.id===b,as);await sleep(1500)}return page};
  const consult=async(p,tag,{expectBlocked=false,plain=false}={})=>{
    if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();
    await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId());
    await p.locator('#consent').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    await p.locator('#nfStart').click();
    if(expectBlocked){await sleep(3000);assert.equal(await p.evaluate(()=>document.getElementById('recBtn')?.classList.contains('recording')),false,'recording did not start');return{blocked:true}}
    await p.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'));
    const enc=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());await p.waitForFunction(()=>window.__qa.channels.length>0,null,{timeout:20000});
    await p.evaluate(([t,id])=>{const ch=window.__qa.channels.at(-1);ch.receive({data:JSON.stringify({type:'input_audio_buffer.committed',item_id:id})});ch.receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript:t})})},['Paciente refere cefaleia desde ontem. Nega febre. ('+tag+')','i'+tag]);
    await sleep(400);await p.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
    await p.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent||''));
    await p.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
    let orig='',c1='';if(!plain){
    await p.evaluate(()=>{document.getElementById('nexaTranscriptPanel').open=true});orig=await p.locator('#nexaTranscriptText').inputValue();
    await p.locator('#nexaTranscriptEdit').click();c1=orig.replace('cefaleia desde hoje','cefaleia desde ontem')+' (corr '+tag+')';await p.locator('#nexaTranscriptText').fill(c1);await p.locator('#nexaTranscriptSave').click();
    await p.waitForFunction(()=>/Correção 1 registrada/.test(document.getElementById('nexaTranscriptState')?.innerText||''),null,{timeout:30000});
    }
    const exam='Exame '+tag+' '+Date.now().toString(36);await p.locator('.field[data-key="exame_fisico"] textarea').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},exam);
    await p.locator('#updateHistoryBtn').click();return{enc,orig,c1,exam,blocked:false}};
  const waitChain=async(sub,enc,pred,ms=40000)=>{const t0=Date.now();let c=[];while(Date.now()-t0<ms){c=lab.rpc(sub,'nexa_capture_read_chain',{p_encounter:enc})||[];if(pred(c))return c;await sleep(700)}throw new Error('chain predicate not met: '+c.map(r=>r.kind).join(','))};
  const chips=p=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#nexaRemoteTextStatus .nexa-rt-chip')].map(c=>[c.dataset.k,c.dataset.on==='1'])));
  try{
    const ctxA=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pa=await open(ctxA,A);
    await pa.waitForFunction(()=>window.nexaCaptureV516.configured());
    // ---- scope: pilot A is in scope
    await pa.waitForFunction(()=>{const s=document.getElementById('nexaRemoteTextStatus'),b=document.getElementById('nexaRemoteRecoveryBtn');return s&&b&&!s.hidden&&!b.hidden},null,{timeout:30000});
    assert.deepEqual(await pa.evaluate(()=>({status:!document.getElementById('nexaRemoteTextStatus').hidden,btn:!document.getElementById('nexaRemoteRecoveryBtn').hidden,audio:window.nexaClinicalRuntime18121.appConfig.remoteAudioBackup===true})),{status:true,btn:true,audio:false},'pilot A: indicators and recovery visible; audio backup flag stays off');
    const V=await consult(pa,'A');const chainA=await waitChain(A,V.enc,c=>c.some(r=>r.kind==='physician_edit'&&r.payload.physician_review===true)&&c.some(r=>r.kind==='transcript_corrected'));
    // ---- real indicators (current encounter): local + confirmed remote + recovery, no pending, no failure
    await pa.waitForFunction(()=>{const c=[...document.querySelectorAll('#nexaRemoteTextStatus .nexa-rt-chip')];return c.length===5&&c.find(x=>x.dataset.k==='remote').dataset.on==='1'},null,{timeout:30000});
    const ch=await chips(pa);assert.deepEqual(ch,{local:true,pending:false,remote:true,failure:false,recovery:true},'indicators: confirmed remotely');
    assert.match(await pa.locator('#nexaRemoteTextStatus').innerText(),/não é backup de áudio/i,'text preservation is labelled as NOT an audio backup');
    // pending: server refuses (un-enroll A) -> the next edit stays queued locally and the indicator says so; nothing is shown as confirmed
    lab.psql(`update nexa_assist.pilot_enrollment set revoked_at=now() where owner_id='${A}';`);
    await pa.locator('.field[data-key="exame_fisico"] textarea').evaluate(el=>{el.value=el.value+' [pendente '+Date.now()+']';el.dispatchEvent(new Event('input',{bubbles:true}))});await pa.locator('#updateHistoryBtn').click();
    await pa.waitForFunction(()=>{const c=document.querySelector('#nexaRemoteTextStatus .nexa-rt-chip[data-k="pending"]');return c&&c.dataset.on==='1'},null,{timeout:30000});
    const chP=await chips(pa);assert.equal(chP.pending,true);assert.equal(chP.remote,false,'never "confirmed" while something is pending');assert.equal(chP.local,true);
    // failure indicator on a real local-save failure event
    await pa.evaluate(()=>window.dispatchEvent(new CustomEvent('nexa:encounter-local-save-failed',{detail:{reason:'lab',code:'LOCAL_LAB'}})));assert.equal((await chips(pa)).failure,true,'failure indicator');
    lab.psql(`update nexa_assist.pilot_enrollment set revoked_at=null where owner_id='${A}';`);
    await pa.waitForFunction(async()=>(await window.nexaCaptureV516.pending()).length===0,null,{timeout:90000});   // queue drains after re-enrollment (idempotent retry)
    report.indicators={confirmed:ch,pending:chP};
    // ---- recovery UI on the same device
    await pa.locator('#nexaRemoteRecoveryBtn').click();await pa.waitForSelector('#nexaRRList button[data-enc]');
    const listed=await pa.evaluate(()=>[...document.querySelectorAll('#nexaRRList button[data-enc]')].map(b=>b.dataset.enc));assert.ok(listed.includes(V.enc),'listed (server listing)');assert.deepEqual(listed,lab.rpc(A,'nexa_capture_list',{p_limit:50}).map(x=>x.encounter_id));
    await pa.locator('#nexaRRList button[data-enc="'+V.enc+'"]').click();await pa.waitForSelector('#nexaRRRestore');
    assert.match(await pa.locator('#nexaRRDetail').innerText(),/Integridade: verificada/);assert.match(await pa.locator('#nexaRRDetail').innerText(),/Original da transcrição[\s\S]*Correção 1[\s\S]*Revisão do médico/);
    await pa.locator('#nexaRRDetail button[data-seq]').first().click();assert.ok((await pa.locator('#nexaRRView').inputValue()).length>0);
    const api=await pa.evaluate(async e=>{const R=window.nexaRemoteRecoveryS914,i=await R.inspect(e);return{orig:i.versions.original.payload.text,integrity:i.integrity,n:i.records}},V.enc);assert.equal(api.orig,V.orig,'ORIGINAL transcript recovered unchanged');assert.equal(api.integrity,'ok');
    // same content already local -> no-op; after a local edit the remote version must NOT overwrite
    await waitChain(A,V.enc,c=>c.some(r=>r.kind==='physician_edit'&&r.payload.physician_review===true&&String(r.payload.fields?.exame_fisico).includes('[pendente')),90000);await pa.waitForFunction(async()=>(await window.nexaCaptureV516.pending()).length===0,null,{timeout:60000});await sleep(1500);
    const lastRev=()=>lab.rpc(A,'nexa_capture_read_chain',{p_encounter:V.enc}).filter(r=>r.kind==='physician_edit'&&r.payload.physician_review===true).at(-1).payload.fields.exame_fisico;const EXREM=lastRev();assert.ok(EXREM.startsWith(V.exam),'latest remote review = the physician-approved exam incl. the later (drained) edit');
    const r1=await pa.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e),V.enc);assert.ok(['already_present','local_differs_kept'].includes(r1.status),'no silent overwrite ('+r1.status+')');
    await pa.locator('.field[data-key="exame_fisico"] textarea').evaluate(el=>{el.value='EDICAO LOCAL NOVA';el.dispatchEvent(new Event('input',{bubbles:true}))});await pa.evaluate(()=>window.nexaEncounterAutosave18101.preserve('lab',{sync:false}));
    const r2=await pa.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e),V.enc);assert.equal(r2.status,'local_differs_kept');
    assert.equal((await pa.evaluate(e=>window.nexaEncounterAutosave18101.get(e),V.enc)).fields.exame_fisico,'EDICAO LOCAL NOVA','local version untouched');
    const r3=await pa.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e,{asCopy:true}),V.enc);assert.equal(r3.status,'restored_as_copy');assert.notEqual(r3.local_id,V.enc);
    const copy=await pa.evaluate(id=>window.nexaEncounterAutosave18101.get(id),r3.local_id);assert.equal(copy.fields.exame_fisico,EXREM,'copy carries the physician-approved remote exam');assert.equal(copy.processing_meta.restored_from.encounter_id,V.enc);
    const r4=await pa.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e,{asCopy:true}),V.enc);assert.equal(r4.status,'already_restored');assert.equal(r4.as,r3.local_id,'no duplicate copy');
    report.recovery_same_device={listed:true,integrity:'ok',original_equal:true,local_kept:true,copy_once:true};
    // ---- fresh device: restore without local record + encrypted export
    const ctxF=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pf=await open(ctxF,A);await pf.waitForFunction(()=>window.nexaCaptureV516.configured());
    const f1=await pf.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e),V.enc);assert.equal(f1.status,'restored');
    assert.equal((await pf.evaluate(e=>window.nexaEncounterAutosave18101.get(e),V.enc)).fields.exame_fisico,EXREM);
    const f2=await pf.evaluate(e=>window.nexaRemoteRecoveryS914.restore(e),V.enc);assert.ok(['already_restored','already_present'].includes(f2.status),'idempotent restore ('+f2.status+')');
    assert.equal((await pf.evaluate(()=>window.nexaEncounterAutosave18101.all())).filter(r=>r.encounter_id===V.enc).length,1,'no duplicated local record');
    const blob=await pf.evaluate(e=>window.nexaRemoteRecoveryS914.exportEncrypted(e,'senha-de-teste-longa-1'),V.enc);const o=JSON.parse(blob);
    assert.ok(!blob.includes(V.orig)&&!blob.includes(EXREM),'export is ciphertext');assert.equal(o.header.trainingAuthorized,false);assert.equal(o.header.audio_included,false);
    const dec=await (async()=>{const te=new TextEncoder(),b=s=>Uint8Array.from(Buffer.from(s,'base64'));const base=await crypto.webcrypto.subtle.importKey('raw',te.encode('senha-de-teste-longa-1'),'PBKDF2',false,['deriveKey']);const key=await crypto.webcrypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b(o.header.salt),iterations:o.header.iterations},base,{name:'AES-GCM',length:256},false,['decrypt']);return JSON.parse(Buffer.from(await crypto.webcrypto.subtle.decrypt({name:'AES-GCM',iv:b(o.header.iv),additionalData:te.encode(JSON.stringify(o.header))},key,b(o.ct))).toString())})();
    assert.equal(dec.chain.length,lab.rpc(A,'nexa_capture_read_chain',{p_encounter:V.enc}).length);assert.equal(o.header.records,dec.chain.length);assert.equal(dec.chain.find(r=>r.kind==='transcript_final').payload.text,V.orig);
    await assert.rejects(pf.evaluate(e=>window.nexaRemoteRecoveryS914.exportEncrypted(e,'curta'),V.enc),/PASSPHRASE_TOO_SHORT/);
    report.recovery_fresh_device={restored:true,idempotent:true,export_decrypts:true};
    // ---- S10.3 Radar events travelled through the SAME encrypted queue -> M2 chain: server-verified, schema v2, identity bound, Core views buildable, no training eligibility
    {const ch=lab.rpc(A,'nexa_capture_read_chain',{p_encounter:V.enc}),ver=lab.rpc(A,'nexa_capture_verify_chain',{p_encounter:V.enc});
     const {buildViews}=await import('../scripts/s103-core-view.mjs'),{validateRadarEvent}=await import('../scripts/s103-validate-radar-event.mjs');
     const rad=ch.filter(r=>r.kind==='radar'&&r.payload.schema==='nexa.radar.event.v2');assert.ok(rad.length>=3,'radar v2 events present in the M2 chain');
     for(const r of rad)assert.ok(validateRadarEvent(r.payload).ok,'schema: '+JSON.stringify(validateRadarEvent(r.payload).errors));
     assert.equal(ver.valid,true,'server verify_chain');
     const views=buildViews(ch.map(r=>({...r,encounter_id:V.enc})),{salt:'lab-salt-0123456789',serverVerified:ver.valid===true});
     assert.ok(views.radar.length>=3&&views.asr.length>=1&&views.clinical.length>=1);assert.ok([...views.asr,...views.radar,...views.clinical,...views.quality].every(x=>x.training_eligible===false&&x.label===null));assert.ok(!JSON.stringify(views).includes(V.enc)&&!JSON.stringify(views).includes(A));
     assert.deepEqual(lab.rpc(B,'nexa_capture_read_chain',{p_encounter:V.enc}),[],'radar events are isolated per owner');
     report.radar_core={radar_events:rad.length,views:{asr:views.asr.length,radar:views.radar.length,clinical:views.clinical.length,quality:views.quality.length},server_verified:true,training_eligible_rows:0};}
    // ---- second pilot physician B: own chain, cross isolation; B un-enrolled => recording blocked by the server (fail closed), others untouched
    const ctxB=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pb=await open(ctxB,B);await pb.waitForFunction(()=>window.nexaCaptureV516.configured());
    const W=await consult(pb,'B');const chainB=await waitChain(B,W.enc,c=>c.some(r=>r.kind==='physician_edit'&&r.payload.physician_review===true));
    assert.deepEqual(lab.rpc(B,'nexa_capture_read_chain',{p_encounter:V.enc}),[]);assert.deepEqual(lab.rpc(A,'nexa_capture_read_chain',{p_encounter:W.enc}),[]);assert.ok(!JSON.stringify(chainB).includes('(A)'));
    assert.deepEqual(lab.rpc(B,'nexa_capture_list',{p_limit:50}).map(x=>x.encounter_id),[W.enc],'B lists only its own');
    lab.psql(`update nexa_assist.pilot_enrollment set revoked_at=now() where owner_id='${B}';`);
    await pb.evaluate(()=>document.getElementById('resetBtn').click());await sleep(500);
    for(let t=0;t<30;t++){await pb.locator('#resetBtn').evaluate(el=>el.click()).catch(()=>{});if(await pb.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}
    const blocked=await consult(pb,'B2',{expectBlocked:true});assert.equal(blocked.blocked,true,'pilot physician NOT enrolled on the server: recording refused (fail closed), server decides');assert.ok(Number(lab.psql(`select count(*) from nexa_assist.events where actor='${B}' and outcome='denied_pilot_not_enrolled'`))>=1,'the server recorded the denial PILOT_NOT_ENROLLED');
    report.server_scope={enrolled_ok:true,unenrolled_blocked:'PILOT_NOT_ENROLLED -> recording not started'};
    // ---- physician OUTSIDE the pilot (active clinical, not in pilot hashes, not enrolled): exact previous flow, zero authority/capture traffic, no UI
    const ctxC=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pc=await open(ctxC,Z);
    assert.deepEqual(await pc.evaluate(()=>({status:!document.getElementById('nexaRemoteTextDock'),btn:!document.getElementById('nexaRemoteRecoveryBtn'),pilot:window.nexaLocalAtRestActive(window.currentProf.id)})),{status:true,btn:true,pilot:false},'non-pilot: no remote UI, no pilot');
    const before=(calls[Z]||[]).length;const X=await consult(pc,'C',{plain:true});await sleep(2500);
    assert.equal((calls[Z]||[]).length,before,'non-pilot physician: ZERO nexa_assist/nexa_capture calls');assert.equal(lab.psql(`select count(*) from nexa_capture.records where owner_id='${Z}'`),'0');assert.equal(lab.psql(`select count(*) from nexa_assist.events where actor='${Z}'`),'0');
    assert.equal(await pc.evaluate(()=>window.__qa.rpcNames.filter(n=>/^nexa_(assist|capture)_/.test(n)).length),0);
    assert.ok(X.enc&&!X.blocked,'non-pilot consultation completed normally');
    report.non_pilot={authority_calls:0,capture_rows:0,events:0,flow:'unchanged'};
    const real=[pa,pf,pb,pc].flatMap(p=>p.__errors).filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],'page errors');
    console.log('S914_LAB_PASS '+JSON.stringify(report));
  }finally{await browser.close().catch(()=>{});server.close();lab.stop()}
}
main().catch(e=>{console.error('S914_LAB_FAIL',e&&e.stack||e);process.exit(1)});
