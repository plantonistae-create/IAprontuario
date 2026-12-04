/* Focused Radar 3.2.2 checks and three optional synthetic captures. */
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir}=require('node:fs/promises');
const h=require('./helpers/radar3-harness.cjs');
const media=path.join(__dirname,'../tools/radar3-preview/media.browser.js');
const output=process.argv[2];
const field=(p,key)=>p.locator('.field[data-key="'+key+'"] textarea').first();
const card=(p,id)=>p.locator('#r3Focus [data-r3item="'+id+'"]');
const ledger=(p,id)=>p.evaluate(key=>window.nexaRadar.snapshot().ledger[key],id);
async function setField(p,key,value){
 await field(p,key).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
 await p.evaluate(()=>window.nexaRadar.recalculate());
}
async function localCase(browser,port,mobile,fn){
 const p=await h.open(browser,port,mobile?{width:390,height:844}:{width:1440,height:1050},{permissions:[],...(mobile?{isMobile:true,hasTouch:true}:{})});
 p.setDefaultTimeout(9000);
 try{
  await p.addScriptTag({path:media});

  await p.waitForFunction(id=>document.getElementById(id)&&document.body.dataset.r3Phase==='pre',mobile?'nmPendingValue':'nfPending');
  assert.ok(await p.locator('#nfStart').isVisible());
  await p.locator('#consent').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});
  await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);
  await p.locator('#nfStart').click();
  try{await p.waitForFunction(()=>window.nexaRadarTransport.recording());}
  catch(error){
   const state=await p.evaluate(()=>({status:document.getElementById('status')?.textContent,
    consent:document.getElementById('consent')?.checked,recDisabled:document.getElementById('recBtn')?.disabled,
    banner:document.getElementById('bannerArea')?.textContent,phase:document.body.dataset.r3Phase}));
   throw new Error(JSON.stringify({state,errors:p.__errs}),{cause:error});
  }
  await fn(p);
  assert.deepEqual(p.__errs,[]);
 }finally{await p.context().close()}
}
async function capture(p,target,name,mobile){
 if(!output||mobile)return;
 await target.scrollIntoViewIfNeeded();
 await target.screenshot({path:path.join(output,name+'.png')});
}
async function gastrointestinal(p,mobile){
 await setField(p,'hda','Paciente refere diarreia.');
 const queue=['stoolBlood','oralTolerance','urineOutput'];
 for(const id of queue){
  await card(p,id).getByRole('button',{name:'SIM',exact:true}).waitFor();
  await card(p,id).getByRole('button',{name:'NÃO',exact:true}).waitFor();
 }
 await capture(p,p.locator('#r3Focus'),'01-binarias-gastro',mobile);
 await card(p,'oralTolerance').getByRole('button',{name:'Adicionar complemento'}).click();
 await card(p,'oralTolerance').getByRole('textbox',{name:'Complemento opcional'}).fill('em pequenos goles');
 await card(p,'oralTolerance').getByRole('button',{name:'SIM',exact:true}).click();
 assert.equal((await ledger(p,'oralTolerance')).value,'Sim, em pequenos goles');
 assert.match((await ledger(p,'oralTolerance')).question,/Consegue ingerir/);
 await card(p,'urineOutput').getByRole('button',{name:'NÃO',exact:true}).click();
 assert.equal((await ledger(p,'urineOutput')).value,'Não');
 await card(p,'stoolBlood').getByRole('button',{name:'NSA',exact:true}).click();
 assert.equal((await ledger(p,'stoolBlood')).action,'not_applicable');
 const pickVomiting=p.locator('#r3Next [data-q="giVomiting"]');
 if(!await card(p,'giVomiting').isVisible())await pickVomiting.click();
 await card(p,'giVomiting').getByRole('button',{name:'Não sabe',exact:true}).click();
 assert.equal((await ledger(p,'giVomiting')).action,'does_not_know');
 assert.equal(await p.evaluate(()=>window.nexaRadar.state.facts.stoolBlood.state),'not_asked');
 assert.equal(await p.evaluate(()=>window.nexaRadar.state.facts.giVomiting.state),'not_asked');
 assert.equal(await field(p,'hda').inputValue(),'Paciente refere diarreia.');
}
async function alerts(p,mobile){
 await p.evaluate(()=>{
  const values={hda:'Paciente com tosse e falta de ar.',sinais_vitais:'SpO2 97%. FR 18.',exame_fisico:'Ausculta normal.'};
  for(const [key,value] of Object.entries(values)){
   const el=document.querySelector('.field[data-key="'+key+'"] textarea');
   el.value=value;
   el.dispatchEvent(new Event('input',{bubbles:true}));
  }
  window.nexaRadar.recalculate();
 });
 const alert=p.locator('[data-alert="finding:dyspnea"]');
 assert.equal(await alert.getAttribute('data-priority'),'critical');
 const related=await alert.locator('.r3-related').innerText();
 for(const detail of [/97%/,/FR 18/,/Ausculta normal/i])assert.match(related,detail);
 assert.match(await alert.innerText(),/Aguardando revisão médica/);
 await alert.getByRole('button',{name:'Marcar como revisado'}).click();
 await capture(p,alert,'02-alerta-revisao',mobile);
 await alert.getByRole('button',{name:'Registrar revisão'}).click();
 assert.match(await alert.locator('.r3-review-msg').innerText(),/12 caracteres/);
 await alert.getByRole('textbox',{name:/Justificativa/}).fill('Achado sintético reavaliado pelo médico.');
 await alert.getByRole('button',{name:'Registrar revisão'}).click();
 assert.match(await alert.innerText(),/achado ainda ativo/);
 assert.equal(await p.evaluate(()=>window.nexaRadar3.coverage().alerts),0);
 await alert.getByRole('button',{name:'Reabrir revisão'}).click();
 assert.equal(await p.evaluate(()=>window.nexaRadar3.coverage().alerts),1);
 const audit=await p.evaluate(()=>window.nexaRadar.snapshot().clinicalAudit);
 assert.deepEqual(audit.slice(-2).map(x=>[x.action,x.source]),[['alert_reviewed','physician'],['alert_reopened','physician']]);
 const count=await p.evaluate(()=>window.nexaRadar3.coverage().open);
 await p.waitForFunction(([id,n])=>document.getElementById(id)?.textContent?.match(/^[0-9]+/)?.[0]===String(n),[mobile?'nmPendingValue':'nfPending',count]);
 assert.match(await p.locator('#r3Pend').innerText(),new RegExp(count+' pendente'));
 assert.match(await p.locator('#r3Head').innerText(),new RegExp('Pendências '+count));
}
async function measurement(p){
 await setField(p,'hda','Paciente refere diarreia com sangue nas fezes.');
 assert.equal(await p.locator('[data-alert="finding:stoolBlood"]').getAttribute('data-priority'),'attention');
 const bp=card(p,'bp');
 await bp.getByRole('textbox',{name:/mmHg/}).fill('abc');
 await bp.getByRole('button',{name:'Registrar',exact:true}).click();
 assert.equal(await ledger(p,'bp'),undefined);
 await bp.getByRole('textbox',{name:/mmHg/}).fill('120/80');
 await bp.getByRole('button',{name:'Registrar',exact:true}).click();
 assert.equal((await ledger(p,'bp')).value,'120/80 mmHg');
}
async function exam(p,mobile){
 await setField(p,'hda','Paciente com tosse e falta de ar.');
 const reminder=p.locator('#r3Exam .r3-exam').first(),examField=field(p,'exame_fisico');
 if(mobile)await setField(p,'exame_fisico','Achado sintético registrado pelo médico.');
 const expected=mobile?'Achado sintético registrado pelo médico.':'';
 await reminder.getByRole('button',{name:'Sem alterações'}).click();
 assert.equal(await examField.inputValue(),expected);
 await p.evaluate(()=>{window.__qa.syntheticExamOutput='Exame em avaliação.'});
 await p.locator('#nfFinish').evaluate(el=>el.click());
 await p.waitForFunction(()=>!document.getElementById('processBtn').disabled&&/pront[oa] para transcrever/i.test(document.getElementById('status').textContent));
 await p.locator('#processBtn').evaluate(el=>el.click());
 await p.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review'&&window.__qa.processCalls?.length);
 assert.equal(await examField.inputValue(),expected);
 assert.match(await examField.getAttribute('placeholder'),/Registre os achados/);
 await capture(p,p.locator('#examPhysicalBlock'),'03-exame-sem-preenchimento',mobile);
}
(async()=>{
 if(output)await mkdir(output,{recursive:true});
 const {server,port}=await h.serve();
 try{
  for(const [name,engine,mobile] of [['Chromium desktop',h.chromium,false],['WebKit mobile',h.webkit,true]]){
   if(process.env.R322_PROFILE&&!name.toLowerCase().includes(process.env.R322_PROFILE))continue;
   const browser=await engine.launch({headless:true});
   try{
    for(const fn of [gastrointestinal,alerts,measurement,exam]){
     await localCase(browser,port,mobile,fn);
     console.log('PASS',name,fn.name);
    }
   }finally{await browser.close()}
  }
 }finally{server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;});
