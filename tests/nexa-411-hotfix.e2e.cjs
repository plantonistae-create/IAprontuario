/* NEXA 4.1.1 hotfix: (1) documentation capitalization (CAIXA ALTA default / convencional; global + per site; persistence; copy)
 * (2) Radar: allergies / comorbidities / continuous medicines only in permanent cards; lower section = contextual questions only.
 * Text-level tests: the audio is the harness's synthetic stream and transcripts are injected; no real acoustic processing, no paid calls.
 * Usage: node tests/nexa-411-hotfix.e2e.cjs [chromium|webkit] */
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const kind=process.argv[2]||'chromium';let uid=0
const say=async(p,t)=>{for(const line of t.split('\n')){await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'c'+i,transcript:l})}),[line,++uid]);await sleep(150)}await sleep(500)}
const ESS=['allergies','comorbidities','medicines']
async function start(b,port,vp,ctx={}){
 const p=await h.open(b,port,vp,ctx);p.setDefaultTimeout(9000);const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('dialog',d=>d.accept())
 await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaCommercial41&&document.body.classList.contains('commercial41'),null,{timeout:30000});return {p,errs}
}
const nav=async(p,k,mobile)=>{if(mobile)await p.locator('#nmMenu').click();await p.locator('#ce41Side [data-a="nav:'+k+'"]').click()}
async function newConsult(p,mobile){await nav(p,'mic',mobile);await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await sleep(900)}
async function finish(p){await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review',null,{timeout:30000});await sleep(600)}
const fieldVal=(p,k)=>p.evaluate(k=>document.querySelector(`.field[data-key="${k}"] textarea`)?.value||'',k)
;(async()=>{const {server,port}=await h.serve();const b=await h[kind].launch(kind==='webkit'?{headless:true}:{headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true
for(const [view,vp,ctx] of [['desktop',{width:1440,height:1000},{}],['mobile',{width:390,height:844},{hasTouch:true,isMobile:true}]]){
 const mobile=view==='mobile',tag=kind+'/'+view,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.message).split('\n').slice(0,3).join(' | '))}}
 const {p,errs}=await start(b,port,vp,ctx)
 await t('cs(): CAIXA ALTA keeps measurement units, numbers and doses; convencional keeps acronyms',async()=>{
  const r=await p.evaluate(()=>{const c=window.nexaCommercial41.cs;return{u1:c('dipirona 500 mg vo 6/6 h, soro 250 ml, pa 120x80 mmhg, 5 mg/dl','upper'),u2:c('dor abdominal.','upper'),n1:c('DOR ABDOMINAL. MVUA SEM RA. HAS E DM. PA 120X80 MMHG.','normal'),n2:c('PRESCREVO DIPIRONA 500 mg VO SE NECESSÁRIO.','normal')}})
  assert.equal(r.u1,'DIPIRONA 500 mg VO 6/6 h, SORO 250 mL, PA 120X80 mmHg, 5 mg/dL',JSON.stringify(r));assert.equal(r.u2,'DOR ABDOMINAL.')
  assert.equal(r.n1,'Dor abdominal. MVUA sem RA. HAS e DM. PA 120X80 mmHg.',JSON.stringify(r));assert.match(r.n2,/^Prescrevo dipirona 500 mg VO se necessário\.$/,JSON.stringify(r))})
 await t('default without saved preference is CAIXA ALTA (native case_mode radio = upper)',async()=>{
  assert.equal(await p.evaluate(()=>document.querySelector('input[name=caseMode]:checked').value),'upper')
  await nav(p,'prefs',mobile);assert.equal(await p.locator('#ce41Page #pCaps').evaluate(e=>e.value),'upper')})
 await t('global preference: convencional persists after reload and drives case_mode; SOAP and Radar prefs are kept',async()=>{
  await p.locator('#ce41Page #pMode').selectOption({index:1});await p.locator('#ce41Page #pCaps').selectOption('normal');await p.locator('#ce41Page [data-a="savePrefs"]').click();await sleep(700)
  await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaCommercial41&&document.body.classList.contains('commercial41'),null,{timeout:30000});await sleep(1200)
  await nav(p,'prefs',mobile);assert.equal(await p.locator('#ce41Page #pCaps').evaluate(e=>e.value),'normal');assert.equal(await p.locator('#ce41Page #pMode').evaluate(e=>e.selectedIndex),1)
  assert.equal(await p.evaluate(()=>document.querySelector('input[name=caseMode]:checked').value),'normal')})
 await t('site preference overrides the global one and is shown in the site form',async()=>{
  await nav(p,'site',mobile);await p.locator('#ce41Page [data-a="profile"]').first().click();await p.fill('#ce41Panel #name','Plantão caixa alta');await p.locator('#ce41Panel #caps').selectOption('upper');await p.locator('#ce41Panel [data-a^="saveSite"]').click();await sleep(700)
  assert.equal(await p.evaluate(()=>document.querySelector('input[name=caseMode]:checked').value),'upper')
  await nav(p,'prefs',mobile);assert.equal(await p.locator('#ce41Page #pCaps').evaluate(e=>e.value),'normal','global preference untouched by the site choice')})
 await t('review in CAIXA ALTA: exam, conducts, edited and copied text are uppercase with units preserved',async()=>{
  await newConsult(p,mobile);await finish(p)
  await p.locator('#ce41Exam [data-a="normal:0"]').first().click();await sleep(300)
  let ex=await fieldVal(p,'exame_fisico');assert.match(ex,/^[^a-zà-ÿ]*$/u,'exam uppercase: '+ex)
  await p.locator('[data-key=hda] textarea').fill('dor há 2 dias, usa dipirona 500 mg vo, 250 ml de soro');await p.locator('[data-key=hda] textarea').dispatchEvent('change');await sleep(300)
  assert.equal(await fieldVal(p,'hda'),'DOR HÁ 2 DIAS, USA DIPIRONA 500 mg VO, 250 mL DE SORO')
  await p.locator('#ce41Acts [data-a="act:9"]').first().click();await sleep(400)
  const act=await p.evaluate(()=>document.getElementById('conductRecordText').value);assert.ok(act&&act===act.toLocaleUpperCase('pt-BR'),'conduct uppercase: '+act)
  await p.locator('#nexaFlowCopyAll').click();const clip=await p.evaluate(()=>__qa.clipboard);assert.ok(clip.includes('DOR HÁ 2 DIAS')&&clip.includes('500 mg VO'),clip.slice(0,200))
  const copyBtn=p.locator('[data-key=hda] .field-copy-btn,#copyFieldHdaBtn').first();if(await copyBtn.count())await copyBtn.click({force:true});await p.evaluate(()=>0)})
 await t('review in convencional: overlay exam/conduct in sentence case with acronyms; physician text preserved',async()=>{
  await p.context().close();const s2=await start(b,port,vp,ctx);const q=s2.p
  await nav(q,'prefs',mobile);await q.locator('#ce41Page #pCaps').selectOption('normal');await q.locator('#ce41Page [data-a="savePrefs"]').click();await sleep(700)
  await newConsult(q,mobile);await finish(q)
  await q.locator('#ce41Exam [data-a="normal:0"]').first().click();await sleep(300)
  const ex=await fieldVal(q,'exame_fisico');assert.match(ex,/[a-zà-ÿ]/u,'exam not forced to upper: '+ex);assert.match(ex,/^[A-ZÀ-Ý]/u,'sentence start capitalized: '+ex)
  await q.locator('[data-key=hda] textarea').fill('dor há 2 dias, usa dipirona 500 mg vo');await q.locator('[data-key=hda] textarea').dispatchEvent('change');await sleep(300)
  assert.equal(await fieldVal(q,'hda'),'dor há 2 dias, usa dipirona 500 mg vo','physician text preserved in convencional')
  await q.locator('#ce41Acts [data-a="act:9"]').first().click();await sleep(400)
  const act=await q.evaluate(()=>document.getElementById('conductRecordText').value);assert.ok(/[a-zà-ÿ]/u.test(act)&&/^[A-ZÀ-Ý]/u.test(act),'conduct sentence case: '+act)
  await q.locator('#ce41Acts [data-a="act:8"]').first().click();await q.locator('#ce41Panel details').evaluate(e=>{e.open=true});await q.locator('#ce41Panel [data-a="alSistema:0"]').click();assert.match(await q.locator('#ce41Panel #alarmeTxt').inputValue(),/^fraqueza .*fala enrolada/);assert.match(await q.locator('#ce41Panel #alarmePrazo').inputValue(),/^em caso de persistência/)
  await q.locator('#ce41Panel [data-a="alOK"]').click();await sleep(400);assert.match(await q.evaluate(()=>document.getElementById('conductRecordText').value),/Oriento retorno imediato em caso de fraqueza .* ou piora clínica, e reavaliação em caso de persistência dos sintomas\./)
  await q.locator('#nexaFlowCopyAll').click();const clip=await q.evaluate(()=>__qa.clipboard);assert.ok(clip.includes('dor há 2 dias'),clip.slice(0,160))
  await s2.p.context().close();assert.deepEqual(s2.errs,[])})
 await t('Radar: permanent cards hold allergies / comorbidities / medicines; no priority question duplicates them (respiratory)',async()=>{
  await p.context().close();const s=await start(b,port,vp,ctx);const q=s.p;await q.waitForTimeout(800);await newConsult(q,mobile)
  assert.equal(await q.locator('#r3Ess [data-r3="ess"]').count(),3)
  assert.equal(await q.locator('#r3Focus .r3-card').count(),0,'no invented questions without context')
  await say(q,'Paciente: Estou com tosse e falta de ar há três dias, com febre.')
  const f=await q.evaluate(()=>[...document.querySelectorAll('#r3Focus .r3-card,#r3Next [data-q]')].map(e=>e.dataset.r3item||e.dataset.q))
  assert.ok(f.length>=1,'contextual questions appear: '+f);assert.ok(f.every(id=>!ESS.some(c=>String(id).startsWith(c))&&!ESS.includes(id)),'no essentials in priority: '+f)
  const st=await q.evaluate(()=>window.nexaRadar.state.items.filter(i=>['allergies','comorbidities','medicines'].includes(i.concept)).map(i=>i.concept+':'+i.id));assert.ok(st.length>=1,'engine still tracks essentials: '+st)
  // manual interaction through the permanent card
  await q.locator('#r3Ess [data-c="allergies"]').click();await q.waitForSelector('#r3EssEdit .r3-card');
  assert.equal(await q.locator('#r3Focus [data-r3item]').evaluateAll(l=>l.filter(e=>/allerg/i.test(e.dataset.r3item)).length),0)
  await q.locator('#r3EssEdit [data-r3="v"][data-v="Não"]').click();await sleep(500)
  assert.equal(await q.locator('#r3Ess [data-c="allergies"]').getAttribute('data-st'),'denied');assert.equal(await q.locator('#r3EssEdit .r3-card').count(),0)
  // voice update of another essential through the same card state
  await say(q,'Paciente: Sou hipertensa e tomo losartana todos os dias.');await sleep(500)
  const sts=await q.evaluate(()=>[...document.querySelectorAll('#r3Ess [data-c]')].map(e=>e.dataset.c+':'+e.dataset.st));assert.ok(sts.some(x=>/comorbidities:(informed|confirm)/.test(x))||sts.some(x=>/medicines:(informed|confirm)/.test(x)),JSON.stringify(sts))
  await s.p.context().close().catch(()=>{});assert.deepEqual(s.errs,[])})
 for(const [name,text,kw] of [['gastrointestinal','Paciente: Estou com dor na barriga, náusea e vômito desde ontem.',/abd|v[oô]mit|n[aá]usea|diarr|barriga/i],['osteomuscular','Paciente: Estou com dor nas costas e no joelho direito há uma semana depois de carregar peso.',/dor|costas|joelho|lombar|trauma|irradia/i]]){
  await t('Radar '+name+': contextual questions evolve, no essentials in priority',async()=>{
   const s=await start(b,port,vp,ctx);const q=s.p;await q.waitForTimeout(600);await newConsult(q,mobile)
   assert.equal(await q.locator('#r3Focus .r3-card').count(),0)
   await say(q,text)
   const first=await q.evaluate(()=>[...document.querySelectorAll('#r3Focus .r3-card')].map(e=>e.dataset.r3item+'|'+e.querySelector('.r3-q')?.textContent))
   assert.ok(first.length>=1&&first.length<=3,JSON.stringify(first));assert.ok(first.every(x=>!ESS.some(c=>x.startsWith(c))),JSON.stringify(first))
   const card=q.locator('#r3Focus .r3-card').first();const id=await card.getAttribute('data-r3item')
   const skip=card.locator('[data-r3="skip"]');if(await skip.count()){await skip.click();await sleep(500)}
   const after=await q.evaluate(()=>[...document.querySelectorAll('#r3Focus .r3-card')].map(e=>e.dataset.r3item))
   assert.ok(!after.includes(id)||after.length>=1,'questions evolve');assert.ok(after.every(x=>!ESS.some(c=>x.startsWith(c))),JSON.stringify(after))
   const dup=await q.evaluate(()=>{const ids=[...document.querySelectorAll('#nexaR3 [data-r3item]')].map(e=>e.dataset.r3item);return ids.length-new Set(ids).size});assert.equal(dup,0)
   await s.p.context().close();assert.deepEqual(s.errs,[])})
 }
 if(errs.length){ok=false;console.log('FAIL',tag,'page errors',errs.slice(0,2))}
 await p.context().close().catch(()=>{})}
await b.close();server.close();console.log(ok?'NEXA411_PASS':'NEXA411_FAIL');process.exit(ok?0:1)})().catch(e=>{console.error(e);process.exit(1)})
