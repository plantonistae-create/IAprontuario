/* Radar 3.0 preview states (browser side). Drives the REAL page with synthetic data only. window.__r3states.run(id) */
(function(){
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const $=s=>document.querySelector(s);
 const field=(k,v)=>{const el=$(`.field[data-key="${k}"] textarea`);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};
 let seq=0;const feed=async t=>{const ch=window.__qa&&window.__qa.channels&&window.__qa.channels.at(-1);if(!ch)throw new Error('no realtime channel (start the consultation first)');for(const line of String(t).split('\n')){ch.receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'r3-'+(++seq),transcript:line})});await wait(150)}await wait(1800)};
 const click=async s=>{const e=typeof s==='string'?$(s):s;if(!e)throw new Error('controle ausente: '+s);e.click();await wait(270)};
 const resp=async s=>{await window.nexaRadar.recalculate({remote:false});await wait(300)};
 const consent=async()=>{const c=$('#consent');if(c&&!c.checked)c.click();await wait(200)};
 const until=async(fn,label)=>{for(let i=0;i<60;i++){if(fn())return;await wait(100)}throw Error(label)};
 const start=async()=>{await consent();await click('#nfStart');await until(()=>$('#recBtn')?.classList.contains('recording')&&window.__qa.channels.length,'gravação sintética não iniciou')};
 const ctx=async()=>{field('queixa_principal','Tosse e falta de ar há 3 dias.');field('hda','Paciente refere tosse produtiva e falta de ar aos esforços. Sem febre medida.');await wait(1400)};
 const toTemp=async()=>{
  field('hda','Paciente com febre há 2 dias e tosse. Temperatura aferida ainda não registrada.');
  await resp();
  await until(()=>window.nexaRadar.state.items.some(i=>i.concept==='temperature'),'pergunta de temperatura ausente');
  const id=window.nexaRadar.state.items.find(i=>i.concept==='temperature').id;
  const target=[...document.querySelectorAll('[data-r3="pick"]')].find(e=>e.dataset.q===id);
  if(target)await click(target);
  for(let i=0;i<16&&!$('#r3Temp');i++)await click('[data-r3="skip"]');
  await until(()=>$('#r3Temp'),'campo de temperatura ausente');
 };
 const quick=async(v)=>{const b=[...document.querySelectorAll('#r3Focus [data-r3="v"]')].find(x=>x.dataset.v===v);if(b)await click(b)};
 const answerSome=async n=>{for(let i=0;i<n;i++){const b=$('#r3Focus [data-r3="v"][data-v="Não"]')||$('#r3Focus [data-r3="s"][data-a="does_not_know"]');if(!b)break;await click(b);await wait(300)}};
 const S={
  new_on:{title:'1 · Nova consulta — Radar ligado',run:async()=>{window.nexaRadarGate.set(true,{persist:true});await wait(400)}},
  new_off:{title:'2 · Nova consulta — Radar desligado',run:async()=>{window.nexaRadarGate.set(false,{persist:false});await wait(400)}},
  started:{title:'3 · Consulta iniciada',run:async()=>{await start()}},
  questions:{title:'4 · Perguntas contextuais',run:async()=>{await start();await ctx()}},
  essentials:{title:'5 · Essenciais (alergias em foco)',run:async()=>{await start();await ctx();await click('[data-r3="ess"][data-c="allergies"]')}},
  fever_measured:{title:'6 · Febre — temperatura aferida',run:async()=>{await start();await ctx();await toTemp();const t=$('#r3Temp');t.value='38,5';t.dispatchEvent(new Event('input',{bubbles:true}));await wait(200)}},
  fever_referred:{title:'7 · Febre referida, não aferida',run:async()=>{await start();await ctx();await toTemp();await click('[data-r3="v"][data-v="Febre referida, temperatura não aferida"]');await wait(500)}},
  alert:{title:'8 · Alerta clínico',run:async()=>{await start();field('hda','Dor forte no peito com dispneia súbita.');await feed('Paciente: Começou de repente uma dor forte no peito e fiquei sem ar.');await until(()=>$('.r3-alert'),'alerta ausente')}},
  ambiguous:{title:'9 · Informação ambígua (acompanhante)',run:async()=>{await start();await ctx();await feed('Médico: Tem alguma alergia?\nAcompanhante: Acho que ele não tem alergia.\nMédico: Certo.')}},
  contradiction:{title:'10 · Contradição',run:async()=>{await start();await ctx();await feed('Paciente: Nego febre.\nPaciente: Tenho febre desde ontem.');await until(()=>window.nexaRadar.state.items.some(i=>i.category==='contradiction'),'contradição ausente')}},
  coverage:{title:'11 · Cobertura avançada',run:async()=>{await start();await ctx();await answerSome(7)}},
  off_mid:{title:'12 · Radar desligado durante a consulta',run:async()=>{await start();await ctx();await answerSome(2);window.nexaRadarGate.set(false,{mid:true});await wait(500)}},
  exam:{title:'14 · Exame físico — respostas rápidas (3.2)',run:async()=>{await start();await ctx();await feed('Paciente: Estou com tosse e falta de ar.');await until(()=>$('.r3-exam'),'lembrete de exame ausente');const alt=$('.r3-exam [data-r3="ex-alt"]');if(alt)await click(alt);const inp=$('.r3-exam input');if(inp){inp.value='Crepitações em base direita';inp.dispatchEvent(new Event('input',{bubbles:true}))}}},
  progressive:{title:'15 · Falas progressivas (3.2)',run:async()=>{await start();await feed('Paciente: Estou com tosse há três dias.');await wait(600);await feed('Médico: Teve febre?\nPaciente: Não, não tive febre.');await wait(600);await feed('Paciente: Estou com falta de ar aos esforços.');await wait(600);await feed('Médico: Tem alguma alergia?\nPaciente: Não.')}},
  finished:{title:'13 · Consulta finalizada',run:async()=>{await start();await ctx();await answerSome(4);await click('#nfFinish');await until(()=>!$('#recBtn')?.classList.contains('recording'),'gravação não finalizada');await until(()=>$('#r3Close')?.textContent.trim(),'resumo final ausente')}}
 };
 window.__r3states={say:async t=>{await feed(t)},list:Object.entries(S).map(([id,s])=>({id,title:s.title})),run:async id=>{if(!S[id])throw new Error('unknown state '+id);await S[id].run();return id}};
})();
