// Servidor de homologação: rota /studio abre o Radar Studio diretamente; porta ocupada cai para a seguinte; nenhum serviço externo.
const {chromium}=require('playwright');const assert=require('node:assert/strict'),net=require('net'),{spawn}=require('child_process'),path=require('path');
const root=path.resolve(__dirname,'..');
(async()=>{const blocker=net.createServer().listen(0,'127.0.0.1');await new Promise(r=>blocker.on('listening',r));const base=blocker.address().port;
 const child=spawn(process.execPath,['homologacao/servidor.cjs'],{cwd:root,env:{...process.env,HML_PORT:String(base),HML_NO_OPEN:'1',HML_TEST:'1',HML_OUT:require('os').tmpdir()+'/hml-studio-test'}});
 let out='';child.stdout.on('data',d=>out+=d);await new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error('servidor não subiu: '+out)),8000);child.stdout.on('data',()=>{if(/Radar Studio direto/.test(out)){clearTimeout(t);ok()}})});
 assert.match(out,/ocupada; tentando/,'porta ocupada: avisa e usa a seguinte');const url=out.match(/Radar Studio direto : (\S+)/)[1];
 const b=await chromium.launch();const p=await b.newPage();const ext=[];p.on('request',r=>{const u=r.url();if(!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(u))ext.push(u)});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(url);await p.waitForSelector('#hmlStudio #rsFamilies',{timeout:20000});assert.match(await p.textContent('#hmlStudio'),/HOMOLOGAÇÃO DO RADAR STUDIO/);
 await p.click('#hmlStudio #rsNewDraft');await p.click('#hmlStudio [data-rs-tab="versions"]');await p.waitForSelector('#rsSync');assert.match(await p.textContent('#rsSyncStatus'),/LABORATÓRIO/);
 assert.deepEqual(ext,[],'nenhuma requisição fora de 127.0.0.1: '+ext.join(','));assert.deepEqual(errs,[]);await b.close();child.kill();blocker.close();console.log('HML_STUDIO_E2E_PASS')})().catch(e=>{console.error(e);process.exit(1)});
