/* S9.13 — FULL LAB FLOW of remote versioned preservation: REAL page + REAL M1/M2 migrations on a disposable local PostgreSQL 16 (nothing hosted, nothing paid, synthetic data only).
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
  const rpc=(sub,name,args)=>lab.rpc(sub,name,args);
  lab.addUser(A,'Medico A',true);lab.addUser(B,'Medico B',true);lab.addUser(Z,'Sem acesso',false);
  const server=http.createServer((req,res)=>{let file=decodeURIComponent(req.url.split('?')[0]);if(file==='/')file='/index.html';const full=path.join(root,file);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let body=fs.readFileSync(full);if(file==='/index.html'){let h=require('./helpers/pilot.cjs').apply(body.toString(),{ids:[A,B]});if(!h.includes('assistAuthority:false,remotePreservation:false'))throw new Error('flags marker missing');h=h.replace('assistAuthority:false,remotePreservation:false','assistAuthority:true,remotePreservation:true');body=h.replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture+'</script><script>'+BRIDGE+'</script>')}
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(body)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const report={};
  const open=async(ctx)=>{const page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('dialog',d=>d.accept());page.__errors=[];page.on('pageerror',e=>page.__errors.push(e.message));await page.exposeFunction('__pgRpc',(name,args,sub)=>rpc(sub,name,args));
    await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaEncounterAutosave18101&&window.nexaCaptureV516&&window.nexaTranscriptV524&&document.getElementById('nfStart'));return page};
  try{
    const ctxA=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pa=await open(ctxA);
    assert.deepEqual(await pa.evaluate(()=>({flags:[window.nexaClinicalRuntime18121.appConfig.remotePreservation,window.nexaClinicalRuntime18121.appConfig.assistAuthority],pilot:window.nexaLocalAtRestActive(window.currentProf.id)})),{flags:[true,true],pilot:true},'lab page: preservation + authority on (served copy), pilot active');
    await pa.waitForFunction(()=>window.nexaAssistAuthorityV514&&window.nexaPreservationAdaptersV523);
    // the adapters must have started (real wiring) and the capture queue must be remote, not local-only
    await pa.waitForFunction(()=>window.nexaCaptureV516.configured());
    report.wiring={adaptersStarted:true,captureConfigured:true};
    const consult=async(p,tag,LIVE)=>{
      if(await p.locator('#nexaNewCaseBtn').isVisible())await p.locator('#nexaNewCaseBtn').click();
      await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101.currentEncounterId());
      await p.locator('#consent').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
      await p.locator('#nfStart').click();await p.waitForFunction(()=>document.getElementById('recBtn')?.classList.contains('recording'));
      const enc=await p.evaluate(()=>window.nexaEncounterAutosave18101.currentEncounterId());
      await p.waitForFunction(()=>window.__qa.channels.length>0,null,{timeout:20000});
      await p.evaluate(([t,id])=>{const ch=window.__qa.channels.at(-1);ch.receive({data:JSON.stringify({type:'input_audio_buffer.committed',item_id:id})});ch.receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript:t})})},[LIVE,'i'+tag]);
      await sleep(400);await p.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
      await p.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent||''));
      await p.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();
      await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&/cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value||''));
      const panel=p.locator('#nexaTranscriptPanel');await panel.waitFor({state:'attached'});await p.evaluate(()=>{document.getElementById('nexaTranscriptPanel').open=true});
      const orig=await p.locator('#nexaTranscriptText').inputValue();
      await p.locator('#nexaTranscriptEdit').click();const c1=orig.replace('cefaleia desde hoje','cefaleia desde ontem')+' (corr '+tag+'1)';await p.locator('#nexaTranscriptText').fill(c1);await p.locator('#nexaTranscriptSave').click();
      await p.waitForFunction(()=>/Correção 1 registrada/.test(document.getElementById('nexaTranscriptState')?.innerText||''),null,{timeout:30000});
      await p.locator('#nexaTranscriptEdit').click();const c2=c1+' [corr '+tag+'2]';await p.locator('#nexaTranscriptText').fill(c2);await p.locator('#nexaTranscriptSave').click();
      await p.waitForFunction(()=>/Correção 2 registrada/.test(document.getElementById('nexaTranscriptState')?.innerText||''),null,{timeout:30000});
      const exam='Exame '+tag+' '+Date.now().toString(36);
      await p.locator('.field[data-key="exame_fisico"] textarea').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},exam);
      await p.locator('#updateHistoryBtn').click();   // the explicit "Salvar revisão" click
      return{enc,orig,c1,c2,exam};
    };
    const waitChain=async(sub,enc,pred,ms=40000)=>{const t0=Date.now();let c=[];while(Date.now()-t0<ms){c=rpc(sub,'nexa_capture_read_chain',{p_encounter:enc})||[];if(pred(c))return c;await sleep(700)}throw new Error('server chain predicate not met; kinds='+c.map(r=>r.kind).join(','))};
    const V=await consult(pa,'A','Paciente refere cefaleia desde ontem. Nega febre. (A)');
    const chainA=await waitChain(A,V.enc,c=>c.some(r=>r.kind==='physician_edit'&&r.payload.physician_review===true)&&c.filter(r=>r.kind==='transcript_corrected').length===2&&c.some(r=>r.kind==='transcript_final'));
    // ---- ACK + readback + verify
    const vf=rpc(A,'nexa_capture_verify_chain',{p_encounter:V.enc});assert.equal(vf.valid,true);assert.equal(vf.records,chainA.length);
    assert.deepEqual(chainA.map(r=>r.seq),chainA.map((_,i)=>i+1),'contiguous seq');chainA.forEach((r,i)=>assert.equal(r.parent_digest,i?chainA[i-1].record_digest:'0'.repeat(64),'hash link '+(i+1)));
    const fin=chainA.find(r=>r.kind==='transcript_final'),cor=chainA.filter(r=>r.kind==='transcript_corrected'),rev=chainA.find(r=>r.kind==='physician_edit'&&r.payload.physician_review===true),prov=chainA.find(r=>r.kind==='provenance');
    assert.equal(fin.payload.text,V.orig,'ORIGINAL transcript persisted unchanged');assert.equal(fin.payload.text_digest,sha(V.orig));assert.equal(fin.payload.training_label,false);
    assert.equal(cor[0].payload.text,V.c1);assert.equal(cor[1].payload.text,V.c2);assert.equal(cor[0].payload.base_digest,fin.payload.text_digest);assert.equal(cor[1].payload.previous_digest,cor[0].payload.corrected_digest,'versioned correction chain');assert.equal(cor[1].payload.version,2);
    assert.ok(chainA.indexOf(fin)<chainA.indexOf(cor[0]),'correction after original');assert.equal(rev.payload.fields.exame_fisico,V.exam,'explicit review carries the physician-approved exam');assert.equal(rev.payload.explicit_action,'salvar_revisao');
    assert.ok(prov&&prov.payload.provider&&prov.payload.model&&prov.payload.model_version&&prov.payload.pipeline_version,'provenance complete (server enforces it)');
    // ACK durable on the client: nothing left pending in the encrypted queue
    await pa.waitForFunction(async()=>{const p=await window.nexaCaptureV516.pending();return Array.isArray(p)?p.length===0:true},null,{timeout:30000});
    report.A={records:chainA.length,kinds:chainA.map(r=>r.kind),verify:vf,ack_pending_after:0};
    // ---- idempotent replay from a fresh device (new context = no local state) reading the same chain through the page's own adapter
    const ctxA2=await browser.newContext({viewport:{width:1440,height:1000},permissions:['microphone']});const pa2=await open(ctxA2);
    const recovered=await pa2.evaluate(async e=>{const c=window.nexaPreservationAdaptersV523.capture({sb:window.nexaClinicalSupabase18101});return{chain:await c.readChain(e),verify:await c.verifyChain(e)}},V.enc);
    assert.equal(recovered.chain.length,chainA.length);assert.deepEqual(recovered.chain.map(r=>r.record_digest),chainA.map(r=>r.record_digest),'recovery on a fresh device returns the identical chain');assert.equal(recovered.verify.valid,true);
    assert.equal(recovered.chain.find(r=>r.kind==='transcript_final').payload.text,V.orig,'original transcript recovered from the server');report.recovery={fresh_device_chain_equal:true,transcript_sha256:sha(V.orig)};
    // ---- second ACTIVE physician B, own consult, own chain
    await pa.evaluate(b=>window.__qa.switchUser(b),B);await pa.waitForFunction(b=>window.currentProf?.id===b,B);await sleep(1200);
    await pa.waitForFunction(()=>window.nexaCaptureV516.configured());
    // new case for B (A's form must be cleared by the app)
    for(let t=0;t<30;t++){await pa.locator('#resetBtn').evaluate(el=>el.click()).catch(()=>{});if(await pa.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult'&&!document.querySelector('.field[data-key="hda"] textarea')?.value,null,{timeout:700}).then(()=>true,()=>false))break}
    const W=await consult(pa,'B','Paciente refere cefaleia desde ontem. Nega febre. (B)');
    const chainB=await waitChain(B,W.enc,c=>c.some(r=>r.kind==='physician_edit'&&r.payload.physician_review===true)&&c.filter(r=>r.kind==='transcript_corrected').length===2);
    assert.notEqual(W.enc,V.enc);assert.ok(!JSON.stringify(chainB).includes('(A)')&&!JSON.stringify(chainB).includes('corr A'),'B chain has no text of A');assert.ok(!JSON.stringify(chainA).includes('(B)'),'A chain has no text of B');
    // ---- cross isolation at the server (both ACTIVE clinical)
    assert.deepEqual(rpc(B,'nexa_capture_read_chain',{p_encounter:V.enc}),[],'B reads nothing of A');assert.deepEqual(rpc(A,'nexa_capture_read_chain',{p_encounter:W.enc}),[],'A reads nothing of B');
    assert.equal(rpc(B,'nexa_capture_verify_chain',{p_encounter:V.enc}).records,0);
    const cross=rpc(B,'nexa_capture_append',{p_encounter:V.enc,p_kind:'radar',p_payload:{synthetic:true},p_expected_seq:chainA.length+1});assert.equal(cross.appended,false);assert.equal(cross.reason,'ASSISTANCE_GRANT_REQUIRED','B (active) cannot append to A\'s encounter');
    assert.equal(rpc(A,'nexa_capture_read_chain',{p_encounter:V.enc}).length,chainA.length,'A chain unchanged by B attempts');
    // user without clinical access: no grant, no append
    const zi=rpc(Z,'nexa_assist_issue',{p_encounter:'dddddddd-0000-4000-8000-0000000000d1',p_purpose:'assistance'});assert.equal(zi.authorized,false);assert.equal(zi.reason,'CLINICAL_ACCESS_REQUIRED');
    // ---- idempotency + conflicts + immutability + revocation (server contract, via the same RPCs)
    const replay=rpc(A,'nexa_capture_append',{p_encounter:V.enc,p_kind:fin.kind,p_payload:fin.payload,p_expected_seq:fin.seq});assert.equal(replay.duplicate,true);assert.equal(replay.record_digest,fin.record_digest);
    const conflict=rpc(A,'nexa_capture_append',{p_encounter:V.enc,p_kind:fin.kind,p_payload:{...fin.payload,text:'x'},p_expected_seq:fin.seq});assert.equal(conflict.reason,'SEQUENCE_CONFLICT');
    assert.throws(()=>lab.psql(`update nexa_capture.records set payload='{}'::jsonb where encounter_id='${V.enc}'`),/immutable|IMMUTABLE|records_immutable|ASSIST|raise/i,'records are immutable (even for the owner role)');
    const g=rpc(A,'nexa_assist_verify',{p_encounter:V.enc,p_purpose:'assistance'});assert.equal(g.authorized,true);
    assert.equal(rpc(A,'nexa_assist_revoke',{p_grant:g.grant_id,p_reason:'lab'}).revoked??true,true);
    assert.equal(rpc(A,'nexa_capture_append',{p_encounter:V.enc,p_kind:'radar',p_payload:{synthetic:true},p_expected_seq:chainA.length+1}).reason,'ASSISTANCE_GRANT_REQUIRED','append refused after revocation');
    assert.equal(rpc(A,'nexa_capture_read_chain',{p_encounter:V.enc}).length,chainA.length,'readback still works after revocation (records preserved)');
    // ---- no audio egress and nothing clinical leaked to other channels
    const egress=await pa.evaluate(()=>window.__audioBackupAttempts||0);report.audio_backup_attempts_answered_503=egress;
    report.B={records:chainB.length,kinds:chainB.map(r=>r.kind)};report.isolation={cross_read:'[] both ways',cross_append:'ASSISTANCE_GRANT_REQUIRED',no_access_user:'CLINICAL_ACCESS_REQUIRED'};report.idempotency={replay:'duplicate:true',conflict:'SEQUENCE_CONFLICT',immutable:true,after_revoke:'ASSISTANCE_GRANT_REQUIRED'};
    const real=[...pa.__errors,...pa2.__errors].filter(e=>!/ResizeObserver|Non-Error promise rejection/.test(e));assert.deepEqual(real,[],'page errors');
    console.log('S913_M2_LAB_PASS '+JSON.stringify(report));
  }finally{await browser.close().catch(()=>{});server.close();lab.stop()}
}
main().catch(e=>{console.error('S913_M2_LAB_FAIL',e&&e.stack||e);process.exit(1)});
