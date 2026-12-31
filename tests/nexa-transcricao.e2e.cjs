// E2E da guarda da transcrição, com banco simulado. Uso: node tests/nexa-transcricao.e2e.cjs [1440|390]
const assert=require('node:assert/strict'),h=require('./helpers/radar3-harness.cjs')
const {novoAtendimento}=require('./helpers/start-visit.cjs')
const width=Number(process.argv[2])||1440,mobile=width<700
;(async()=>{
 const {server,port}=await h.serve(),browser=await h.chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 try{for(const autorizada of [true,false]){
  const p=await h.open(browser,port,{width,height:mobile?844:975},mobile?{isMobile:true,hasTouch:true}:{})
  await p.waitForFunction(()=>document.body.classList.contains('commercial41')&&window.nexaTranscricao)
  // Como no site: a auditoria troca window.sb por uma conexão sem login, que o banco recusa.
  await p.evaluate(ok=>{window.__semLogin=0;window.sb={...window.sb,rpc:async()=>{window.__semLogin++;return{data:null,error:{code:'42501',message:'permission denied'}}}};window.__t=[];window.__transcricao=(n,a)=>{if(n==='nexa_transcricao_ativa')return{data:ok};window.__t.push(a);return{data:{ok:true}}}
   const f=window.fetch;window.fetch=async(u,i)=>{const r=await f(u,i);if(!String(u).includes('process-consultation'))return r;window.__pediu=new Headers(i.headers).get('x-nexa-capture-transcript');const d=await r.json();if(window.__pediu==='1'){d.transcript='MÉDICO: O que houve? PACIENTE: FALA SINTÉTICA.';d.transcript_source='server_transcription'}return new Response(JSON.stringify(d),{status:200,headers:{'content-type':'application/json'}})}
   window.dispatchEvent(new Event('nexa:encounter-started'))},autorizada)
  await novoAtendimento(p)
  if(autorizada)await p.waitForFunction(()=>window.nexaTranscricao.ativa());else assert.equal(await p.evaluate(()=>window.nexaTranscricao.ativa()),false)
  assert.equal(/guarda da transcrição/.test(await p.evaluate(()=>document.getElementById('consent').closest('label').textContent)),autorizada)
  if(process.env.FOTO)await p.screenshot({path:process.env.FOTO+width+autorizada+'.png'});await p.locator('#consent').check();await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.waitForTimeout(1200)
  await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>window.lastProcessedMeta?.originalNexaFields&&document.querySelector('[data-key=medicacoes] textarea').value)
  if(autorizada){await p.waitForFunction(()=>window.__t.length>0);const [a]=await p.evaluate(()=>window.__t);assert.match(a.p_texto,/FALA SINTÉTICA/);assert.match(a.p_consulta,/^[0-9a-f-]{36}$/)}
  else{await p.waitForTimeout(800);assert.equal(await p.evaluate(()=>window.__t.length),0);assert.equal(await p.evaluate(()=>window.__pediu),null)}
  assert.doesNotMatch(await p.evaluate(()=>JSON.stringify([window.collect(),window.lastProcessedMeta,{...localStorage}])),/FALA SINTÉTICA/)
  assert.equal(await p.evaluate(()=>window.__semLogin),0)
  assert.deepEqual(p.__errs,[]);await p.context().close()
 }console.log('PASS transcrição',width)}finally{await browser.close();server.close()}
})().catch(e=>{console.error('FAIL',e);process.exit(1)})
