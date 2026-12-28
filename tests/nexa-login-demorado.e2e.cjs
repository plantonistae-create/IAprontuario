/* Quem demora no login (ou deixa a tela de entrada aberta) tem de cair no visual atual, com tudo montado. Uso: node tests/nexa-login-demorado.e2e.cjs [chromium|webkit] [largura] */
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const kind=process.argv[2]||'chromium',largura=Number(process.argv[3]||1440)
;(async()=>{
const {server,port}=await h.serve(),b=await h[kind].launch({headless:true}),o='http://127.0.0.1:'+port;let ok=true
const caso=async(nome,espera)=>{const c=await b.newContext({viewport:{width:largura,height:900},serviceWorkers:'block'});try{
 await c.route('**/*',r=>new URL(r.request().url()).origin===o?r.continue():r.abort());await c.addInitScript(()=>{window.NEXA_ABERTURA=true;localStorage.setItem('sb-synthetic-auth-mode','real')})
 const p=await c.newPage(),erros=[];p.on('pageerror',e=>erros.push(e.message));await p.goto(o,{waitUntil:'load'})
 await p.waitForFunction(()=>window.nexaModulesReady&&!document.documentElement.classList.contains('nx-boot'));assert.ok(await p.locator('#loginGate').isVisible());await sleep(espera)
 await p.fill('#authEmail','a@example.invalid');await p.fill('#authPassword','teste-sintetico');await p.locator('#authPassword').press('Enter')
 await p.waitForFunction(()=>getComputedStyle(document.getElementById('loginGate')).display==='none',null,{timeout:8000})
 await p.waitForFunction(()=>!document.documentElement.classList.contains('nx-boot'),null,{timeout:25000});await sleep(700)
 if(process.argv[4])await p.screenshot({path:process.argv[4]+'-'+espera+'.png'})
 const r=await p.evaluate(()=>({novo:document.body.classList.contains('commercial41'),fluxo:!!document.getElementById('nexaUnifiedFlow'),pendencias:!!document.getElementById('nexaFinalPending')}));assert.deepEqual(r,{novo:true,fluxo:true,pendencias:true});assert.deepEqual(erros,[])
 console.log('PASS',kind,largura,nome)}catch(e){ok=false;console.log('FAIL',kind,largura,nome,String(e.stack).split('\n').slice(0,14).join(' | ').slice(0,900))}await c.close()}
await Promise.all([caso('login rápido abre no visual atual',300),caso('login depois de 16 s abre no visual atual',16000)])
await b.close();server.close();process.exit(ok?0:1)})()
