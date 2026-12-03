/* Radar 3.0 UI — real page, synthetic data. Chromium + WebKit, desktop + mobile.
 * Usage: node tests/nexa-radar3-ui.e2e.cjs [chromium|webkit|both] */
const h=require('./helpers/radar3-harness.cjs');const assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const which=process.argv[2]||'chromium';
const setField=(p,k,v)=>p.evaluate(([k,v])=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},[k,v]);
const focusQ=p=>p.evaluate(()=>document.getElementById('r3Q')?.textContent||'');
async function run(kind,mobile){
  const tag=`${kind}/${mobile?'mobile':'desktop'}`;const {server,port}=await h.serve();
  const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  let ok=true;const t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.message).split('\n')[0])}};
  const p=await h.open(b,port,mobile?{width:390,height:844}:{width:1440,height:1000},mobile?{hasTouch:true,isMobile:kind!=='firefox'}:{});
  try{
    await setField(p,'queixa_principal','Tosse e falta de ar há 3 dias.');await setField(p,'hda','Paciente refere tosse produtiva e falta de ar aos esforços.');
    await p.waitForFunction(()=>window.nexaRadar.state.items.length>=3);await sleep(600);
    await t('single unified surface; legacy panels hidden',async()=>{
      assert.equal(await p.evaluate(()=>document.body.dataset.nexaRadar3),'1');
      const vis=await p.evaluate(()=>['#nexaR3 #r3Head','#r3Ess','#r3Focus','#r3Next'].map(s=>!!document.querySelector(s)&&document.querySelector(s).offsetParent!==null));assert.deepEqual(vis,[true,true,true,true]);
      const modeToggle=await p.evaluate(()=>['#nexaRadarPsCoveredToggle18131','[id*="RadarMode"]'].some(s=>{const e=document.querySelector(s);return e&&e.offsetParent!==null}));assert.equal(modeToggle,false,'no PS/Complete toggle visible')});
    await t('coverage text shows n of m and percent',async()=>{const tx=await p.locator('#r3Head').innerText();assert.match(tx,/\d+ de \d+ aspectos esclarecidos — \d+%/)});
    await t('three essentials present and clickable',async()=>{assert.equal(await p.locator('[data-r3="ess"]').count(),3)});
    await t('focus not moved while typing',async()=>{
      const inp=p.locator('#r3Focus [data-r3="comp"]:visible').first();
      for(let i=0;i<16&&await inp.count()===0;i++)await p.locator('#r3Focus [data-r3="skip"]').click();
      const before=await focusQ(p);
      await inp.fill('abc');
      assert.equal(await inp.evaluate(el=>document.activeElement===el),true,'test requires an active field');
      await setField(p,'hda','Paciente refere tosse produtiva, falta de ar e dor torácica.');await sleep(1800);
      assert.equal(await focusQ(p),before,'question changed while typing');
      assert.equal(await inp.inputValue(),'abc','typed text lost');
      assert.equal(await inp.evaluate(el=>document.activeElement===el),true,'focus left the editing field');});
    await t('one-tap answer registers and next question takes focus',async()=>{
      const before=await focusQ(p);
      const yes=p.locator('#r3Focus [data-r3="v"][data-v="Sim"]').first();const no=p.locator('#r3Focus [data-r3="v"][data-v="Não"]').first();
      const btn=(await yes.count())?yes:(await no.count())?no:p.locator('#r3Focus [data-r3="save"]').first();
      assert.ok(await btn.isVisible(),'answer control must be visible');
      const prior=await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger));
      await btn.click();await sleep(900);
      const after=await focusQ(p);assert.notEqual(after,before);
      assert.notEqual(await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger)),prior);
      assert.equal(await p.locator('#r3Focus input[value="abc"]').count(),0)});
    await t('fever: measured temperature and "referred, not measured" are distinct, never invented',async()=>{
      await setField(p,'hda','Paciente com febre há 2 dias e tosse.');await sleep(1500);
      for(let i=0;i<14&&!(await p.locator('#r3Temp').count());i++){await p.locator('[data-r3="skip"]').click();await sleep(200)}
      assert.ok(await p.locator('#r3Temp').count(),'temperature input visible '+JSON.stringify(await p.evaluate(()=>window.nexaRadar.state.items.map(i=>i.concept+':'+i.status))));
      const before=await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger));
      await p.locator('#r3Temp').fill('abc');await p.locator('[data-r3="temp-save"]').click();
      assert.match(await p.locator('#r3Msg').innerText(),/Informe a temperatura/);
      assert.equal(await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger)),before);
      assert.ok(await p.locator('[data-r3="v"][data-v="Febre referida, temperatura não aferida"]').isVisible());
      await p.locator('#r3Temp').fill('38,5');await p.locator('[data-r3="temp-save"]').click();await sleep(600);
      const l=await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger).concat(document.querySelector('.field[data-key="hda"] textarea').value,document.querySelector('.field[data-key="exame_fisico"] textarea')?.value||''));
      assert.match(l,/38[.,]5/);

    });
    await t('Radar OFF from header: contextual UI says desligado, data preserved, no page errors',async()=>{
      const n=(await p.evaluate(()=>window.nexaRadar.snapshot().ledger&&Object.keys(window.nexaRadar.snapshot().ledger).length));
      await p.locator('[data-r3="switch"]').click();await sleep(400);
      assert.equal(await p.evaluate(()=>window.nexaRadar.enabled),false);assert.match(await p.locator('#r3Head').innerText(),/[Dd]esligado/);
      assert.equal(await p.evaluate(()=>Object.keys(window.nexaRadar.snapshot().ledger||{}).length),n);
      await setField(p,'hda','Paciente com novo sintoma: vômitos.');await sleep(1500);assert.equal(await p.evaluate(()=>window.nexaRadar.enabled),false,'no auto re-enable')});
    const errs=p.__errs.filter(e=>!/ResizeObserver|Non-Error promise/.test(e));await t('no page errors',async()=>assert.deepEqual(errs,[]));
  }finally{await b.close();server.close()}
  return ok}
(async()=>{let ok=true;for(const k of which==='both'?['chromium','webkit']:[which])for(const m of [false,true])ok=(await run(k,m))&&ok;console.log(ok?'RADAR3_UI_PASS':'RADAR3_UI_FAIL');process.exit(ok?0:1)})();
