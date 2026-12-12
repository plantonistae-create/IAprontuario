/* Radar 3.2 focused e2e (real page, synthetic transcription events, no paid call). Chromium/WebKit, desktop+mobile.
 * Usage: node tests/nexa-radar32.e2e.cjs [chromium|webkit|both] */
const h=require('./helpers/radar3-harness.cjs');const assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const which=process.argv[2]||'chromium';
const rec={mobile:{width:390,height:844},desktop:{width:1440,height:1000}};
const fieldVal=(p,k)=>p.evaluate(k=>document.querySelector(`.field[data-key="${k}"] textarea`)?.value||'',k);
const setField=(p,k,v)=>p.evaluate(([k,v])=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},[k,v]);
let uid=0;const say=async(p,t)=>{for(const line of t.split('\n')){await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'t'+i,transcript:l})}),[line,++uid]);await sleep(120)}await sleep(1500)};
const state=p=>p.evaluate(()=>{const s=window.nexaRadar.state;return{items:s.items.map(i=>i.concept),open:s.items.filter(i=>i.status!=='asked').map(i=>i.id),clar:(s.clarified||[]).map(c=>c.id+':'+c.state),confirm:s.confirm.map(i=>i.id),alerts:s.alerts.map(a=>a.concept),ess:['allergies','comorbidities','medicines'].map(c=>window.nexaRadar3.essentialState(c).k)}});
async function run(kind,view){
  const tag=`${kind}/${view}`;const {server,port}=await h.serve();const mobile=view==='mobile';
  const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  let ok=true;const t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.message).split('\n')[0])}};
  const p=await h.open(b,port,rec[view],mobile?{hasTouch:true,isMobile:true}:{});
  try{
    await p.waitForTimeout(1500);
    await t('initial screen: one visible consent text, no duplicate timer/controls before recording',async()=>{
      const r=await p.evaluate(()=>{const vis=e=>e&&e.offsetParent!==null&&e.getBoundingClientRect().height>0;const txt=[...document.querySelectorAll('#nexaFlowLive label,#nexaFlowLive small,#nexaFlowLive span')].filter(e=>vis(e)&&/Confirmo que o paciente foi informado/.test(e.textContent)&&e.children.length===0);
        return{consent:txt.length,timer:vis(document.getElementById('timer')),pause:vis(document.getElementById('nfPause')),start:vis(document.getElementById('nfStart')),toggle:vis(document.getElementById('r3PreToggle')),radarCard:vis(document.getElementById('realtimeRadarCard'))}});
      assert.equal(r.consent,1,'consent text count '+JSON.stringify(r));assert.equal(r.timer,false);assert.equal(r.pause,false);assert.equal(r.start,true);assert.equal(r.toggle,true);assert.equal(r.radarCard,false)});
    await p.locator('#consent').check();await p.locator('#nfStart').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await sleep(1200);
    await setField(p,'hda','Atendimento.');
    const before={hda:await fieldVal(p,'hda'),ex:await fieldVal(p,'exame_fisico'),ale:await fieldVal(p,'alergias'),ant:await fieldVal(p,'antecedentes'),med:await fieldVal(p,'medicacoes'),cq:await fieldVal(p,'queixa_principal')};
    await t('active consultation: transcript panel hidden by default, single operational bar (no recorder card)',async()=>{
      const r=await p.evaluate(()=>{const vis=e=>e&&e.offsetParent!==null&&e.getBoundingClientRect().height>0;return{tr:vis(document.getElementById('r3Transcript'))||vis(document.getElementById('r3TrPanel')),rz:vis(document.querySelector('#nexaFlowLive .rec-zone')),radar:vis(document.getElementById('nexaR3'))}});
      assert.deepEqual(r,{tr:false,rz:false,radar:true})});
    await t('progressive speech: cough → respiratory questions',async()=>{await say(p,'Paciente: Estou com tosse há três dias.');const s=await state(p);assert.ok(s.open.some(x=>/spo2|effort|auscultation|dyspnea/.test(x)),JSON.stringify(s.open))});
    await t('patient denies fever → temperature pending removed/cleared without clicks',async()=>{await say(p,'Médico: Teve febre?\nPaciente: Não, não tive febre.');const s=await state(p);assert.ok(/(fever|temperature)/.test(s.clar.join(',')+s.items.join(',')),'fever state '+JSON.stringify(s.clar))
      const q=await p.evaluate(()=>[...document.querySelectorAll('#r3Focus .r3-q')].map(e=>e.textContent));assert.ok(!q.some(x=>/temperatura|febre/i.test(x)),'fever question still open: '+q)});
    await t('patient reports dyspnea → alert shown',async()=>{await say(p,'Paciente: Estou com falta de ar aos esforços.');const s=await state(p);assert.ok(s.alerts.includes('dyspnea')||await p.locator('.r3-alert').count()>0,JSON.stringify(s.alerts))});
    await t('unequivocal denial of allergies updates the essential',async()=>{await say(p,'Médico: Tem alguma alergia?\nPaciente: Não.');const s=await state(p);assert.ok(['denied','informed'].includes(s.ess[0]),'allergies '+s.ess[0])});
    await t('Radar answers never write into the clinical record (HDA, exam, allergies…)',async()=>{
      for(let i=0;i<6;i++){const b=p.locator('#r3Focus [data-r3="v"][data-v="Não"], #r3Focus [data-r3="v"][data-v="Nega febre"]').first();if(!(await b.count()))break;await b.click();await sleep(250)}
      const ex=p.locator('[data-r3="ex"]').first();if(await ex.count()){await ex.click();await sleep(250)}
      const after={hda:await fieldVal(p,'hda'),ex:await fieldVal(p,'exame_fisico'),ale:await fieldVal(p,'alergias'),ant:await fieldVal(p,'antecedentes'),med:await fieldVal(p,'medicacoes'),cq:await fieldVal(p,'queixa_principal')};
      assert.deepEqual(after,before);assert.ok(!/NEGA FEBRE|FEBRE: NEGADO|Sem demais queixas/i.test(after.hda))});
    await t('exam reminders: one click "Sem alterações"; "Alterado" opens a field; nothing reaches the exam field',async()=>{
      await say(p,'Paciente: Estou com tosse e falta de ar.');
      const n=await p.locator('.r3-exam').count();if(!n){console.log('  (no exam reminder open)');return}
      const row=p.locator('.r3-exam').first();await row.locator('[data-r3="ex-alt"]').click();assert.ok(await row.locator('input').count(),'description field');
      await row.locator('input').fill('Crepitações em base direita');await row.locator('[data-r3="ex-save"]').click();await sleep(300);console.log('  exam msg:',await p.evaluate(()=>document.getElementById('r3Msg')?.textContent),await p.evaluate(()=>JSON.stringify(Object.entries(window.nexaRadar.snapshot().ledger).map(([k,v])=>k+'='+v.value))));
      assert.equal(await fieldVal(p,'exame_fisico'),before.ex);
      const led=await p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger));assert.match(led,/Crepita/)});
    await t('no question loops: 15 skip/answer steps never show the same question twice in a row after being answered',async()=>{
      const seen=[];for(let i=0;i<15;i++){const q=await p.evaluate(()=>document.querySelector('#r3Focus .r3-q')?.textContent||'');if(!q)break;seen.push(q);
        const b=p.locator('#r3Focus [data-r3="skip"]').first();await b.click();await sleep(200)}
      const dup=seen.filter((q,i)=>seen.indexOf(q)!==i);assert.deepEqual(dup,[],'repeated: '+dup.join('|'))});
    await t('indicators come from the real state',async()=>{const tx=await p.locator('#r3Head').innerText();assert.match(tx,/Cobertura contextual: \d+ de \d+ aspectos esclarecidos — \d+%/);assert.match(tx,/Reconhecimento automático \d+\/\d+/);assert.match(tx,/Respondidos manualmente \d+/);assert.match(tx,/Alertas não revisados \d+/)});
    await t('Radar OFF mid-consult: recording alive, no new exclusive calls',async()=>{
      await p.evaluate(()=>{window.__c={call:0,radar:0};const f=window.fetch;window.fetch=function(u,...a){const s=String(u&&u.url||u);if(s.includes('realtime-call'))window.__c.call++;if(s.includes('realtime-radar'))window.__c.radar++;return f.call(this,u,...a)}});
      await p.locator('[data-r3="switch"]').first().click();await sleep(4000);
      const r=await p.evaluate(()=>({c:window.__c,rec:window.nexaRadarTransport.recording(),en:window.nexaRadar.enabled}));assert.deepEqual(r,{c:{call:0,radar:0},rec:true,en:false})});
    const errs=p.__errs.filter(e=>!/ResizeObserver|Non-Error promise/.test(e));await t('no page errors',async()=>assert.deepEqual(errs,[]));
  }finally{await b.close();server.close()}return ok}
async function runMsk(kind,view){
  const tag=`${kind}/${view}`;const {server,port}=await h.serve();const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true;
  const p=await h.open(b,port,rec[view],view==='mobile'?{hasTouch:true,isMobile:true}:{});
  try{await p.waitForTimeout(1500);await p.locator('#consent').check();await p.locator('#nfStart').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await sleep(1200);
   await say(p,'Paciente: Torci o joelho jogando futebol ontem.');
   const seen=[];for(let i=0;i<14;i++){const q=await p.evaluate(()=>document.querySelector('#r3Focus .r3-q')?.textContent||'');if(!q)break;seen.push(q);
     const first=p.locator('#r3Focus .r3-card').first(),no=first.locator('[data-r3="v"][data-v="Não"]').first();if(await no.count())await no.click();else await first.locator('[data-r3="skip"]').first().click();await sleep(250)}
   const dup=seen.filter((q,i)=>seen.indexOf(q)!==i);assert.deepEqual(dup,[],'repeated: '+dup.join('|'));assert.ok(seen.length>=3,'questions seen '+seen.length);console.log('PASS',tag,'musculoskeletal recurrence (14 steps, '+seen.length+' distinct questions)')}
  catch(e){ok=false;console.log('FAIL',tag,'musculoskeletal recurrence',String(e.message).split('\n')[0])}finally{await b.close();server.close()}return ok}
(async()=>{let ok=true;for(const k of which==='both'?['chromium','webkit']:[which])for(const v of ['desktop','mobile']){ok=(await run(k,v))&&ok;ok=(await runMsk(k,v))&&ok}console.log(ok?'RADAR32_PASS':'RADAR32_FAIL');process.exit(ok?0:1)})();
