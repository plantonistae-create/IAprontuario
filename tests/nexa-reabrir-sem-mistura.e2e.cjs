/* Reabrir uma consulta com outra aberta não pode misturar o plano dos dois pacientes. Dados inventados.
 * Uso: node tests/nexa-reabrir-sem-mistura.e2e.cjs [chromium|webkit] [1440|390] */
const assert=require('node:assert/strict'),path=require('path'),h=require('./helpers/radar3-harness.cjs')
const kind=process.argv[2]||'chromium',largura=Number(process.argv[3])||1440,fotos=process.env.FOTOS,sleep=ms=>new Promise(r=>setTimeout(r,ms));let uid=0
;(async()=>{const {server,port}=await h.serve(),b=await h[kind].launch(kind==='webkit'?{}:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});let ok=true
 const novo=b.newContext.bind(b);b.newContext=async o=>{const c=await novo(o);await c.addInitScript(()=>{window.NEXA_MODO_CONSULTA=true;window.NEXA_RADAR_GUIADO_PADRAO=true});return c}
 const m=largura<800,tag=kind+'/'+largura,t=async(n,f)=>{try{await f();console.log('PASS',tag,n)}catch(e){ok=false;console.log('FAIL',tag,n,String(e.stack).split('\n').slice(0,8).join(' | '))}}
 const p=await h.open(b,port,{width:largura,height:m?844:1000},m?{hasTouch:true,isMobile:true}:{});p.setDefaultTimeout(8000)
 await p.waitForFunction(()=>document.body.classList.contains('commercial41'));await sleep(800)
 const foto=(n,s)=>fotos?(s?p.locator(s).first().screenshot({path:path.join(fotos,`${kind}-${largura}-${n}.png`)}):p.screenshot({path:path.join(fotos,`${kind}-${largura}-${n}.png`),fullPage:true})):null
 const a=(s,k)=>p.locator(`#ce41${s} [data-a="${k}"]`).first(),campo=k=>p.locator(`[data-key=${k}] textarea`).first().inputValue()
 const nav=async k=>{if(m)await p.locator('#nmMenu').click();await p.locator('#ce41Side [data-a="nav:'+k+'"]').click()}
 const say=async x=>{for(const l of x.split('\n'))await p.evaluate(([l,i])=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'mc'+i,transcript:l})}),[l,++uid]);await sleep(1100)}
 // tudo o que o médico enxerga, inclusive dentro dos painéis isolados
 const visivel=()=>p.evaluate(()=>{const v=[];const anda=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)anda(e.shadowRoot);if(!e.children.length||[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())){if(e.checkVisibility?.({checkVisibilityCSS:true})&&!['SCRIPT','STYLE'].includes(e.tagName))v.push([...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join(' '))}}};anda(document.body);return v.join('\n')})
 const consulta=async()=>{await nav('mic');await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.locator('#recBtn').click();await p.waitForFunction(()=>window.nexaRadarTransport.recording());await p.locator('#nexaRG').waitFor();await sleep(400)}
 const encerra=async()=>{await p.locator('#ce41EndProcess').click();await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review',null,{timeout:30000});await a('Exam','normal:0').waitFor();await sleep(800)}
 p.on('dialog',d=>d.accept().catch(()=>{}))
 const EX=()=>p.evaluate(()=>['suggestedExams','suggestedPrescription','conductRecordText'].map(i=>document.getElementById(i)?.value??null)),poe=v=>p.evaluate(v=>v.forEach((x,i)=>{const e=document.getElementById(['suggestedExams','suggestedPrescription','conductRecordText'][i]);if(e){e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}))}}),v)
 const linha=(id,f)=>p.evaluate(([id,f])=>window.nexaRecoverSavedEncounter({id,encounter_id:id,owner_user_id:currentProfId(),user_id:currentProfId(),fields:f,processing_meta:{}}),[id,f])
 await p.evaluate(()=>{window.currentProfId=()=>'aaaaaaaa-0000-4000-8000-0000000000a1'})
 await consulta();await say('Paciente: Estou com dor de garganta.');await encerra()
 await t('reabrir outra consulta não traz exame, prescrição nem conduta da que estava aberta',async()=>{
  await poe(['EXAME DO PACIENTE A','RECEITA DO PACIENTE A','CONDUTA DO PACIENTE A'])
  await p.evaluate(()=>{for(const k of ['antecedentes','comorbidades','alergias']){const e=document.querySelector(`.field[data-key="${k}"] textarea`);if(e)e.value='DADO DO PACIENTE A'}})
  await p.evaluate(()=>{document.getElementById('planGlobalAlerts').textContent='ALERTA DO PACIENTE A';window.__NEXA_PROTOCOL_USAGE__=[{protocol_version_id:'A'}]})
  const id='11111111-1111-4111-8111-111111111111';assert.equal(await linha(id,{queixa_principal:'Tosse',hda:'CONSULTA FICTÍCIA B, TOSSE HÁ DOIS DIAS.',exames_sugeridos:'EXAME DO PACIENTE B'}),true)
  const v=await EX();assert.equal(v[0],'EXAME DO PACIENTE B');assert.ok(!v.slice(1).some(x=>/PACIENTE A/.test(x||'')),JSON.stringify(v))
  const r=await p.evaluate(()=>({c:document.getElementById('consent').checked,al:document.getElementById('planGlobalAlerts').textContent,pr:window.__NEXA_PROTOCOL_USAGE__,rad:JSON.stringify(window.nexaRadar?.snapshot?.()||{}),id:window.nexaEncounterAutosave18101.currentEncounterId()}));assert.equal(r.c,false,'consentimento de novo');assert.equal(r.al,'');assert.deepEqual(r.pr,[]);assert.ok(!/garganta/i.test(r.rad),'Radar do A no B');assert.equal(r.id,id)
  const campos=await p.evaluate(()=>[...document.querySelectorAll('.field[data-key] textarea')].map(e=>e.closest('.field').dataset.key+'='+e.value));assert.ok(!campos.some(x=>/PACIENTE A/.test(x)),campos.filter(x=>/PACIENTE A/.test(x)).join(' ; '))
  await p.waitForTimeout(1200);const g=await p.evaluate(async id=>JSON.stringify(await window.nexaEncounterAutosave18101.get(id)),id);assert.match(g,/EXAME DO PACIENTE B/);assert.ok(!/PACIENTE A/.test(g),'nada do paciente A gravado no B')})
 await t('consulta sem exames abre com exames e prescrição vazios',async()=>{
  const id='22222222-2222-4222-8222-222222222222';await linha(id,{queixa_principal:'Febre',hda:'CONSULTA FICTÍCIA C, FEBRE HÁ UM DIA.'});assert.deepEqual((await EX()).slice(0,2),['',''])})
 await t('consulta já guardada neste aparelho reabre com os protocolos dela',async()=>{
  const id='33333333-3333-4333-8333-333333333333';await p.evaluate(async id=>{await window.nexaEncounterAutosave18101.put({encounter_id:id,owner_user_id:currentProfId(),fields:{queixa_principal:'Dor',hda:'CONSULTA FICTÍCIA D, DOR HÁ UM DIA.'},protocol_usage:[{protocol_version_id:'D'}],processing_meta:{},encounter_state:'draft',sync_state:'pending',local_revision:1,sync_version:0,last_client_saved_at:new Date().toISOString()});window.__NEXA_PROTOCOL_USAGE__=[{protocol_version_id:'A'}]},id)
  await linha(id,{queixa_principal:'Dor'});assert.deepEqual(await p.evaluate(()=>window.__NEXA_PROTOCOL_USAGE__.map(x=>x.protocol_version_id)),['D'])
  const g=await p.evaluate(async id=>(await window.nexaEncounterAutosave18101.get(id)).protocol_usage.map(x=>x.protocol_version_id),id);assert.deepEqual(g,['D'])})
 await t('sem rolagem lateral e sem erro de JavaScript',async()=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);assert.deepEqual(p.__errs,[])})
 await b.close();server.close();process.exit(ok?0:1)})().catch(e=>{console.error(e);process.exit(1)})
