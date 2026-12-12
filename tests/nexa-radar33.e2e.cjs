/* Radar 3.3 focused e2e: pathway questions react to speech, pain widget [FRACA][MODERADA][FORTE] + optional 0-10 recorded separately, record untouched.
 * Usage: node tests/nexa-radar33.e2e.cjs [chromium|webkit] */
const h=require('./helpers/radar3-harness.cjs');const assert=require('node:assert/strict');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const kind=process.argv[2]||'chromium';let uid=0;
const say=async(p,t)=>{for(const line of t.split('\n')){await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'t'+i,transcript:l})}),[line,++uid]);await sleep(120)}await sleep(1600)};
const fieldVal=(p,k)=>p.evaluate(k=>document.querySelector(`.field[data-key="${k}"] textarea`)?.value||'',k);
(async()=>{const {server,port}=await h.serve();const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true;
for(const [view,vp,ctx] of [['desktop',{width:1440,height:1000},{}],['mobile',{width:390,height:844},{hasTouch:true,isMobile:true}]]){
 const tag=kind+'/'+view,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.message).split('\n')[0])}};
 const p=await h.open(b,port,vp,ctx);const errs=[];p.on('pageerror',e=>errs.push(String(e)));await p.waitForTimeout(1500);
 await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await sleep(500);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await sleep(1200);
 const before=await p.evaluate(()=>['hda','exame_fisico','alergias','antecedentes','medicacoes','queixa_principal'].map(k=>document.querySelector(`.field[data-key="${k}"] textarea`)?.value||'').join('|'));
 await t('cervicalgia speech activates the library pathway with version and origin',async()=>{await say(p,'Paciente: Estou com dor no pescoço há dois dias.');
  const s=await p.evaluate(()=>({pw:window.nexaRadar.state.pathways.map(x=>x.id+'@'+x.version),it:window.nexaRadar.state.items.filter(i=>i.origin==='library').map(i=>i.concept)}));
  assert.ok(s.pw.includes('pw.cervicalgia@1.0.0'),JSON.stringify(s));assert.ok(s.it.includes('neckRadicular')&&s.it.includes('intensity'),JSON.stringify(s))});
 await t('at most three priority question cards are shown at once',async()=>{const n=await p.locator('#r3Focus .r3-card').count();assert.ok(n>=1&&n<=3,'cards '+n)});
 await t('pain card: three qualitative buttons + optional 0-10, recorded separately with manual origin; record untouched',async()=>{
  for(let i=0;i<14&&!(await p.locator('[data-r3="pain-lvl"]').first().isVisible().catch(()=>false));i++){
   const sk=p.locator('#r3Focus [data-r3="skip"]').first();if(!(await sk.isVisible().catch(()=>false)))break;await sk.click();await sleep(250)}
  if(!(await p.locator('[data-r3="pain-lvl"]').first().isVisible().catch(()=>false)))await p.locator('[data-r3="pick"][data-q="intensity"]').first().click({timeout:3000});
  assert.deepEqual(await p.locator('[data-r3="pain-lvl"]').allTextContents(),['FRACA','MODERADA','FORTE']);
  const card=p.locator('#r3Focus .r3-card[data-response="pain"]').first();
  await card.locator('[data-r3="pain-num"]').fill('11');await card.locator('[data-r3="pain-lvl"][data-lvl="moderada"]').click();
  assert.match(await card.locator('.r3-msg').textContent(),/0 a 10/,'invalid numeric refused');
  await card.locator('[data-r3="pain-num"]').fill('6');await card.locator('[data-r3="pain-lvl"][data-lvl="moderada"]').click();await sleep(500);
  const rec=await p.evaluate(()=>window.nexaRadar.snapshot().ledger.intensity);
  assert.equal(rec.pain.qualitative.value,'moderada');assert.equal(rec.pain.numeric.value,6);assert.equal(rec.pain.qualitative.origin,'physician_manual');assert.ok(rec.pain.numeric.at);assert.equal(rec.validated_by_physician,true);
  const after=await p.evaluate(()=>['hda','exame_fisico','alergias','antecedentes','medicacoes','queixa_principal'].map(k=>document.querySelector(`.field[data-key="${k}"] textarea`)?.value||'').join('|'));assert.equal(after,before,'clinical fields untouched')});
 await t('trace carries origin/pathway/order and the page has no errors',async()=>{const tr=await p.evaluate(()=>window.nexaRadar.snapshot().questionTrace);assert.ok(tr.some(q=>q.origin==='library'&&q.pathway&&q.pathway.id==='pw.cervicalgia'));assert.ok(tr.every(q=>q.order>0));assert.deepEqual(errs,[])});
 await p.context().close()}
await b.close();server.close();console.log(ok?'RADAR33_PASS':'RADAR33_FAIL');process.exit(ok?0:1)})().catch(e=>{console.error(e);process.exit(1)});
