/* Prazo do login com a página aberta e atualização automática ao voltar. Uso: node tests/nexa-prazo-atualizar.e2e.cjs [chromium|webkit] [largura] */
const h=require('./helpers/radar3-harness.cjs'),assert=require('node:assert/strict'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const kind=process.argv[2]||'chromium',largura=Number(process.argv[3]||390)
;(async()=>{
const {server,port}=await h.serve(),b=await h[kind].launch({headless:true}),o='http://127.0.0.1:'+port;let ok=true
const t=async(n,f)=>{try{await f();console.log('PASS',kind,largura,n)}catch(e){ok=false;console.log('FAIL',kind,largura,n,String(e.stack).split('\n').slice(0,5).join(' | '))}}
const pronto=p=>p.waitForFunction(()=>document.body.classList.contains('commercial41')&&!document.documentElement.classList.contains('nx-boot'),null,{timeout:40000})
const abrir=async(prep)=>{const c=await b.newContext({viewport:{width:largura,height:844},serviceWorkers:'block',permissions:kind==='chromium'?['microphone']:[]}),s={versao:null,semVisual:false}
 await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==o)return r.abort()
  if(u.pathname==='/sw.js'&&s.versao)return r.fulfill({contentType:'application/javascript',body:'const HOTFIX_URL="./nexa-hotfix.js?v='+s.versao+'";'})
  if(s.semVisual&&/nexa-commercial-41\.js/.test(u.pathname))return r.abort()
  return r.continue().catch(()=>{})})
 await c.addInitScript(()=>{window.NEXA_ABERTURA=true});if(prep)await prep(s,c)
 const p=await c.newPage();p.erros=[];p.cargas=0;p.on('load',()=>p.cargas++);p.on('pageerror',e=>p.erros.push(e.message));p.on('dialog',d=>d.accept());await p.goto(o,{waitUntil:'load'});return{c,p,s}}
const prazo=(p,horas,marcado=true)=>p.evaluate(([h,m])=>{const a=window.nexaAuthSession;a.setRemembered(m);a.storage.setItem('sb-fmkrcieubrlltiggyauc-auth-token','x');const s=m?localStorage:sessionStorage,k='nexa.auth.prazo.v1',p=JSON.parse(s.getItem(k));p.uso-=h*3600000;p.login-=h*3600000;s.setItem(k,JSON.stringify(p))},[horas,marcado])
const voltar=p=>p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
/* a conferência de versão tem intervalo de 10 min: adianta o relógio da página */
const maisTarde=p=>p.evaluate(()=>{const n=Date.now;Date.now=()=>n()+11*60000})
const carregou=async(p,n)=>{for(let i=0;i<100&&p.cargas<n;i++)await sleep(100);assert.ok(p.cargas>=n,'recarregou '+p.cargas)}
const escrever=p=>p.evaluate(()=>{const e=document.querySelector('.field[data-key="hda"] textarea');e.value='TEXTO INVENTADO';e.dispatchEvent(new Event('input',{bubbles:true}))})

await t('dentro do prazo, voltar não encerra nem recarrega',async()=>{const {c,p}=await abrir();await pronto(p);await prazo(p,11);await voltar(p);await sleep(1500);assert.equal(p.cargas,1);assert.deepEqual(p.erros,[]);await c.close()})
for(const marcado of [true,false])await t('12 h sem uso com a página aberta ('+(marcado?'manter conectado':'sem marcar')+'): encerra, limpa o acesso e avisa',async()=>{
 const {c,p}=await abrir();await pronto(p);await c.addInitScript(()=>localStorage.setItem('sb-synthetic-auth-mode','real'));await prazo(p,13,marcado);await voltar(p);await carregou(p,2)
 await p.waitForFunction(()=>getComputedStyle(document.getElementById('loginGate')).display!=='none'&&/acesso anterior foi encerrado/.test(document.getElementById('loginBanner').textContent)&&!document.documentElement.classList.contains('nx-boot'))
 const r=await p.evaluate(()=>[localStorage,sessionStorage].map(s=>s.getItem('sb-fmkrcieubrlltiggyauc-auth-token')));assert.deepEqual(r,[null,null]);assert.equal(await p.locator('#authRememberMe').isChecked(),false);assert.deepEqual(p.erros,[]);await c.close()})
await t('primeiro toque depois do prazo encerra em vez de renovar',async()=>{const {c,p}=await abrir();await pronto(p);await prazo(p,13);await p.evaluate(()=>document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));await carregou(p,2);await c.close()})
await t('atendimento aberto é guardado antes de encerrar',async()=>{const {c,p}=await abrir();await pronto(p);await p.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());await sleep(600);await escrever(p);await sleep(300)
 await p.evaluate(()=>{const a=window.nexaEncounterAutosave18101,f=a.preserve;a.preserve=async(m,...x)=>{const r=await f(m,...x);if(m==='logout')sessionStorage.setItem('teste.guardado',JSON.stringify([r?.encounter_id,JSON.stringify(r).includes('TEXTO INVENTADO')]));return r}})
 await prazo(p,13);await voltar(p);await carregou(p,2);const g=JSON.parse(await p.evaluate(()=>sessionStorage.getItem('teste.guardado')));assert.ok(g[0]);assert.equal(g[1],true);await c.close()})
await t('se o atendimento não puder ser guardado, trava a tela; a senha devolve tudo como estava',async()=>{const {c,p}=await abrir();await pronto(p);await p.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());await sleep(600);await escrever(p)
 await p.evaluate(()=>{window.nexaEncounterAutosave18101.preserve=async()=>{throw Error('SEM_ESPACO')}});await prazo(p,13);await voltar(p);await p.locator('#nexaTrava').waitFor();await p.keyboard.press('Escape');await p.keyboard.press('Escape');await sleep(300);assert.ok(await p.locator('#nexaTrava').isVisible());assert.equal(p.cargas,1)
 const coberto=await p.evaluate(()=>[...Array(9)].every((_,i)=>{const e=document.elementFromPoint(innerWidth*(.1+.4*(i%3)),innerHeight*(.05+.45*Math.floor(i/3)));return !e||!!e.closest('#nexaTrava')||e===document.documentElement}));assert.ok(coberto)
 if(process.argv[4])await p.screenshot({path:process.argv[4]})
 await p.evaluate(()=>{const a=window.nexaClinicalSupabase18101.auth,f=a.signInWithPassword;a.signInWithPassword=async x=>x.password==='certa'?{data:{session:(await a.getSession()).data.session},error:null}:{data:{},error:{message:'Invalid login credentials'}}})
 await p.fill('#nexaTravaSenha','errada');await p.click('#nexaTrava button');await p.waitForFunction(()=>/Senha incorreta/.test(document.querySelector('#nexaTrava .erro').textContent))
 await p.fill('#nexaTravaSenha','certa');await p.click('#nexaTrava button');await p.locator('#nexaTrava').waitFor({state:'detached'});assert.equal(await p.evaluate(()=>window.nexaAuthSession.estado()),'');assert.equal(await p.evaluate(()=>document.querySelector('.field[data-key="hda"] textarea').value),'TEXTO INVENTADO');assert.deepEqual(p.erros,[]);await c.close()})
await t('24 h desde a entrada: espera quem está atendendo agora',async()=>{const {c,p}=await abrir();await pronto(p);await p.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());await sleep(600);await escrever(p)
 await prazo(p,25);await p.evaluate(()=>{const k='nexa.auth.prazo.v1',x=JSON.parse(localStorage.getItem(k));x.uso=Date.now();localStorage.setItem(k,JSON.stringify(x))});await voltar(p);await sleep(1500);assert.equal(p.cargas,1);await c.close()})
await t('versão nova: recarrega sozinho ao voltar, uma vez só',async()=>{const {c,p,s}=await abrir();await pronto(p);await sleep(500);s.versao='29990101-nova';await maisTarde(p);await voltar(p);await carregou(p,2);await pronto(p);await sleep(500);await maisTarde(p);await voltar(p);await sleep(2500);assert.equal(p.cargas,2);assert.deepEqual(p.erros,[]);await c.close()})
await t('versão nova com atendimento aberto: não recarrega',async()=>{const {c,p,s}=await abrir();await pronto(p);await p.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());await sleep(600);await escrever(p);s.versao='29990101-nova';await maisTarde(p);await voltar(p);await sleep(2500);assert.equal(p.cargas,1);assert.equal(await p.evaluate(()=>document.querySelector('.field[data-key="hda"] textarea').value),'TEXTO INVENTADO');await c.close()})
await t('mesma versão: não recarrega',async()=>{const {c,p}=await abrir();await pronto(p);await maisTarde(p);await voltar(p);await sleep(2000);assert.equal(p.cargas,1);await c.close()})
await t('visual atual não montou: tenta de novo sozinho e abre no visual novo',async()=>{const {c,p,s}=await abrir(s=>{s.semVisual=true});s.semVisual=false;for(let i=0;i<900&&p.cargas<2;i++)await sleep(100);assert.equal(p.cargas,2);await pronto(p);await c.close()})
await b.close();server.close();process.exit(ok?0:1)})()
