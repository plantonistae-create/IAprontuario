/* S10.3 visual gallery on the REAL page (fixtures stand in for Supabase/AI only). Desktop 1440 + mobile 390; states: consult+items, essentials, quick-answer open, contradiction, API unavailable, clarified, closing summary.
 * Usage: node tests/nexa-s103-visual.e2e.cjs [outDir]   (asserts structure too: grouped headers, NSA/Não sabe buttons, fever choices, status chip, closing summary) */
const {chromium}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const out=process.argv[2]||path.join(process.env.HOME,'Documents/NEXA/S103-CLAUDE/galeria');fs.mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const server=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let b=fs.readFileSync(full);if(f==='/index.html')b=Buffer.from(b.toString().replace('<head>','<head><script>'+fixture.replace(/<\/script/gi,'<\\/script')+'</script>'));res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});const rep={};
  try{
    for(const [label,vp] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const ctx=await browser.newContext({viewport:vp,permissions:['microphone']}),page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('dialog',d=>d.accept());const errs=[];page.on('pageerror',e=>errs.push(e.message));
      await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'));
      if(await page.locator('#nexaNewCaseBtn').isVisible().catch(()=>false))await page.locator('#nexaNewCaseBtn').click();
      await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');
      const card=page.locator('#realtimeRadarCard');
      const shot=async(name,el=card)=>{await el.scrollIntoViewIfNeeded().catch(()=>{});await sleep(250);await page.screenshot({path:path.join(out,`${label}-${name}.png`),fullPage:false});};
      // NOTE: the page throws the known CAMPOS_ALTERADOS_DURANTE_SALVAMENTO (docs/NEXA_S93_COMBINED_FIX.md) when a script edits fields while an autosave is in flight; it is filtered ONLY here.
      // context: respiratory complaint, fever mentioned, allergies/comorbidities unknown
      await page.evaluate(()=>{const set=(k,v)=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}};set('queixa_principal','Tosse e falta de ar há 3 dias.');set('hda','Paciente refere tosse produtiva, falta de ar aos esforços e febre não aferida.')});
      await page.waitForFunction(()=>window.nexaRadar.state.items.length>=3,null,{timeout:20000});await sleep(500);
      await shot('01-consulta-radar');
      const html=await card.innerHTML();
      assert.match(html,/ng-group/,label+': grouped headers');assert.match(html,/>NSA</,label+': NSA button (full list)');assert.match(html,/Não sabe</,label+': Não sabe button (full list)');assert.match(html,/IA:/,label+': remote freshness chip');
      const groups=await page.evaluate(()=>[...document.querySelectorAll('#radarQuestions .ng-group')].map(x=>x.textContent));assert.ok(groups.length>=1,label+': at least one group');
      // essentials stay pending until clarified (never invented negatives)
      const essentialPending=await page.evaluate(()=>window.nexaRadar.state.items.filter(i=>['comorbidities','allergies','medicines'].includes(i.concept)).map(i=>i.concept));rep[label+'_essential_pending']=essentialPending;
      // quick answers on the FOCUSED question of the fast view (one tap, no navigation)
      await page.waitForFunction(()=>document.querySelector('.nexa-quick18160 button[data-quick]'));
      const strip=await page.evaluate(()=>{const s=document.querySelector('.nexa-quick18160');return s?[...s.querySelectorAll('button')].map(b=>b.textContent.trim()):null});
      assert.ok(strip&&strip.includes('Não sabe')&&strip.includes('NSA')&&strip.includes('Registrar'),label+': strip buttons '+JSON.stringify(strip));rep[label+'_strip']=strip;
      await shot('02-respostas-rapidas');
      const feverMarkup=await page.evaluate(()=>window.nexaRadarQuickAnswersS103.markup({id:'fever',concept:'fever',answerType:'boolean',category:'history',status:'to_ask'}));
      assert.ok(/referida \(não aferida\)/.test(feverMarkup)&&/aferida \(°C\)/.test(feverMarkup)&&!/data-value="Sim"/.test(feverMarkup),label+': fever offers referida/aferida, no bare Sim');
      const essMarkup=await page.evaluate(()=>window.nexaRadarQuickAnswersS103.markup({id:'allergies',concept:'allergies',answerType:'text',category:'history',status:'to_ask'}));
      assert.ok(/Sim — descrever/.test(essMarkup)&&!/NSA/.test(essMarkup)&&/Não sabe informar/.test(essMarkup),label+': essentials: describe-or-No, no NSA, "Não sabe informar" is written');
      // NÃO SABE by tap = status-only
      const hdaBefore=await page.evaluate(()=>document.querySelector('.field[data-key="hda"] textarea').value);
      const target=await page.evaluate(()=>document.querySelector('.nexa-quick18160').dataset.quickFor);
      await page.locator('.nexa-quick18160 button[data-action="does_not_know"]').first().click();
      await page.waitForFunction(id=>window.nexaRadar.snapshot().ledger[id]?.action==='does_not_know',target);
      const same=await page.evaluate(()=>document.querySelector('.field[data-key="hda"] textarea').value);assert.equal(same,hdaBefore,label+': Não sabe wrote nothing to the note');rep[label+'_nao_sabe']={id:target,note_unchanged:true};
      // complement path on the next focused question: free text answer reaches the ledger and the note; undo restores
      await page.waitForFunction(id=>document.querySelector('.nexa-quick18160')&&document.querySelector('.nexa-quick18160').dataset.quickFor!==id,target);
      const t2=await page.evaluate(()=>document.querySelector('.nexa-quick18160').dataset.quickFor);
      await page.locator('.nexa-quick18160 .nexa-quick-input18160').fill('93% em ar ambiente');await page.locator('.nexa-quick18160 [data-quick="save"]').click();
      await page.waitForFunction(id=>window.nexaRadar.snapshot().ledger[id]?.action==='answer',t2);rep[label+'_complement']={id:t2,action:'answer'};
      assert.equal(await page.evaluate(()=>window.nexaRadar.undoLast()),true,label+': undo available');
      await page.waitForFunction(id=>!window.nexaRadar.snapshot().ledger[id],t2);
      // contradiction: allergy denied in the note but reported in the conversation
      await page.evaluate(()=>{const el=document.querySelector('.field[data-key="alergias"] textarea');el.value='Nega alergias.';el.dispatchEvent(new Event('input',{bubbles:true}))});
      await page.evaluate(()=>{window.realtimeTranscript='Paciente: tenho alergia a dipirona.\nMédico: certo, anotado.'});await page.evaluate(()=>window.nexaRadar.recalculate({remote:false}));await sleep(500);
      rep[label+'_contradiction_items']=await page.evaluate(()=>window.nexaRadar.state.items.filter(i=>i.category==='contradiction'||i.status==='confirm').length);await shot('03-contradicoes-revisao');
      // API unavailable: provider failure keeps local checks, never shows old result as current
      await page.evaluate(()=>{const f=window.fetch;window.fetch=async(u,i)=>{if(String(u&&u.url||u).includes('realtime-radar'))return new Response('{}',{status:503});return f(u,i)}});
      await page.evaluate(()=>window.nexaRadar.analyzeRemote());await page.waitForFunction(()=>['unavailable'].includes(window.nexaRadar.state.remote?.status),null,{timeout:15000});
      const st=await page.evaluate(()=>({remote:window.nexaRadar.state.remote,items:window.nexaRadar.state.items.length}));assert.equal(st.remote.status,'unavailable');assert.equal(st.remote.local_checks,'active');assert.ok(st.items>0,'local checks keep working');await shot('04-api-indisponivel');
      // clarified / closing summary
      await page.evaluate(()=>window.nexaRadar.setTranscriptStatus('stopped'));await sleep(500);
      const closing=await page.evaluate(()=>{const e=document.getElementById('ngCloseSummary');return e&&!e.hidden?e.textContent:null});assert.ok(closing&&/Resumo do encerramento/.test(closing)&&/Nada é marcado como resolvido/.test(closing),label+': closing summary');rep[label+'_closing']=closing.slice(0,200);
      await shot('05-encerramento-resumo');
      const clarified=page.locator('#ngClarified');await page.evaluate(()=>{const d=document.querySelector('#ngClarified')?.closest('details');d&&d.setAttribute('open','')});await shot('06-esclarecidas');
      assert.deepEqual(errs.filter(e=>!/ResizeObserver|Non-Error|CAMPOS_ALTERADOS_DURANTE_SALVAMENTO/.test(e)),[],label+': page errors');
      await ctx.close();
    }
    console.log('S103_VISUAL_PASS '+JSON.stringify(rep));
  }finally{await browser.close().catch(()=>{});server.close()}
}
main().catch(e=>{console.error('S103_VISUAL_FAIL',e&&e.stack||e);process.exit(1)});
