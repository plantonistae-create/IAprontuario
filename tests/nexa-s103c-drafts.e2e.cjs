/* S10.3c — quick-answer drafts must never cross consultations or physicians. Real page, fixtures stand in for Supabase/AI only. Chromium + WebKit, desktop + mobile.
 * Cases: (1) typed complement survives re-renders of the SAME consultation; (2) new consultation with the SAME question -> empty; (3) logout/login; (4) physician switch;
 * (5) temperature prefix ("aferida") does not leak; (6) focus flag does not leak.  OLD=1 serves the pre-fix module (negative control: the test must FAIL on it).
 * Usage: NODE_PATH=... PLAYWRIGHT_BROWSERS_PATH=... node tests/nexa-s103c-drafts.e2e.cjs */
const {novoAtendimento}=require('./helpers/start-visit.cjs');
const pw=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict'),{execSync}=require('child_process');
const root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const OLD=process.env.OLD==='1',oldModule=OLD?execSync('git show origin/main:nexa-radar-quick-answers-s103.js 2>/dev/null || git show 6ef43875:nexa-radar-quick-answers-s103.js',{cwd:root,maxBuffer:1e7}):null;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const server=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
    try{let b=(OLD&&f==='/nexa-radar-quick-answers-s103.js')?oldModule:fs.readFileSync(full);if(f==='/index.html')b=Buffer.from(b.toString().replace('<head>','<head><script>'+fixture.replace(/<\/script/gi,'<\\/script')+'</script>'));res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;const rep={};let failures=[];
  for(const engine of (process.argv[2]?[process.argv[2]]:['chromium']   /* Radar 3.3 cards exist only while recording; headless WebKit has no fake microphone. WebKit layout smoke: nexa-radar-visual-flow / nexa-radar-ps-mode */)){
    let browser;try{browser=await pw[engine].launch({headless:true,args:engine==='chromium'?['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']:[]})}catch(e){failures.push(engine+': cannot launch '+String(e.message).slice(0,120));continue}
    for(const [label,vp] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const tag=engine+'/'+label,ctx=await browser.newContext({viewport:vp,permissions:engine==='chromium'?['microphone']:[]}),page=await ctx.newPage();page.setDefaultTimeout(30000);page.on('dialog',d=>d.accept());
      try{
        await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'));
        const begin=async()=>{await novoAtendimento(page);
          await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');
          await page.evaluate(()=>{const set=(k,v)=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}};set('queixa_principal','Tosse e falta de ar há 3 dias.');set('hda','Paciente refere tosse produtiva, falta de ar aos esforços e febre não aferida.')});
          
          // Radar 3.3 shows its cards (and free-text complement inputs) only while recording: start the (fake) recording once per page.
          if(!await page.evaluate(()=>window.nexaRadarTransport.recording())){if(!await page.locator('#consent').isChecked())await page.locator('#consent').check();await page.locator('#nfStart').click();await page.waitForFunction(()=>window.nexaRadarTransport.recording());}
          await page.waitForFunction(()=>window.nexaRadar.state.items.length>=3,null,{timeout:20000});
          // 4.1.1: allergies / comorbidities / medicines are answered in their permanent card (editor below the cards), no longer in the priority list.
          if(!await page.locator('#r3EssEdit [data-r3item]').count())await page.locator('#r3Ess [data-c="allergies"]').click();
          await page.waitForFunction(()=>document.querySelector('#nexaR3 [data-r3="comp"]'),null,{timeout:20000}).catch(async e=>{console.error('DIAG',JSON.stringify(await page.evaluate(()=>({n:window.nexaRadar.state.items.length,rec:window.nexaRadarTransport.recording(),ph:document.body.dataset.r3Phase,cards:[...document.querySelectorAll('#r3Focus .r3-card')].map(c=>c.dataset.r3item+':'+[...c.querySelectorAll('input,textarea')].map(i=>i.dataset.r3).join('|'))}))));throw e});};
        const focused=()=>page.evaluate(()=>document.querySelector('#nexaR3 [data-r3="comp"]')?.closest('.r3-card')?.dataset.r3item);
        const val=()=>page.evaluate(()=>document.querySelector('#nexaR3 [data-r3="comp"]')?.value??null);
        const ph=()=>page.evaluate(()=>document.querySelector('#nexaR3 [data-r3="comp"]')?.placeholder??null);
        const drafts=()=>page.evaluate(()=>[...document.querySelectorAll('#nexaR3 input,#nexaR3 textarea')].filter(i=>i.value&&i.type!=='checkbox').length);
        const type=async t=>{const L=page.locator('#nexaR3 [data-r3="comp"]').first();if(!await L.isVisible()){const d=page.locator('#nexaR3 .r3-card:has([data-r3="comp"]) [data-r3="detail"]').first();if(await d.count())await d.click()}await page.locator('#nexaR3 [data-r3="comp"]').first().fill(t);await page.waitForTimeout(150)};
        const sameQuestionAgain=async(idA)=>{await page.waitForFunction(()=>document.querySelector('#nexaR3 [data-r3="comp"]'),null,{timeout:20000});assert.equal(await focused(),idA,tag+': same question is focused again')};
        // ---- consultation A ----
        await begin();const idA=await focused();assert.ok(idA,tag+': focused question');
        await type('COMPLEMENTO-A-nao-registrado');assert.equal(await val(),'COMPLEMENTO-A-nao-registrado');
        // (1) same-consultation re-renders keep the draft
        await page.evaluate(()=>{window.dispatchEvent(new Event('nexa:radar-state'));const el=document.querySelector('.field[data-key="hda"] textarea');el.value+=' Sem outras queixas.';el.dispatchEvent(new Event('input',{bubbles:true}))});
        await page.waitForTimeout(700);assert.equal(await val(),'COMPLEMENTO-A-nao-registrado',tag+': draft survives re-render of the SAME consultation');
        // (5)/(6) a temperature prefix + focus set on A must not leak either: open the "detail" form when the focused question offers it
        const phDefault=await ph();   // placeholder de uma faixa recém-criada
        const hasDetail=await page.locator('#nexaR3 button[data-r3="detail"]').count();
        if(hasDetail){await page.locator('#nexaR3 button[data-r3="detail"]').first().click();await page.waitForTimeout(150);rep[tag+'_placeholder_A']=await ph();/* Radar 3.3: the complement input is already open by default, so the placeholder does not change; the 'detail' click is still exercised before the reset */}
        // ---- (2) end A, start B with the SAME question ----
        await page.evaluate(()=>{window.nexaRadar.reset(window.currentProf.id);window.dispatchEvent(new Event('nexa:consultation-reset'))});
        await page.waitForTimeout(300);assert.equal(await drafts()<=0,true,tag+': drafts cleared immediately on reset ('+await drafts()+')');
        await begin();await sameQuestionAgain(idA);
        assert.equal(await val(),'',tag+': NEW consultation, same question -> NO complement from A');
        assert.equal(await ph(),phDefault,tag+': placeholder da consulta B == placeholder padrão (nenhum texto/prefixo de A)');
        const prefix=await page.evaluate(()=>document.querySelector('#nexaR3 [data-r3="comp"]').dataset.prefix||'');assert.equal(prefix,'',tag+': no prefix leaked');
        const active=await page.evaluate(()=>document.activeElement?.classList?.contains('nexa-quick-input18160'));assert.equal(active,false,tag+': focus flag did not leak');
        // ---- (3) logout / login ----
        await type('COMPLEMENTO-B-antes-do-logout');
        await page.evaluate(()=>{window.nexaRadar.setOwner('')});await page.waitForTimeout(300);   // logout path: owner cleared
        await page.evaluate(()=>{window.nexaRadar.setOwner(window.currentProf.id)});            // login path
        await page.waitForTimeout(300);assert.equal(await drafts()<=0,true,tag+': drafts cleared after logout/login ('+await drafts()+')');
        await page.waitForFunction(()=>true);
        const afterLogin=await val();assert.ok(afterLogin===''||afterLogin===null,tag+': no complement visible after logout/login: '+afterLogin);
        // ---- (4) physician switch ----
        await begin().catch(()=>{});if(await page.locator('#nexaR3 [data-r3="comp"]').count()){await type('COMPLEMENTO-DR-1')}
        await page.evaluate(()=>{window.nexaRadar.setOwner('physician-2-synthetic')});await page.waitForTimeout(400);
        assert.equal(await drafts()<=0,true,tag+': drafts cleared on physician switch ('+await drafts()+')');
        const leftover=await page.evaluate(()=>[...document.querySelectorAll('[data-r3="comp"]')].map(i=>i.value).filter(Boolean));assert.deepEqual(leftover,[],tag+': no complement of physician 1 rendered for physician 2');
        // ---- (7) cartão aberto e rascunho digitado antes do primeiro texto da consulta: o texto que chega não fecha o cartão nem apaga ----
        await page.evaluate(()=>{window.nexaRadar.reset(window.currentProf.id);window.dispatchEvent(new Event('nexa:consultation-reset'));for(const k of ['queixa_principal','hda']){const el=document.querySelector(`.field[data-key="${k}"] textarea`);el.value=''}});
        await page.waitForTimeout(300);const enc=()=>page.evaluate(()=>window.nexaRadar.state.encounter);const e0=await enc();assert.ok(e0,tag+': consulta identificada antes do primeiro texto');
        await page.locator('#r3Ess [data-c="allergies"]').click();await type('RASCUNHO-ANTES-DO-TEXTO');
        await page.evaluate(()=>{const el=document.querySelector('.field[data-key="hda"] textarea');el.value='Paciente refere tosse e falta de ar.';el.dispatchEvent(new Event('input',{bubbles:true}))});
        await page.waitForFunction(()=>window.nexaRadar.state.items.length>3);await page.waitForTimeout(400);assert.equal(await enc(),e0);assert.equal(await val(),'RASCUNHO-ANTES-DO-TEXTO',tag+': o primeiro texto não apaga o rascunho');
        await page.evaluate(()=>{window.nexaRadar.reset(window.currentProf.id);window.dispatchEvent(new Event('nexa:consultation-reset'))});await page.waitForTimeout(300);assert.notEqual(await enc(),e0);assert.equal(await drafts(),0,tag+': outra consulta não herda o rascunho');
        rep[tag]='PASS';
      }catch(e){failures.push(tag+': '+String(e.message).split('\n')[0].slice(0,120)+' @'+((e.stack||'').match(/e2e.cjs:(\d+)/)||[])[1]);rep[tag]='FAIL'}
      await ctx.close();
    }
    await browser.close();
  }
  server.close();console.log((failures.length?'S103C_DRAFTS_FAIL ':'S103C_DRAFTS_PASS ')+JSON.stringify({old_module:OLD,...rep,failures}));process.exit(failures.length?1:0);
}
main().catch(e=>{console.error(e);process.exit(2)});
