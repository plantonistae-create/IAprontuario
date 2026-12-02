/* S9.5 — legacy plaintext tool (nexa-legacy-plaintext-s95.js): dry run deletes nothing; a wrong acknowledgement deletes nothing; the explicit acknowledgement deletes ONLY legacy rows whose sealed copy re-verifies; sealed rows
 * stay readable; pilot OFF refuses (nothing sealed => nothing may be deleted). Report carries no clinical text. Synthetic data, fixtures only, no hosted call. Usage: node tests/nexa-s95-legacy-plaintext.e2e.cjs */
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
  let {srv,port}=await serve({pilot:true});const {browser,mk}=await launch('chromium');
  try{
    const p=await mk(port);await ready(p);const uid=await p.evaluate(()=>window.currentProf.id);
    await p.addScriptTag({path:path.join(root,'nexa-legacy-plaintext-s95.js')});
    await p.evaluate(([h,q,m1,m2])=>{localStorage.setItem(h,JSON.stringify([{id:'s95-h',fields:{hda:m1},created_at:new Date().toISOString()}]));localStorage.setItem(q,JSON.stringify([{row:{id:'s95-q',fields:{hda:m2}},reason:'x',queued_at:new Date().toISOString()}]))},[HK(uid),QK(uid),M('H95'),M('Q95')]);
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);await p.addScriptTag({path:path.join(root,'nexa-legacy-plaintext-s95.js')});
    const dry=await p.evaluate(()=>window.nexaLegacyPlaintextS95.run());
    assert.equal(dry.ok,true);assert.equal(dry.mode,'DRY_RUN');assert.equal(dry.before.history_ls,true);assert.ok(!JSON.stringify(dry).includes('MK94'),'report has no clinical text');
    let raw=await rawLocal(p);assert.ok(hits(raw,M('H95')).includes(HK(uid)),'dry run keeps legacy plaintext');
    const wrong=await p.evaluate(()=>window.nexaLegacyPlaintextS95.run({confirm:true,acknowledge:'sim'}));assert.equal(wrong.mode,'DRY_RUN');assert.ok(hits(await rawLocal(p),M('H95')).length>=1,'wrong acknowledgement deletes nothing');
    const real=await p.evaluate(()=>window.nexaLegacyPlaintextS95.run({confirm:true,acknowledge:window.nexaLegacyPlaintextS95.ACK}));
    assert.equal(real.mode,'PURGE_AFTER_VERIFIED_READBACK');assert.equal(real.after.history_ls,false);assert.equal(real.after.auditqueue_ls,false);
    raw=await rawLocal(p);assert.deepEqual(hits(raw,M('H95')),[]);assert.deepEqual(hits(raw,M('Q95')),[],'no plaintext left anywhere in localStorage');
    await p.reload({waitUntil:'domcontentloaded'});await ready(p);
    const back=await p.evaluate(async()=>{const S=window.nexaHistoryStoreS94;await S.hydrate('history');await S.hydrate('auditqueue');return{h:S.rowsSync('history').map(r=>r.fields.hda),q:S.rowsSync('auditqueue').map(r=>r.row.fields.hda)}});
    assert.deepEqual(back,{h:[M('H95')],q:[M('Q95')]},'sealed copies readable after the purge');
    console.log('PASS s95 legacy plaintext tool (pilot ON)');
  }finally{await browser.close();srv.close()}
  ({srv,port}=await serve({pilot:false}));const L=await launch('chromium');
  try{
    const p=await L.mk(port);await ready(p);await p.addScriptTag({path:path.join(root,'nexa-legacy-plaintext-s95.js')});
    const r=await p.evaluate(()=>window.nexaLegacyPlaintextS95.run({confirm:true,acknowledge:window.nexaLegacyPlaintextS95.ACK}));assert.equal(r.ok,false);assert.equal(r.reason,'AT_REST_SEALING_NOT_ACTIVE');
    console.log('PASS s95 legacy plaintext tool (pilot OFF refuses)');
  }finally{await L.browser.close();srv.close()}
  console.log('S95_LEGACY_PLAINTEXT_PASS');
}
main().catch(e=>{console.error('S95_LEGACY_PLAINTEXT_FAIL',e&&e.stack||e);process.exit(1)});
