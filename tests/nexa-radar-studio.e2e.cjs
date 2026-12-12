const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const watchdog=setTimeout(()=>{console.error('Radar Studio E2E exceeded 240 s');process.exit(1)},240000);watchdog.unref();
const root=path.resolve(__dirname,'..');const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const MIME={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'};
function serve(){return http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
 try{let b=fs.readFileSync(full);if(f==='/index.html')b=b.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+(req.url.includes('admin=1')?fixture.replace('is_admin:false,is_reviewer:false','is_admin:true,is_reviewer:false'):fixture)+'</script>');res.setHeader('Content-Type',MIME[path.extname(f)]||'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}})}
// Caminho real do médico administrador: o painel de auditoria abre sozinho para admin; "Protocolos" o fecha e abre o NEXA Core,
// onde o botão do Radar Studio é clicado com clique real (sem evaluate/force).
async function openStudio(p){await p.waitForSelector('#nexaAuditExact.open');
 await p.locator('#nexaAuditExact [data-ax-view="protocols"]:visible').first().click();
 await p.waitForSelector('#coreAdminModal.open');await p.waitForFunction(()=>!document.querySelector('#nexaAuditExact.open'));
 await p.click('#openRadarStudioBtn');await p.waitForSelector('#rsFamilies')}
async function run(engine,name,port,vp={width:1280,height:900},mobile=false){name+=mobile?'-mobile':'-desktop';
 const browser=await engine.launch();const ctx=await browser.newContext(mobile?{viewport:vp,hasTouch:true,isMobile:engine===chromium}:{viewport:vp});const p=await ctx.newPage();p.setDefaultTimeout(20000);const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept('Validação clínica de teste com casos sintéticos autorizados'));
 await p.addInitScript(()=>{});await p.goto(`http://127.0.0.1:${port}/?admin=1`);
 await p.waitForFunction(()=>window.currentProf?.is_admin&&window.NexaRadarStudioUI);
 // não administrador: Studio só leitura; qualquer edição é negada e auditada
 await p.waitForSelector('#nexaAuditExact.open');await p.evaluate(()=>{const d=document.createElement('div');d.id='rsRO';d.style.cssText='position:fixed;inset:0;z-index:200000;background:#fff;overflow:auto';document.body.appendChild(d);return window.NexaRadarStudioUI.mount(d,{owner:'medico-ro',isAdmin:false})});await p.waitForSelector('#rsRO #rsFamilies');
 await p.click('#rsRO #rsNewDraft');await p.waitForSelector('#rsRO #rsMsg.bad');assert.match(await p.textContent('#rsRO #rsMsg'),/somente o médico administrador/i);await p.evaluate(()=>{window.NexaRadarStudioUI.unmount();document.getElementById('rsRO').remove()});
 // administrador
 await openStudio(p);await p.waitForSelector('#rsFamilies');
 assert.equal(await p.locator('.rs-card[data-fam]').count(),12,'12 trilhas');
 assert.equal(await p.locator('#rsExpansion details[data-exp]').count(),18,'18 propostas de expansão (não operacionais)');await p.fill('#rsSearch','apendic');await p.waitForFunction(()=>document.querySelectorAll('#rsExpansion details[data-exp]').length===1);await p.locator('#rsExpansion details[data-exp] summary').click();assert.match(await p.textContent('#rsExpansion details[data-exp]'),/Perguntas prioritárias[\s\S]*humes-bmj-2006/);await p.fill('#rsSearch','');
 await p.fill('#rsSearch','lombar');await p.waitForFunction(()=>document.querySelectorAll('.rs-card[data-fam]').length===1);await p.fill('#rsSearch','');
 await p.click('#rsNewDraft');await p.waitForSelector('#rsDraftBar .rs-badge.cust');
 // abrir trilha e editar pergunta + reordenar
 await p.click('.rs-card[data-fam="cefaleia"] .btn');await p.waitForSelector('#rsQuestions .rs-q');
 const first=await p.locator('#rsQuestions .rs-q').first().getAttribute('data-q');
 // desativar pergunta de gravidade é alto risco: cancelar não altera; aceitar marca risco alto
 const sevCard=p.locator('#rsQuestions .rs-q',{hasText:'Gravidade'}).first();const sevKey=await sevCard.getAttribute('data-q');
 await sevCard.locator('input[type=checkbox]').first().uncheck();await p.waitForSelector('#rsMsg');assert.match(await p.textContent('#rsMsg'),/ALTO/);
 // nova pergunta sem justificativa é recusada; com justificativa é criada
 await p.fill('#rsNewQText','Há antecedente de enxaqueca na família?');await p.click('#rsNewQBtn');assert.match(await p.textContent('#rsMsg'),/recusada/i);
 assert.equal(await p.inputValue('#rsNewQText'),'Há antecedente de enxaqueca na família?','recusa não apaga o que foi digitado');await p.fill('#rsNewQJust','Antecedente familiar ajuda a diferenciar cefaleia primária.');await p.click('#rsNewQBtn');assert.match(await p.textContent('#rsMsg'),/Salvo no rascunho/);
 assert.ok(await p.locator('#rsQuestions .rs-q',{hasText:'enxaqueca na família'}).count()===1);
 // reordenar com botão ↓ numa pergunta essencial
 const ess=p.locator('#rsQuestions .rs-q:not(.rs-blocked)',{hasText:'Essencial'}).first();const ek=await ess.getAttribute('data-q');await ess.getByLabel('Descer').click();
 assert.notEqual(await p.locator('#rsQuestions .rs-q').nth(0).getAttribute('data-q')===ek,true);
 // as 3 prioritárias: escolha direta (vaga 1) persiste e muda a ordem; padrão restaurável
 await p.selectOption('#rsTop3Slots select >> nth=0','patternChange');await p.waitForSelector('#rsMsg');assert.equal(await p.inputValue('#rsTop3Slots select >> nth=0'),'patternChange','preferência 1 persistiu');
 await p.click('#rsTop3 [data-act="top3-reset"]');assert.equal(await p.inputValue('#rsTop3Slots select >> nth=0'),'','padrão restaurado');
 // arrastar para reorganizar (Pointer Events: mouse real via dragTo): 2ª pergunta solta sobre a 1ª
 const qs0=await p.locator('#rsQuestions .rs-q').evaluateAll(n=>n.map(x=>x.dataset.q));
 await p.locator('#rsQuestions .rs-q').nth(1).scrollIntoViewIfNeeded();await p.locator('#rsQuestions .rs-q').nth(1).locator('.rs-handle').dragTo(p.locator('#rsQuestions .rs-q').nth(0).locator('.rs-handle'));
 await p.waitForFunction(k=>document.querySelector('#rsQuestions .rs-q')?.dataset.q===k,qs0[1]);
 // toque: sequência de Pointer Events pointerType=touch (o Playwright não emite arrasto por toque); 3ª pergunta solta sobre a 1ª
 {const before=await p.locator('#rsQuestions .rs-q').evaluateAll(n=>n.map(x=>x.dataset.q));
  await p.evaluate(()=>{const qs=[...document.querySelectorAll('#rsQuestions .rs-q')];const h=qs[2].querySelector('.rs-handle'),a=h.getBoundingClientRect(),b=qs[0].getBoundingClientRect();
   const ev=(t,x,y,tg)=>tg.dispatchEvent(new PointerEvent(t,{pointerId:77,pointerType:'touch',isPrimary:true,bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,buttons:t==='pointerup'?0:1}));
   const x=a.x+a.width/2,y=a.y+a.height/2;ev('pointerdown',x,y,h);ev('pointermove',x,y-20,h);ev('pointermove',b.x+20,b.y+b.height/2,h);ev('pointerup',b.x+20,b.y+b.height/2,h)});
  await p.waitForFunction(k=>document.querySelector('#rsQuestions .rs-q')?.dataset.q===k,before[2]);
  const after=await p.locator('#rsQuestions .rs-q').evaluateAll(n=>n.map(x=>x.dataset.q));assert.equal(after.length,before.length,'nenhuma pergunta perdida no arrasto por toque');
  // botões ↑↓ continuam (acessibilidade): subir a 2ª posição
  await p.locator('#rsQuestions .rs-q').nth(1).getByRole('button',{name:'Subir'}).click();await p.waitForFunction(k=>document.querySelectorAll('#rsQuestions .rs-q')[0]?.dataset.q===k,after[1]);}
 // criar alerta
 await p.fill('#rsNewAText','Febre em adulto com cefaleia');await p.fill('#rsNewAJust','Preferência clínica do plantão.');await p.click('#rsNewABtn');assert.match(await p.textContent('#rsMsg'),/Salvo/);
 // simulador: transições, SIM/NÃO/NSA, comparação
 await p.click('[data-rs-tab="sim"]');await p.check('[data-complaint="cefaleia"]');await p.fill('#rsDur','2');await p.locator('#rsDur').dispatchEvent('change');
 await p.waitForSelector('[data-pq]');assert.ok(await p.locator('[data-pq]').count()<=3);
 const q1=await p.locator('[data-pq]').first().getAttribute('data-pq');await p.locator('[data-pq]').first().locator('[data-ans="nsa"]').click();
 await p.waitForSelector('#rsSim');assert.ok(await p.locator(`[data-pq="${q1}"]`).count()===0,'NSA: pergunta respondida não reaparece');
 await p.check('#rsCompare');await p.waitForSelector('#rsDiff');
 // publicar: sem validação de alto risco é recusado
 await p.click('[data-rs-tab="versions"]');await p.locator('[data-act="submit"]').first().click();await p.waitForSelector('#rsMsg');
 await p.locator('[data-act="approve"]').first().click();assert.match(await p.textContent('#rsMsg'),/alto risco exige validação/i);
 await p.locator('[data-act="highrisk"]').first().click();assert.match(await p.textContent('#rsMsg'),/Validação de alto risco registrada/);
 await p.locator('[data-act="approve"]').first().click();assert.match(await p.textContent('#rsMsg'),/aprovada/i);
 await p.locator('[data-act="publish"]').first().click();assert.match(await p.textContent('#rsMsg'),/publicada/);
 assert.ok(await p.locator('.rs-badge.ok',{hasText:'Ativo'}).count()>=1);
 // persistência: recarregar mantém a versão ativa e a auditoria íntegra
 await p.reload();await p.waitForFunction(()=>window.NexaRadarStudioUI);await openStudio(p);
 await p.click('[data-rs-tab="versions"]');assert.ok(await p.locator('.rs-badge.ok',{hasText:'Ativo'}).count()>=1,'versão ativa persistiu');assert.match(await p.textContent('#rsVersions'),/cadeia íntegra/);
 // fila médica
 await p.click('[data-rs-tab="queue"]');await p.waitForSelector('#rsQueue [data-qkey]');const k=await p.locator('#rsQueue [data-qkey]').first().getAttribute('data-qkey');
 await p.locator('#rsQueue [data-qkey]').first().locator('[data-decide="approved"]').click();assert.match(await p.textContent('#rsMsg'),/justificativa/i);
 await p.locator('#rsQueue [data-qkey]').first().locator('input').fill('Concordo, anexar fonte antes de liberar.');await p.locator(`#rsQueue [data-qkey="${k}"] [data-decide="approved"]`).click();assert.match(await p.textContent('#rsMsg'),/Decisão registrada/);
 // ficha por patologia: decisão em grupo grava uma decisão auditada por item
 await p.waitForSelector('#rsQueue [data-dossier]');assert.ok(await p.locator('#rsQueue [data-dossier]').count()>=12,'fichas por patologia');
 const grp=p.locator('#rsQueue [data-dossier][open] [data-group]').first();const gn=await grp.locator('[data-qkey]').count().catch(()=>0);const nitems=Number((await grp.locator('b').first().textContent()).match(/(\d+) item/)[1]);
 await grp.locator('input').fill('Decisão equivalente registrada em grupo');await grp.locator('[data-gdecide="deferred"]').click();assert.match(await p.textContent('#rsMsg'),new RegExp('Decisão registrada para '+nitems+' itens'));
 // rollback
 await p.click('[data-rs-tab="versions"]');
 // responsivo: sem overflow horizontal em celular
 if(!mobile)await p.setViewportSize({width:390,height:844});const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(over<=1,'sem overflow horizontal no celular: '+over);
 assert.deepEqual(errs,[],name+' erros de página: '+errs.join('|'));
 await browser.close();console.log('OK',name);
}
(async()=>{const s=serve();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;try{await run(chromium,'chromium',port);await run(chromium,'chromium',port,{width:390,height:844},true);if(process.env.NEXA_ENGINES!=='chromium'){await run(webkit,'webkit',port);await run(webkit,'webkit',port,{width:390,height:844},true)}}finally{s.close()}process.exit(0)})().catch(e=>{console.error(e);process.exit(1)});
