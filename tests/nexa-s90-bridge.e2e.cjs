/* S9.2 adaptation of the Codex S9.0 bridge test onto the S9.1 encrypted queue (store 'enc'). Synthetic-only: real Chromium IndexedDB/WebCrypto, exact local browser modules, cloned branch. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const modules = new Set([
  'nexa-audio-checkpoint-p0.js', 'nexa-encounter-autosave-v18.10.1.js',
  'nexa-capture-v516.js', 'nexa-local-export-s90.js',
]);
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const B = 'bbbbbbbb-0000-4000-8000-0000000000b1';
const E = '22222222-0000-4000-8000-000000000001';
const S = '33333333-0000-4000-8000-000000000001';
const TRANSCRIPT = 'S90_FICTICIO_TRANSCRICAO_ORIGINAL';
const NOTE = 'S90_FICTICIO_CORRECAO_MEDICA';
const actualFields = { hda: NOTE, conduta: 'S90_FICTICIO_CONDUTA' };
const sha = x => createHash('sha256').update(x).digest('hex');
const e = { ownerId:A, encounterId:E, sessionId:S };
const { canonical } = require('../preservation/util.mjs');

const server = http.createServer((req, res) => {
  const name = req.url.slice(1);
  if (!name) {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta charset=utf-8><span id="nexaCaptureBadge"></span>' +
      '<script>window.currentProf={id:' + JSON.stringify(A) + '};' +
      'window.nexaClinicalRuntime18121={getProfile:()=>window.currentProf,appConfig:{vaultTimesliceMs:10000}};</script>' +
      [...modules].map(n => '<script src="/'+n+'"></script>').join(''));
    return;
  }
  if (!modules.has(name)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type','application/javascript');
  res.end(fs.readFileSync(path.join(root,name)));
});

(async () => {
  const tool = await import('../scripts/nexa-export-tool.mjs');
  const items = [];
  const lab = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nexa-s90-native-'));
  let context;
  try {
    await new Promise((r,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',r)});
    const origin = 'http://127.0.0.1:'+server.address().port;
    let egressAttempts = 0;
    const boot = async () => {
      context = await chromium.launchPersistentContext(path.join(lab,'profile'),{headless:true});
      await context.route('**/*', c=>new URL(c.request().url()).origin===origin
        ? c.continue() : (egressAttempts++,c.abort()));
      return await open();
    };
    const open = async () => {
      const p = await context.newPage();
      await p.goto(origin);
      await p.waitForFunction(()=>!!window.nexaLocalExportS90 && !!window.nexaEncounterAutosave18101);
      return p;
    };
    const p = await boot();
    const pre = await p.evaluate(async({e,actualFields,TRANSCRIPT,NOTE})=>{
      const v = window.nexaAudioCheckpointP0, c = window.nexaCaptureV516, item = (n,s)=>new Blob([new Uint8Array(n).fill(s)]);
      const history=window.nexaEncounterAutosave18101;
      await history.put({encounter_id:e.encounterId,owner_user_id:e.ownerId,fields:actualFields,
        sync_state:'pending',processing_meta:{originalNexaFields:{hda:'S90_FICTICIO_SAIDA_IA'},
          encounter_autosave:{radar:{ledger:{fixture:{action:'answered',value:'fixture'}}}}}});
      c.localOnly(()=>window.currentProf.id);
      if (!await c.record('transcript_final',{text:TRANSCRIPT},{encounterId:e.encounterId})
          || !await c.record('physician_edit',{fields:{hda:NOTE}},{encounterId:e.encounterId})) throw Error('FIXTURE_NOT_COMMITTED');
      await v.begin({...e,mime:'audio/webm'});
      await v.append({...e,sequence:1,blob:item(2048,22)});
      let gap;
      try { await v.recover(e); } catch (x) { gap=x.message; }
      await v.append({...e,sequence:0,blob:item(1024,11)});
      const duplicate = await v.append({...e,sequence:0,blob:item(1024,11)});
      const storage=await new Promise((r,j)=>{
        const req=indexedDB.open('nexa-capture-queue-v516');
        req.onerror=()=>j(req.error);
        req.onsuccess=()=>{const d=req.result,q=d.transaction(['enc','events'],'readonly').objectStore('enc').getAll();
          q.onsuccess=()=>{r(q.result);d.close()};q.onerror=()=>{d.close();j(q.error)}};
      });
      const old=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(){if(this.name==='enc')throw new DOMException('fictitious quota','QuotaExceededError');return old.apply(this,arguments)};
      let denied;
      try { denied=await c.record('physician_edit',{fields:{hda:'S90_QUOTA_FIXTURE'}},{encounterId:e.encounterId}); }
      finally { IDBObjectStore.prototype.add=old; }
      const quotaBadge=document.getElementById('nexaCaptureBadge').dataset.state;
      const nextWrite=await c.record('provenance',{source:'s90-synthetic'},{encounterId:e.encounterId});
      return {gap,duplicate:duplicate.duplicate,locallyOnly:!c.configured(),
        rawQueueCount:storage.length,rawQueuePlaintext:JSON.stringify(storage).includes(TRANSCRIPT)||JSON.stringify(storage).includes(NOTE),
        quotaReturn:denied,quotaBadge,nextWrite,badgeAfterNextWrite:document.getElementById('nexaCaptureBadge').dataset.state};
    },{e,actualFields,TRANSCRIPT,NOTE});
    assert.equal(pre.gap,'AUDIO_CHUNK_GAP_OR_SCOPE_MISMATCH');
    assert.equal(pre.duplicate,true);
    assert.equal(pre.quotaReturn,false);
    assert.equal(pre.quotaBadge,'storage_failed');   // S9.2: S9.1 names the sticky write-failure state storage_failed (Codex S9.0 used 'attention')
    assert.equal(pre.nextWrite,true);
    assert.equal(pre.badgeAfterNextWrite,'storage_failed');   // the warning stays for the session even though the next write succeeded
    assert.equal(pre.rawQueuePlaintext,false);   // S9.1 regression replaces the S9.0 cleartext observation: the queue at rest is ciphertext
    assert.equal(pre.rawQueueCount,2);
    assert.equal(pre.locallyOnly,true);
    items.push(['pre-crash',pre]);
    await p.reload({waitUntil:'load'});
    const reloaded=await p.evaluate(async e=>(await window.nexaAudioCheckpointP0.recover(e)).chunks,e);
    assert.equal(reloaded,2);
    const cdp = await context.newCDPSession(p);
    const crashed = p.waitForEvent('crash',{timeout:8000});
    void cdp.send('Page.crash').catch(()=>{});
    await crashed;
    await context.close(); context=null;
    const q = await boot();
    const recovered = await q.evaluate(async ({e,B})=>{
      const V=window.nexaAudioCheckpointP0;
      const got=await V.recover(e);
      const plain=await got.blob.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',plain)),b=>b.toString(16).padStart(2,'0')).join('');
      let denied;
      try{await V.recover({...e,ownerId:B})}catch(x){denied=x.message}
      const note=await window.nexaEncounterAutosave18101.get(e.encounterId);
      return {chunks:got.chunks,bytes:got.blob.size,hash,finalized:got.finalized,denied,note:note.fields.hda};
    },{e,B});
    const expected=sha(Buffer.concat([Buffer.alloc(1024,11),Buffer.alloc(2048,22)]));
    assert.equal(recovered.hash,expected);
    assert.equal(recovered.chunks,2);
    assert.equal(recovered.bytes,3072);
    assert.equal(recovered.finalized,false);
    assert.equal(recovered.denied,'AUDIO_SESSION_NOT_OWNED');
    assert.equal(recovered.note,NOTE);
    const {note,...sanitized}=recovered;
    items.push(['recovery',{...sanitized,expected_committed_chunks:2,expected_sha256:expected,
      reload_before_actual_renderer_crash:true,browser_profile_reopened:true,text_revision_matches:true}]);

    const key=tool.keygen();
    const kf=path.join(lab,'synthetic-key.json');
    tool.writePrivateKeyFile(kf,key.privateJson);
    const bytes=Buffer.from(await q.evaluate(async({e,pub})=>{
      window.nexaCaptureV516.localOnly(()=>window.currentProf.id);   // S9.2: the S9.1 queue is read only for the ACTIVE owner (the pilot re-arms it on every page load)
      const pkg=await window.nexaLocalExportS90.build({ownerId:e.ownerId,recipientPublicKey:pub,includeAudio:true});
      return Array.from(pkg.bytes);
    },{e,pub:key.publicKey}));
    const report=tool.verifyBuffer(bytes,{keyFile:kf});
    assert.equal(report.integrity,'ok');
    assert.equal(report.completeness,'incomplete');
    const rec=report._internal.records[0];
    assert.equal(rec.transcript.original.text,TRANSCRIPT);
    assert.equal(rec.change_history.physician_edit_events.events[0].payload.fields.hda,NOTE);
    assert.equal(rec.trainingAuthorized,false);
    assert.equal(rec.physician_correction.changed_keys.includes('hda'),true);
    const dest=path.join(lab,'independent-restore');
    const sealed=path.join(lab,'fixture.nexa-export');
    fs.writeFileSync(sealed,bytes,{mode:0o600});
    const invocation=()=>spawnSync(process.execPath,[path.join(root,'scripts/nexa-export-tool.mjs'),
      'import',sealed,'--key',kf,'--out',dest,'--synthetic-lab'],{encoding:'utf8'});
    const restored=invocation();
    assert.equal(restored.status,3,restored.stderr);
    const restore=JSON.parse(restored.stdout);
    const checked=tool.compareImport(dest,{owner_ref:sha(A),encounters:{[E]:{fields_sha256:sha(canonical(actualFields)),
      audio:{[S]:[sha(Buffer.alloc(1024,11)),sha(Buffer.alloc(2048,22))]}}}});
    assert.equal(checked.ok,true);
    assert.equal(sha(fs.readFileSync(path.join(restore.root,'audio',S+'.webm.partial'))),expected);
    assert.equal(JSON.parse(invocation().stdout).status,'already_imported');
    items.push(['encrypted_export',{archive_sha256:report.file_sha256,complete:false,restored_audio_bytes:3072,
      restored_audio_chunks:2,readback_matches:true,transcript_equal:true,medical_edit_equal:true,restored_cli_exit:3,
      repeat_deduplicated:true,trainingAuthorized:false,fixture_only:true}]);
    console.log(JSON.stringify({engine:'chromium',browser_version:await q.evaluate(()=>navigator.userAgent),egress_attempts:egressAttempts,items},null,2));
  } finally {
    if (context) await context.close().catch(()=>{});
    if (server.listening) server.close();
    fs.rmSync(lab,{recursive:true,force:true});
  }
})().catch(error=>{ console.error(error.stack); process.exitCode=1 });
