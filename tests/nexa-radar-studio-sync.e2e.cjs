// Sincronização do Radar Studio em MODO LABORATÓRIO (remoto simulado no navegador): envio, perda de conexão, conflito, mesclagem,
// exportação/importação sem dados de paciente e recuperação. Nenhuma infraestrutura hospedada é tocada.
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
const watchdog=setTimeout(()=>{console.error('Studio sync E2E exceeded 200 s');process.exit(1)},200000);watchdog.unref();
const root=path.resolve(__dirname,'..');const fixture=fs.readFileSync(path.join(__dirname,'browser-fixture.js'),'utf8');
const MIME={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'};
const srv=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
 try{let b=fs.readFileSync(full);if(f==='/index.html')b=b.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'').replace('<head>','<head><script>'+fixture.replace('is_admin:false,is_reviewer:false','is_admin:true,is_reviewer:false')+'</script>');res.setHeader('Content-Type',MIME[path.extname(f)]||'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}});
async function run(engine,label,port){const browser=await engine.launch();const p=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage();p.setDefaultTimeout(20000);const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(`http://127.0.0.1:${port}/`);await p.waitForFunction(()=>window.NexaRadarStudioUI&&window.NexaRadarStudioSync);
 await p.evaluate(()=>{const d=document.createElement('div');d.id='syncHost';d.style.cssText='position:fixed;inset:0;z-index:200000;background:#fff;overflow:auto';document.body.appendChild(d);return window.NexaRadarStudioUI.mount(d,{owner:'dr-sync',isAdmin:true,syncLab:true})});
 await p.waitForSelector('#syncHost #rsFamilies');
 await p.click('#syncHost #rsNewDraft');await p.click('#syncHost [data-rs-tab="versions"]');await p.waitForSelector('#rsSync');
 assert.match(await p.textContent('#rsSyncStatus'),/MODO LABORATÓRIO/);
 // 1) envio
 await p.click('[data-act="sync-push"]');await p.waitForFunction(()=>/Sincronizado/.test(document.querySelector('#rsMsg')?.textContent||''));
 assert.ok(await p.evaluate(()=>!!localStorage.getItem('nexa.radarstudio.labremote.v1:dr-sync')),'remoto de laboratório gravado');
 // 2) perda de conexão: o Studio continua funcionando, o envio fica pendente
 await p.click('[data-act="sync-offline"]');await p.click('[data-act="sync-push"]');await p.waitForFunction(()=>/Sem conexão/.test(document.querySelector('#rsMsg')?.textContent||''));
 await p.click('[data-act="sync-offline"]');
 // 3) "outro dispositivo" grava uma revisão nova no remoto (mesma regra de CAS do servidor)
 await p.evaluate(async()=>{const seed=await (await fetch('./studio/radar-studio-seed.json')).json(),C=window.NexaRadarStudio,K='nexa.radarstudio.labremote.v1:dr-sync';const row=JSON.parse(localStorage.getItem(K));
  const tmp=C.memStorage();tmp.setItem('nexa.radarstudio.v1:dr-sync',JSON.stringify(row.state));const st=C.createStore({seed,owner:'dr-sync',isAdmin:true,storage:tmp});const n=st.createDraft('outro dispositivo');st.edit(n,c=>{c.q['cefaleia:rash']={enabled:false}});
  const ns=JSON.parse(tmp.getItem('nexa.radarstudio.v1:dr-sync'));localStorage.setItem(K,JSON.stringify({rev:row.rev+1,state:ns,digest:C.digest(ns)}))});
 // 4) edição local concorrente + envio => conflito
 await p.click('#syncHost [data-rs-tab="catalog"]');await p.click('#syncHost [data-rs-tab="versions"]');
 // cria rascunho local novo para ficar "sujo"
 await p.evaluate(()=>{const s=window.NexaRadarStudioUI._store();const n=s.createDraft('local');s.edit(n,c=>{c.q['cefaleia:fever']={order:-1}})});
 await p.click('#syncHost [data-rs-tab="catalog"]');await p.click('#syncHost [data-rs-tab="versions"]');
 await p.click('[data-act="sync-push"]');await p.waitForSelector('#rsConflict');
 // 5) mesclar: traz as locais como rascunhos, nada é ativado
 await p.click('[data-act="sync-merge_as_drafts"]');await p.waitForFunction(()=>/Conflito resolvido/.test(document.querySelector('#rsMsg')?.textContent||''));
 assert.equal(await p.evaluate(()=>window.NexaRadarStudioUI._store().active()),null,'nada ativado pela mesclagem');
 assert.equal(await p.evaluate(()=>window.NexaRadarStudioUI._store().verifyAudit().ok),true);
 // 6) exportar / importar (sem dados de paciente; importa como rascunho)
 await p.click('[data-act="bundle-export"]');const b=await p.inputValue('#rsBundle');const j=JSON.parse(b);assert.equal(j.clinical_config_only,true);assert.ok(!/paciente|transcri/i.test(b.replace(/"clinical_config_only"/,'')),'sem chaves de paciente');
 const before=await p.evaluate(()=>window.NexaRadarStudioUI._store().state().versions.length);await p.click('[data-act="bundle-import"]');await p.waitForFunction(()=>/Importado como rascunho/.test(document.querySelector('#rsMsg')?.textContent||''));
 assert.ok(await p.evaluate(()=>window.NexaRadarStudioUI._store().state().versions.length)>before,'rascunhos importados');
 // 7) recuperação
 await p.click('[data-act="sync-backup"]');await p.click('[data-act="sync-recover"]');await p.waitForFunction(()=>/Recuperado da cópia/.test(document.querySelector('#rsMsg')?.textContent||''));
 assert.deepEqual(errs,[],'sem erros de página: '+errs.join('|'));await browser.close();console.log('OK sync '+label)}
srv.listen(0,'127.0.0.1',async()=>{const port=srv.address().port;try{await run(chromium,'chromium',port);await run(webkit,'webkit',port);console.log('STUDIO_SYNC_E2E_PASS')}catch(e){console.error(e);process.exit(1)}finally{srv.close()}});
