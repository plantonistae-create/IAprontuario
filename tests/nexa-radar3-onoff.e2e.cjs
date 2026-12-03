/* Radar 3.0 — ON/OFF processing lab (real page, fixtures, synthetic data, no paid call).
 * Proves: Radar OFF => zero Radar-exclusive realtime sessions / chunk fallbacks / remote analyses (network + meter), main recording keeps working,
 * no automatic re-enable; Radar ON => preserved; mid-consultation OFF stops exclusive traffic; preference is per account. */
const h=require('./helpers/radar3-harness.cjs');const assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function session(b,port,startOn,midOff){
  const p=await h.open(b,port,{width:1440,height:1000});
  await p.evaluate(()=>{window.__c={call:0,radar:0};const f=window.fetch;window.fetch=function(u,...a){const s=String(u&&u.url||u);if(s.includes('realtime-call'))window.__c.call++;if(s.includes('realtime-radar'))window.__c.radar++;return f.call(this,u,...a)}});const calls=new Proxy({},{get:()=>0});
  await p.evaluate(on=>window.nexaRadarGate.set(on,{persist:true}),startOn);
  await p.locator('#consent').check();
  await p.evaluate(()=>{const el=document.querySelector('.field[data-key="hda"] textarea');el.value='Paciente refere tosse e febre.';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await p.evaluate(()=>{window.__c.call=0;window.__c.radar=0;window.nexaRadarGate.meter.reset()});
  await p.locator('#nfStart').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());
  await sleep(2500);
  if(midOff){await p.evaluate(()=>window.nexaRadarGate.set(false,{mid:true}));await sleep(300);await p.evaluate(()=>{window.__c.call=0;window.__c.radar=0;window.nexaRadarGate.meter.reset()});await sleep(10000)}
  const snap=await p.evaluate(()=>({m:window.nexaRadarGate.meter.snapshot(),rec:window.nexaRadarTransport.recording(),en:window.nexaRadar.enabled,c:{...window.__c},timer:document.getElementById('timer').textContent}));
  return{p,calls:snap.c,snap};
}
(async()=>{
  const {server,port}=await h.serve();const b=await h.chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true;
  const t=async(n,f)=>{try{await f();console.log('PASS',n)}catch(e){ok=false;console.log('FAIL',n,String(e.message).split('\n')[0])}};
  await t('OFF from start: zero Radar-exclusive activity, recording alive',async()=>{
    const {p,calls,snap}=await session(b,port,false,false);
    assert.equal(calls.call,0,'realtime-call');assert.equal(calls.radar,0,'realtime-radar');
    assert.equal(snap.m.radar_media_session+snap.m.radar_fallback_chunk+snap.m.radar_remote_analysis,0);assert.equal(snap.rec,true);assert.equal(snap.en,false);
    await p.evaluate(()=>window.nexaRadar.recalculate({remote:true,force:true}));await sleep(500);assert.equal(await p.evaluate(()=>window.__c.radar),0,'no re-enable via recalculate');await p.context().close()});
  await t('ON: Radar-exclusive session preserved',async()=>{
    const {p,calls,snap}=await session(b,port,true,false);
    assert.ok(snap.m.radar_media_session>=1,'media session '+JSON.stringify(snap.m));assert.ok(calls.call>=1);assert.equal(snap.en,true);await p.context().close()});
  await t('OFF mid-consultation: exclusive traffic stops, main recording continues, no auto re-enable',async()=>{
    const {p,calls,snap}=await session(b,port,true,true);
    assert.equal(calls.call,0,'call after off');assert.equal(calls.radar,0,'radar after off');assert.equal(snap.rec,true);assert.equal(snap.en,false);
    assert.equal(snap.m.radar_fallback_chunk,0);await p.context().close()});
  await t('preference is per account and mid-consult OFF is not persisted',async()=>{
    const p=await h.open(b,port,{width:1440,height:1000});
    const r=await p.evaluate(()=>{const g=window.nexaRadarGate;const id=window.currentProf.id;g.set(false,{persist:true});const off=g.preferenceFor(id);const other=g.preferenceFor('other-account');g.set(true,{persist:true});g.set(false,{mid:true});return{off,other,after:g.preferenceFor(id)}});
    assert.equal(r.off,false);assert.equal(r.other,true);assert.equal(r.after,true);await p.context().close()});
  await b.close();server.close();console.log(ok?'RADAR3_ONOFF_PASS':'RADAR3_ONOFF_FAIL');process.exit(ok?0:1)})();
