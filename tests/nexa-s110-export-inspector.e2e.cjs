/* S11.0 — the static export inspector verifies a synthetic export in the browser (SHA-256) and flags tampering. Chromium + WebKit. */
const pw=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
(async()=>{
  const {exportEncounters}=await import('../scripts/s110-export-center.mjs'),{payloadDigest}=await import('../scripts/s103-core-view.mjs');
  const ex=JSON.parse(fs.readFileSync(path.join(__dirname,'../contracts/nexa-core/examples/radar-events.synthetic.json'),'utf8'));
  const chain=(items,enc)=>{let parent=null;return items.map(([kind,payload],i)=>{const payload_digest=payloadDigest(payload),record_digest=payloadDigest({kind,payload_digest,parent});const r={seq:i+1,encounter_id:enc,kind,payload,payload_digest,parent_digest:parent,record_digest,recorded_at:'2026-12-02T10:0'+i+':00Z'};parent=record_digest;return r;});};
  const items=[['transcript_final',{text:'Paciente: Nego febre.',source:'server_transcription',text_digest:'d'}],['clinical_fields',{fields:{hda:'Tosse.'},fields_digest:'f'}],...ex.events.map(e=>['radar',e])];
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'insp-'));exportEncounters([{chain:chain(items,'aaaaaaaa-0000-4000-8000-0000000000a1'),owner_id:'owner-x'}],{salt:'synthetic-salt-0123456789',outDir:dir});
  const bad=fs.mkdtempSync(path.join(os.tmpdir(),'insp-bad-'));fs.copyFileSync(path.join(dir,'manifest.json'),path.join(bad,'manifest.json'));fs.writeFileSync(path.join(bad,'export.jsonl'),fs.readFileSync(path.join(dir,'export.jsonl'),'utf8').replace('Nego febre','Tenho febre'));
  const rep={};
  for(const eng of (process.argv[2]?[process.argv[2]]:['chromium','webkit'])){
    const b=await pw[eng].launch({headless:true});const p=await (await b.newContext()).newPage();
    await p.goto('file://'+path.join(__dirname,'../export-center/index.html'));
    await p.setInputFiles('#fm',path.join(dir,'manifest.json'));await p.setInputFiles('#fj',path.join(dir,'export.jsonl'));await p.click('#go');await p.waitForSelector('#verdict');
    assert.match(await p.locator('#verdict').innerText(),/Íntegro/,eng+': íntegro');assert.ok(await p.locator('table').count()>=3);
    await p.setInputFiles('#fm',path.join(bad,'manifest.json'));await p.setInputFiles('#fj',path.join(bad,'export.jsonl'));await p.click('#go');await p.waitForFunction(()=>/NÃO ÍNTEGRO/.test(document.getElementById('verdict').innerText));
    assert.match(await p.locator('#verdict').innerText(),/SHA-256 não confere/);rep[eng]='PASS';await b.close();
  }
  console.log('S110_INSPECTOR_PASS '+JSON.stringify(rep));
})().catch(e=>{console.error(e);process.exit(1)});
