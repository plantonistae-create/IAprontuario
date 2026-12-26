/* S10.3 visual gallery on the REAL page (fixtures stand in for Supabase/AI only). Desktop 1440 + mobile 390; states: consult+items, essentials, quick-answer open, contradiction, API unavailable, clarified, closing summary.
 * Usage: node tests/nexa-s103-visual.e2e.cjs [outDir]   (asserts structure too: grouped headers, NSA/Não sabe buttons, fever choices, status chip, closing summary) */
const {chromium}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const out=process.argv[2]||path.join(require('os').tmpdir(),'nexa-s103-gallery');fs.mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const server=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let b=fs.readFileSync(full);if(f==='/index.html')b=Buffer.from(b.toString().replace('<head>','<head><script>'+fixture.replace(/<\/script/gi,'<\\/script')+'</script>'));res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});const rep={};
  try{
    for(const [label,vp] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const ctx=await browser.newContext({viewport:vp,permissions:['microphone'],serviceWorkers:'block'}),page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('dialog',d=>d.accept());const errs=[];page.on('pageerror',e=>errs.push(e.message));
      const origin='http://127.0.0.1:'+port;await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await ctx.routeWebSocket('**/*',ws=>ws.close());
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'));
      try{await page.locator('#nexaNewCaseBtn').click({timeout:4000})}catch{/* button gone: the app already moved on */await page.evaluate(()=>document.getElementById('nexaNewCaseBtn')?.click())}
      await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');
      await page.locator('#consent').check({timeout:15000}).catch(async e=>{console.error('S103_START_DIAGNOSTIC',label,JSON.stringify(await page.evaluate(()=>({body:document.body.className,phase:document.body.dataset.nexaClinicalPhase,encounter:!!window.nexaEncounterAutosave18101?.currentEncounterId?.(),stage:document.querySelector('.nexa-stage-view.active')?.dataset.stage}))));throw e});
      await page.locator('#nfStart').click();
      await page.waitForFunction(()=>window.nexaRadarTransport.recording());
      const card=page.locator('#nexaR3');
      const shot=async(name,el=card)=>{await el.scrollIntoViewIfNeeded().catch(()=>{});await sleep(250);await page.screenshot({path:path.join(out,`${label}-${name}.png`),fullPage:false});};
      // NOTE: the page throws the known CAMPOS_ALTERADOS_DURANTE_SALVAMENTO (docs/NEXA_S93_COMBINED_FIX.md) when a script edits fields while an autosave is in flight; it is filtered ONLY here.
      // context: respiratory complaint, fever mentioned, allergies/comorbidities unknown
      await page.evaluate(()=>{const set=(k,v)=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}};set('queixa_principal','Tosse há 3 dias.');set('hda','Paciente refere tosse produtiva e febre não aferida.')});
      await page.waitForFunction(()=>window.nexaRadar.state.items.length>=3,null,{timeout:20000});await sleep(500);
      await shot('01-consulta-radar');
      await card.waitFor({state:'visible'});
      for(const id of ['r3Head','r3Ess','r3Focus'])assert.ok(await page.locator('#'+id).isVisible(),label+': visible '+id);
      assert.ok(await page.locator('#r3Head .r3-chip').isVisible(),label+': visible freshness/status chip');
      const essentialPending=await page.evaluate(()=>window.nexaRadar.state.items.filter(i=>['comorbidities','allergies','medicines'].includes(i.concept)).map(i=>i.concept));
      assert.equal(new Set(essentialPending).size,3,label+': essentials stay pending');rep[label+'_essential_pending']=essentialPending;
      assert.ok(await page.locator('#r3Focus .r3-card').count()<=3,label+': maximum three priorities');
      // Act on visible Radar 3 controls, not the retained hidden Radar 2 markup.
      const quick=page.locator('#r3Focus .r3-card').filter({has:page.locator('[data-a="not_applicable"]')}).first();
      // Dyspnea is deliberately not answered in this fixture: a binary clinical question is pending.
      await page.waitForFunction(()=>window.nexaRadar.state.items.some(i=>i.id==='dyspnea'));
      if(!(await quick.isVisible())&&await page.locator('#r3Next [data-q="dyspnea"]').isVisible())await page.locator('#r3Next [data-q="dyspnea"]').click();
      await quick.waitFor({state:'visible'});
      const strip=await quick.locator('button').allTextContents();
      for(const choice of ['SIM','NÃO','NSA','Não sabe'])assert.ok(strip.includes(choice),label+': quick option '+choice);
      rep[label+'_strip']=strip;
      await shot('02-respostas-rapidas');
      const feverMarkup=await page.evaluate(()=>window.nexaRadarQuickAnswersS103.markup({id:'fever',concept:'fever',answerType:'boolean',category:'history',status:'to_ask'}));
      assert.ok(/referida \(não aferida\)/.test(feverMarkup)&&/aferida \(°C\)/.test(feverMarkup)&&!/data-value="Sim"/.test(feverMarkup),label+': fever offers referida/aferida, no bare Sim');
      const essMarkup=await page.evaluate(()=>window.nexaRadarQuickAnswersS103.markup({id:'allergies',concept:'allergies',answerType:'text',category:'history',status:'to_ask'}));
      assert.ok(/Sim — descrever/.test(essMarkup)&&!/NSA/.test(essMarkup)&&/Não sabe informar/.test(essMarkup),label+': essentials: describe-or-No, no NSA, "Não sabe informar" is written');
      // Keep the legacy renderer contract above, and exercise the actual active UI below.
      const note=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.field[data-key] textarea')].map(e=>[e.closest('.field').dataset.key,e.value])));
      const before=await note();
      const target=await quick.getAttribute('data-r3item');
      await quick.getByRole('button',{name:'Não sabe',exact:true}).click();
      await page.waitForFunction(id=>window.nexaRadar.snapshot().ledger[id]?.action==='does_not_know',target);
      assert.deepEqual(await note(),before,label+': Não sabe wrote nothing to the note');
      rep[label+'_nao_sabe']={id:target,note_unchanged:true};
      // Undo, then NSA on the same actual question; neither denotes a clinical negative.
      await page.locator('#r3Focus [data-r3="undo"]:enabled').click();
      await page.waitForFunction(id=>!window.nexaRadar.snapshot().ledger[id],target);
      const restored=page.locator('#r3Focus [data-r3item="'+target+'"]');
      if(!(await restored.isVisible()))await page.locator('#r3Next [data-q="'+target+'"]').click();
      await restored.getByRole('button',{name:'NSA',exact:true}).click();
      await page.waitForFunction(id=>window.nexaRadar.snapshot().ledger[id]?.action==='not_applicable',target);
      assert.deepEqual(await note(),before,label+': NSA wrote nothing to the note');
      // Explicit free-text complement on the allergy question, stored solely in the consultive ledger.
      await page.locator('#r3Ess [data-c="allergies"]').click();
      const allergy=page.locator('#r3EssEdit [data-r3item="allergies"]');
      await allergy.locator('[data-r3="detail"]').click();
      await allergy.locator('[data-r3="comp"]').fill('Relato sintético de reação cutânea');
      await allergy.locator('[data-r3="save"]').click();
      await page.waitForFunction(()=>window.nexaRadar.snapshot().ledger.allergies?.action==='answer');
      assert.match(JSON.stringify(await page.evaluate(()=>window.nexaRadar.snapshot().ledger.allergies)),/Relato sintético de reação cutânea/);
      assert.deepEqual(await note(),before,label+': consultive complement must not write to the note');
      rep[label+'_complement']={id:'allergies',action:'answer',note_unchanged:true};
      await page.locator('#r3Focus [data-r3="undo"]:enabled').click();
      await page.waitForFunction(()=>!window.nexaRadar.snapshot().ledger.allergies);
      assert.deepEqual(await note(),before,label+': undo preserves the note');
      // contradiction: allergy denied in the note but reported in the conversation
      await page.evaluate(()=>{const el=document.querySelector('.field[data-key="alergias"] textarea');el.value='Nega alergias.';el.dispatchEvent(new Event('input',{bubbles:true}))});
      await page.waitForFunction(()=>window.__qa.channels.length>0);
      await page.evaluate(()=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'s103-allergy-conflict',transcript:'Paciente: Tenho alergia a dipirona.'})}));
      await page.waitForFunction(()=>window.nexaRadar.state.items.some(i=>i.category==='contradiction'||i.status==='confirm'));
      rep[label+'_contradiction_items']=await page.evaluate(()=>window.nexaRadar.state.items.filter(i=>i.category==='contradiction'||i.status==='confirm').length);assert.ok(rep[label+'_contradiction_items']>0,label+': contradiction detected');await shot('03-contradicoes-revisao');
      // API unavailable: provider failure keeps local checks, never shows old result as current
      await page.evaluate(()=>{const f=window.fetch;window.fetch=async(u,i)=>{if(String(u&&u.url||u).includes('realtime-radar'))return new Response('{}',{status:503});return f(u,i)}});
      await page.evaluate(()=>window.nexaRadar.analyzeRemote());await page.waitForFunction(()=>['unavailable'].includes(window.nexaRadar.state.remote?.status),null,{timeout:15000});
      const st=await page.evaluate(()=>({remote:window.nexaRadar.state.remote,items:window.nexaRadar.state.items.length}));assert.equal(st.remote.status,'unavailable');assert.equal(st.remote.local_checks,'active');assert.ok(st.items>0,'local checks keep working');await shot('04-api-indisponivel');
      // clarified / closing summary
      const end=page.locator('#nfTopEnd:visible,#nfFinish:visible').first();
      const endLayout=await page.evaluate(()=>({header:document.getElementById('nexaMobileHeader')?.getBoundingClientRect().toJSON(),toolbar:document.getElementById('nfTop')?.getBoundingClientRect().toJSON(),end:document.getElementById('nfTopEnd')?.getBoundingClientRect().toJSON(),offset:getComputedStyle(document.body).getPropertyValue('--r3-hdr'),viewport:innerHeight}));
      console.log(label+' end layout '+JSON.stringify(endLayout));
      await end.click();
      await page.waitForFunction(()=>window.nexaRadar.state.transcriptStatus==='stopped');
      const closing=await page.locator('#r3Close .r3-close').innerText();assert.ok(/Resumo da consulta/.test(closing)&&/não indica consulta completa nem segurança clínica/.test(closing)&&/finalização não é bloqueada por pendências/.test(closing),label+': closing summary');rep[label+'_closing']=closing.slice(0,200);
      await shot('05-encerramento-resumo');
      const clarified=page.locator('#r3Clar');assert.ok(await clarified.isVisible(),label+': clarified information');await shot('06-esclarecidas',clarified);
      assert.deepEqual(errs.filter(e=>!/ResizeObserver|Non-Error|CAMPOS_ALTERADOS_DURANTE_SALVAMENTO/.test(e)),[],label+': page errors');
      await ctx.close();
    }
    console.log('S103_VISUAL_PASS '+JSON.stringify(rep));
  }finally{await browser.close().catch(()=>{});server.close()}
}
main().catch(e=>{console.error('S103_VISUAL_FAIL',e&&e.stack||e);process.exit(1)});
