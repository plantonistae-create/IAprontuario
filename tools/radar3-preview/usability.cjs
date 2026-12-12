/* Radar 3.0 scripted usability simulation (fictitious consultations, real page, no real clinical data).
 * Usage: R3_ROOT=<checkout> node usability.cjs <out.json> [r3|r2]
 * Time budget is represented by the number of answers a physician would give (3 min≈8, 4 min≈11, 5 min≈14); speech is fed in 3 steps.
 * Metrics: clicks, scroll (px), clicks outside the Radar surface (area switches), repeated questions, register latency, update-after-speech latency,
 *          focus stability while typing, alert in viewport without scrolling, snapshot/restore persistence. Not a clinical evaluation. */
const path=require('path'),fs=require('fs');const {execFileSync}=require('child_process');const root=process.env.R3_ROOT||path.resolve(__dirname,'..','..');process.env.R3_ROOT=root;
const h=require(path.resolve(__dirname,'..','..','tests/helpers/radar3-harness.cjs'));
const flavor=process.argv[3]||'r3',out=process.argv[2]||'/tmp/r3/usab.json';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SC=[
 {id:'respiratorio-3min',min:3,answers:8,hda:'Paciente com tosse produtiva e falta de ar aos esforços há 3 dias.',speech:['Paciente: Estou com tosse e falta de ar há três dias.','Médico: Teve febre?\nPaciente: Tive febre ontem, mas não medi.','Médico: Alguma alergia?\nPaciente: Não.']},
 {id:'gastro-4min',min:4,answers:11,hda:'Paciente com diarreia e vômitos desde ontem.',speech:['Paciente: Estou com diarreia desde ontem e vomitei duas vezes.','Médico: Tem sangue nas fezes?\nPaciente: Não.','Médico: Toma algum remédio?\nPaciente: Losartana todo dia.']},
 {id:'musculo-5min',min:5,answers:14,hda:'Paciente torceu o joelho jogando futebol, com dor e inchaço.',speech:['Paciente: Torci o joelho jogando futebol ontem.','Médico: Consegue apoiar o peso?\nPaciente: Consigo, mas dói.','Acompanhante: Acho que ele não tem alergia.']}
];
async function once(b,port,vp,mobile,sc){
 const begun=Date.now();
 const p=await h.open(b,port,vp,mobile?{hasTouch:true,isMobile:true}:{});
 p.setDefaultTimeout(6500);
 const m={clicks:0,outside:0,scrollPx:0,registerMs:[],repeats:0,answers:0,alertInViewport:null,typingStable:null,speechUpdateMs:[],persistence:null,errors:0};
 await p.evaluate(()=>{window.__sc=0;const positions=new WeakMap();window.addEventListener('scroll',e=>{const node=e.target,y=node===document?window.scrollY:node.scrollTop;if(!Number.isFinite(y))return;window.__sc+=Math.abs(y-(positions.get(node)??0));positions.set(node,y)},true);window.__clicks=0;window.__out=0;document.addEventListener('click',e=>{const t=e.target;if(t.closest('#nexaR3,.nexa-quick18160,#realtimeRadarCard'))window.__clicks++;else window.__out++},true)});
 const field=(k,v)=>p.evaluate(([k,v])=>{const el=document.querySelector(`.field[data-key="${k}"] textarea`);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},[k,v]);
 await p.locator('#consent').check();await p.locator('#nfStart').click();await sleep(1200);
 await field('hda',sc.hda);await sleep(1300);
 const asked=new Map();
 const ledger=()=>p.evaluate(()=>JSON.stringify(window.nexaRadar.snapshot().ledger));
 const record=async(before,begun)=>{
  for(let k=0;k<30;k++){if(await ledger()!==before){m.registerMs.push(Date.now()-begun);m.answers++;return true}await sleep(100)}
  m.unconfirmed=(m.unconfirmed??0)+1;return false;
 };
 for(let i=0;i<sc.speech.length;i++){
  const t0=Date.now();const before=await p.evaluate(()=>document.getElementById('nexaR3')?.innerText||document.getElementById('realtimeRadarCard')?.innerText||'');
  for(const line of sc.speech[i].split('\n')){await p.evaluate(l=>window.__qa.channels.at(-1).receive({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'u'+Math.random(),transcript:l})}),line)}
  for(let k=0;k<40;k++){await sleep(100);const now=await p.evaluate(()=>document.getElementById('nexaR3')?.innerText||document.getElementById('realtimeRadarCard')?.innerText||'');if(now!==before){m.speechUpdateMs.push(Date.now()-t0);break}}
  if(i===0){m.alertInViewport=await p.evaluate(()=>{const a=document.querySelector('.r3-alert,.ng-alert-banner');if(!a)return null;const r=a.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})}
 }
 if(flavor==='r3'){
  const q=()=>p.evaluate(()=>document.getElementById('r3Q')?.textContent||'');
  const before=await q();const inp=p.locator('#r3Focus input[data-r3="comp"]:visible').first();
  if(await inp.count()){await inp.fill('xx');await field('hda',sc.hda+' Sem outras queixas.');await sleep(1700);m.typingStable=(await q())===before&&await p.evaluate(()=>{const a=document.activeElement;return a?.matches('#r3Focus [data-r3=comp]')&&a.value==='xx'});if(await inp.count())await inp.fill('')}
  for(let n=0;n<sc.answers;n++){
   const qt=await q();if(!qt)break;asked.set(qt,(asked.get(qt)||0)+1);
   const t0=Date.now(), prior=await ledger();
   const temp=await p.locator('#r3Temp').count();
   const btn=temp?p.locator('[data-r3="v"][data-v="Febre referida, temperatura não aferida"]'):((await p.locator('#r3Focus [data-r3="v"][data-v="Não"]').count())?p.locator('#r3Focus [data-r3="v"][data-v="Não"]').first():p.locator('#r3Focus [data-r3="s"][data-a="does_not_know"]').first());
   if(!(await btn.count())){const c=p.locator('#r3Focus [data-r3="comp"]:visible').first(),save=p.locator('#r3Focus [data-r3="save"]:visible').first();if(await c.count()&&await save.count()){await c.fill('Não informado');await save.click()}else break}else await btn.click();
   if(!await record(prior,t0))break}

 }else{
  const inp=p.locator('.nexa-quick-input18160:visible').first();
  if(await inp.count()){const before=await p.evaluate(()=>document.querySelector('.nexa-quick18160')?.dataset.quickFor);await inp.fill('xx');
   await field('hda',sc.hda+' Sem outras queixas.');await sleep(1700);
   m.typingStable=await p.evaluate(key=>document.activeElement?.value==='xx'&&document.activeElement.closest('.nexa-quick18160')?.dataset.quickFor===key,before);
   if(await inp.count())await inp.fill('');}
  // Radar 2.0: quick strip on the focused question (same one-tap answers); count control surface
  for(let n=0;n<sc.answers;n++){const t0=Date.now();const btn=p.locator('.nexa-quick18160 [data-quick][data-value="Não"], .nexa-quick18160 button[data-action="does_not_know"]').first();
   if(!(await btn.count()))break;const k0=await p.evaluate(()=>document.querySelector('.nexa-quick18160')?.dataset.quickFor);asked.set(k0,(asked.get(k0)||0)+1);const prior=await ledger();await btn.click({timeout:5000});
   if(!await record(prior,t0))break}
 }
 m.repeats=[...asked.values()].reduce((sum,n)=>sum+Math.max(0,n-1),0);
 m.operationalMs=Date.now()-begun;
 m.essentials=await p.evaluate(()=>document.querySelectorAll('#r3Ess button:not([hidden])').length);
 const snap=await p.evaluate(()=>{const r=window.nexaRadar,s=r.snapshot();const l=JSON.stringify(s.ledger);r.restore&&r.restore(JSON.parse(JSON.stringify(s)),s.owner);return{ownerPresent:Boolean(s.owner),same:JSON.stringify(window.nexaRadar.snapshot().ledger)===l,n:Object.keys(s.ledger||{}).length}});m.persistence=snap;
 const ui=await p.evaluate(()=>{const vis=e=>e.offsetParent!==null&&e.getBoundingClientRect().height>0;const card=document.getElementById('realtimeRadarCard');return{visibleButtons:[...card.querySelectorAll('button,[role="tab"],input,select')].filter(vis).length,tabs:[...card.querySelectorAll('[role="tab"],[data-mode],[data-view]')].filter(vis).length,cardHeight:Math.round(card.getBoundingClientRect().height),vh:innerHeight}});
 Object.assign(m,ui);m.clicks=await p.evaluate(()=>window.__clicks);m.outside=await p.evaluate(()=>window.__out);m.scrollPx=Math.round(await p.evaluate(()=>window.__sc));m.errors=p.__errs.length;
 m.avgRegisterMs=m.registerMs.length?Math.round(m.registerMs.reduce((a,c)=>a+c,0)/m.registerMs.length):null;m.avgSpeechUpdateMs=m.speechUpdateMs.length?Math.round(m.speechUpdateMs.reduce((a,c)=>a+c,0)/m.speechUpdateMs.length):null;
 await p.context().close();return m}
(async()=>{const {server,port}=await h.serve();const b=await h.chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});const res={flavor,root,head:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),runs:[]};
 for(const [vn,vp,mob] of [['desktop',{width:1440,height:1000},false],['mobile',{width:390,height:844},true]])for(const sc of SC){try{res.runs.push({viewport:vn,scenario:sc.id,...await once(b,port,vp,mob,sc)})}catch(e){res.runs.push({viewport:vn,scenario:sc.id,error:String(e.stack??e).slice(0,900)})}console.log(vn,sc.id,JSON.stringify(res.runs.at(-1)).slice(0,200))}
 fs.writeFileSync(out,JSON.stringify(res,null,1));await b.close();server.close()})();
