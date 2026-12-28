/* Preferências na conta (dois computadores, sem conexão, cópia ilegível, duas abas) e abertura sem o visual antigo.
 * Conta simulada em memória com a mesma regra de revisão da migração. Uso: node tests/nexa-conta-abertura.e2e.cjs [chromium|webkit] [pasta de fotos] */
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const kind=process.argv[2]||'chromium',fotos=process.argv[3]
;(async()=>{
const {server,port}=await h.serve(),b=await h[kind].launch({headless:true});let ok=true
const t=async(n,f)=>{try{await f();console.log('PASS',kind,n)}catch(e){ok=false;console.log('FAIL',kind,n,String(e.stack).split('\n').slice(0,5).join(' | '))}}
const donos=new Set(),conta={row:null,fora:false,saves:0},rpc=(n,a)=>{donos.add(a.p_owner);if(conta.fora)return{data:null,error:{message:'offline'}};if(n==='nexa_prefs_load')return{data:conta.row,error:null};conta.saves++;if((conta.row?.rev||0)!==a.p_rev)return{data:{ok:false,rev:null},error:null};conta.row={rev:a.p_rev+1,prefs:a.p_prefs};return{data:{ok:true,rev:conta.row.rev},error:null}}
const pcs=[]
/* vigia cada quadro: algo do visual antigo ficou visível sem a cobertura? */
const vigia=()=>{const v=window.__vigia={antigo:0,login:0,coberto:0};const f=()=>{const H=document.documentElement,b=document.body;if(b){if(H.classList.contains('nx-boot'))v.coberto++;else{const on=id=>{const e=document.getElementById(id);return e&&getComputedStyle(e).display!=='none'};if(on('loginGate'))v.login++;else if(on('mainApp')&&!b.classList.contains('commercial41')&&b.classList.contains('nexa-doctor-view'))v.antigo++}}requestAnimationFrame(f)};requestAnimationFrame(f)}
const computador=async({real=false,atraso=0,mobile=false}={})=>{const c=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:950},serviceWorkers:'block'});pcs.push(c);const o='http://127.0.0.1:'+port
 await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==o)return r.abort();if(atraso&&/nexa-.*\.js$/.test(u.pathname))await sleep(atraso);return r.continue().catch(()=>{})})
 await c.exposeFunction('__contaPrefs',(n,a)=>rpc(n,a));await c.addInitScript(()=>{window.NEXA_ABERTURA=true});await c.addInitScript(vigia);if(real)await c.addInitScript(()=>localStorage.setItem('sb-synthetic-auth-mode','real'));return c}
const abrir=async c=>{const p=await c.newPage();p.erros=[];p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>d.accept());await p.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});return p}
const pronto=p=>p.waitForFunction(()=>document.body.classList.contains('commercial41')&&!document.documentElement.classList.contains('nx-boot'),null,{timeout:30000})
const ir=(p,k)=>p.locator('#ce41Side [data-a="nav:'+k+'"]').click()
const criar=async(p,nome)=>{await ir(p,'site');await p.locator('#ce41Page [data-a="profile"]').first().click();await p.fill('#ce41Panel #name',nome);await p.locator('#ce41Panel [data-a^="saveSite"]').click()}
const locais=async p=>{await ir(p,'site');return p.locator('#ce41Page .item b').allTextContents()}
const naConta=async nome=>{for(let i=0;i<60&&!conta.row?.prefs.sites.some(s=>s.name===nome);i++)await sleep(100);assert.ok(conta.row?.prefs.sites.some(s=>s.name===nome),'na conta: '+nome)}
const foto=(p,n)=>fotos&&p.screenshot({path:fotos+'/'+kind+'-'+n+'.png'})
let c1,p1,c2,p2
await t('abertura com sessão: nem login nem visual antigo aparecem; sem envio à conta de um cadastro em branco',async()=>{
 c1=await computador({atraso:120});p1=await abrir(c1);await p1.waitForSelector('#nxBoot');await foto(p1,'abrindo');await pronto(p1);await sleep(400)
 const v=await p1.evaluate(()=>__vigia);assert.equal(v.antigo,0,JSON.stringify(v));assert.equal(v.login,0,JSON.stringify(v));assert.ok(v.coberto>0);assert.equal(conta.saves,0);await foto(p1,'aberto')})
await t('conta nova: convite para personalizar no Início; quem acabou de criar a senha cai direto na tela; dá para pular',async()=>{
 await ir(p1,'home');await p1.locator('#ce41Convite button').click();assert.ok(await p1.locator('#ce41Page [data-a="nav:exames"]').isVisible());assert.ok(await p1.locator('#ce41Page [data-a="nav:condutas"]').isVisible());await foto(p1,'primeiro-acesso')
 const c=await computador();await c.addInitScript(()=>{window.nexaPrimeiroAcesso=true});const p=await abrir(c);await pronto(p);await p.locator('#ce41Page [data-a="guiaOk"]').waitFor({timeout:6000});await c.close()
 await p1.locator('#ce41Page [data-a="guiaOk"]').click();await sleep(900);assert.equal(await p1.locator('#ce41Convite').count(),0);assert.equal(conta.row?.prefs.guia,1)})
await t('módulos executam na ordem da lista',async()=>{const r=await p1.evaluate(()=>[window.nexaModulesReady,typeof window.nexaFinalUiV18!=='undefined'||!!document.getElementById('nfShell'),!!window.nexaContinuousSoap1811]);assert.deepEqual(r,[true,true,true])})
await t('local criado no computador 1 aparece no computador 2, sem cadastrar',async()=>{
 await criar(p1,'UPA Teste');await naConta('UPA Teste');await p1.waitForFunction(()=>/na sua conta/.test(document.getElementById('ce41Panel')?.shadowRoot?.textContent||document.body.textContent),null,{timeout:5000})
 c2=await computador();p2=await abrir(c2);await pronto(p2);await sleep(700);assert.ok((await locais(p2)).includes('UPA Teste'));await foto(p2,'computador2')
 await criar(p2,'Logo depois');await naConta('Logo depois');await p2.reload();await pronto(p2);assert.ok((await locais(p2)).includes('UPA Teste'),'depois de recarregar')})
await t('sem conexão: salva no navegador e sobe depois, sem apagar o que o outro computador fez',async()=>{
 conta.fora=true;await criar(p2,'Hospital Offline');await sleep(800);assert.ok(!conta.row.prefs.sites.some(s=>s.name==='Hospital Offline'))
 conta.fora=false;await criar(p1,'Clínica Um');await naConta('Clínica Um')
 await p2.reload();await pronto(p2);await naConta('Hospital Offline');await sleep(400);const l=await locais(p2);for(const n of ['UPA Teste','Clínica Um','Hospital Offline'])assert.ok(l.includes(n),n+' em '+l)})
await t('cada computador lembra o seu local ativo',async()=>{
 await p1.reload();await pronto(p1);await sleep(500);const ativo=p=>p.locator('#ce41Page .item',{hasText:'Ativo'}).locator('b').textContent()
 await locais(p1);assert.equal(await ativo(p1),'Clínica Um');await locais(p2);assert.equal(await ativo(p2),'Hospital Offline')})
await t('duas abas do mesmo navegador: nenhuma apaga a outra',async()=>{
 const aba=await abrir(c1);await pronto(aba);await sleep(500);await criar(aba,'Da aba 2');await naConta('Da aba 2');await criar(p1,'Da aba 1');await naConta('Da aba 1');assert.ok(conta.row.prefs.sites.some(s=>s.name==='Da aba 2'));await aba.close()})
await t('cópia do navegador ilegível: recupera da conta e guarda a antiga à parte',async()=>{
 await p2.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('nexa.commercial41.'));localStorage.setItem(k,'{"iv":"AAAA","ct":"AAAA"}')});await p2.reload();await pronto(p2);await sleep(800)
 assert.ok((await locais(p2)).includes('UPA Teste'));assert.ok(await p2.evaluate(()=>Object.keys(localStorage).some(k=>k.endsWith('.ilegivel'))));await criar(p2,'Depois');await naConta('Depois')})
await t('nada em claro no navegador',async()=>assert.equal(await p2.evaluate(()=>Object.values({...localStorage}).some(v=>v.includes('UPA Teste'))),false))
await t('sem sessão: mostra a entrada; depois de entrar, vai direto ao visual novo',async()=>{
 const c=await computador({real:true}),p=await abrir(c);await p.waitForFunction(()=>!document.documentElement.classList.contains('nx-boot'));assert.ok(await p.locator('#loginGate').isVisible());await foto(p,'entrada')
 await p.fill('#authEmail','a@example.invalid');await p.fill('#authPassword','senha-sintetica');await p.click('#authSubmitBtn');await pronto(p);await sleep(300);assert.equal((await p.evaluate(()=>__vigia)).antigo,0);assert.deepEqual(p.erros,[])})
await t('celular: abertura sem visual antigo e com os locais da conta',async()=>{
 const c=await computador({mobile:true}),p=await abrir(c);await pronto(p);await sleep(500);assert.equal((await p.evaluate(()=>__vigia)).antigo,0);await p.locator('#nmMenu').click();await ir(p,'site');assert.ok((await p.locator('#ce41Page .item b').allTextContents()).includes('UPA Teste'));await foto(p,'celular')})
await t('celular com internet lenta (arquivos chegam depois de 16 s): nenhum quadro do visual antigo',async()=>{
 const c=await computador({mobile:true});await c.route('**/nexa-final-ui-v18.js*',async r=>{await sleep(16000);r.fallback()});const p=await abrir(c);await p.waitForFunction(()=>document.body.classList.contains('commercial41')&&!document.documentElement.classList.contains('nx-boot'),null,{timeout:45000});await sleep(300);assert.equal((await p.evaluate(()=>__vigia)).antigo,0);await c.close()})
await t('celular: a tela de entrada não mostra a barra antiga embaixo',async()=>{
 const c=await computador({mobile:true,real:true}),p=await abrir(c);await p.waitForFunction(()=>!document.documentElement.classList.contains('nx-boot')&&window.nexaModulesReady);await sleep(1500);assert.ok(await p.locator('#loginGate').isVisible());assert.equal(await p.locator('#nexaMobileBottomNav').isVisible(),false);await foto(p,'celular-entrada');await c.close()})
await t('se algo falhar, a cobertura sai sozinha em 15 s',async()=>{
 const c=await computador();await c.route('**/nexa-commercial-41.js*',r=>r.abort());const p=await abrir(c),i=Date.now();await p.waitForFunction(()=>!document.documentElement.classList.contains('nx-boot'),null,{timeout:20000});assert.ok(Date.now()-i>12000)})
await t('Início centralizado na área ao lado do menu, em vários tamanhos',async()=>{await ir(p1,'home');for(const w of [1024,1280,1440,1920]){await p1.setViewportSize({width:w,height:950});await sleep(250)
 const r=await p1.evaluate(()=>{const q=document.querySelector('#nexaDoctorHome .nexa-home-hero').getBoundingClientRect();return{esq:q.left-226/* largura do menu */,dir:document.documentElement.clientWidth-q.right,larg:q.width}});assert.ok(Math.abs(r.esq-r.dir)<=2&&r.esq>=20&&r.larg>500,w+' '+JSON.stringify(r));await foto(p1,'inicio-'+w)}await p1.setViewportSize({width:1440,height:950})})
await t('depois da abertura, o atendimento inicia normalmente',async()=>{await ir(p1,'mic');await p1.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');assert.ok(await p1.locator('#recBtn').isVisible())})
await t('toda chamada diz de quem são as preferências',async()=>assert.deepEqual([...donos],['aaaaaaaa-0000-4000-8000-0000000000a1']))
await t('sem erro de página',async()=>assert.deepEqual([...p1.erros,...p2.erros],[]))
await b.close();server.close();process.exit(ok?0:1)})()
