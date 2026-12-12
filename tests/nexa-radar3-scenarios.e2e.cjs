/* Frozen 23 synthetic cases, exercising browser path. No medical verdict is recorded. */
const assert=require('node:assert/strict');
const {writeFileSync}=require('node:fs');
const {CENARIOS}=require('../homologacao/cenarios.cjs');
const {conferir}=require('../homologacao/conferir.js');
const h=require('./helpers/radar3-harness.cjs');

async function run(browser,port,scenario){
 const page=await h.open(browser,port,{width:1440,height:1000});
 try{
  const initial=async fields=>page.evaluate(fields=>{
   for(const [key,value] of Object.entries(fields)){
    const el=document.querySelector('.field[data-key="'+key+'"] textarea');
    el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
   }
  },fields);
  const start=async()=>{
   await page.locator('#consent').check();
   await page.locator('#nfStart').click();
   await page.waitForFunction(()=>document.querySelector('#recBtn').classList.contains('recording')&&window.__qa.channels.length);
  };
  await initial(scenario.campos);
  await start();
  let seq=0;
  for(const step of scenario.passos){
   if(step.tipo==='fala'){
    await page.evaluate(({text,id})=>{
     const ch=window.__qa.channels.at(-1);
     for(const data of [{type:'input_audio_buffer.committed',item_id:id},
      {type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript:text}])ch.receive({data:JSON.stringify(data)});
    },{id:'r31-'+(++seq),text:step.texto});
   }else if(step.tipo==='nova_consulta'){
    await page.locator('#nfFinish').evaluate(el=>el.click());
    await page.waitForFunction(()=>!document.querySelector('#processBtn').disabled&&/pront[oa] para transcrever/i.test(document.querySelector('#status').textContent));
    await page.locator('#nfProcess').evaluate(el=>el.click());
    await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='review');
    await page.locator('#nexaNewCaseBtn').evaluate(el=>el.click());
    await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');
    await initial({queixa_principal:'Dor lombar.',hda:'Dor lombar há duas semanas.'});
    await start();
   }else if(scenario.id==='C14'){
    await page.evaluate(()=>window.nexaRadar.recalculate({remote:false}));
    const unknown=page.locator('#r3Focus [data-a="does_not_know"]');
    for(let i=0;i<16&&await unknown.count()===0;i++)await page.locator('#r3Focus [data-r3="skip"]').click();
    const original=await page.locator('.field[data-key="hda"] textarea').inputValue();
    await unknown.click();
    const snapshot=await page.evaluate(()=>window.nexaRadar.snapshot());
    assert.ok(Object.values(snapshot.ledger).some(row=>row.action==='does_not_know'));
    assert.equal(await page.locator('.field[data-key="hda"] textarea').inputValue(),original);
    await page.locator('[data-r3="ess"][data-c="allergies"]').click();
    assert.equal(await page.locator('#r3Focus [data-a="does_not_know"]').count(),0);
   }else if(scenario.id==='C15'){
    const input=page.locator('#r3Focus [data-r3="comp"]:visible');
    if(step.texto.startsWith('Digite')){
     for(let i=0;i<16&&await input.count()===0;i++)await page.locator('#r3Focus [data-r3="skip"]').click();
     await input.fill('Complemento sintético descartável C15');
    }else assert.ok(!(await page.locator('#nexaR3').innerText()).includes('Complemento sintético descartável C15')&&
      await page.locator('#nexaR3 input[value*="descartável C15"]').count()===0);
   }
  }
  await page.evaluate(async()=>{
    await new Promise(r=>setTimeout(r,850));
    await window.nexaRadar.recalculate({remote:false});
  });
  const result=await page.evaluate(()=>({state:window.nexaRadar.state,ledger:window.nexaRadar.snapshot().ledger}));
  const checks=conferir(scenario.auto,result.state,{ledger:result.ledger});
  return {id:scenario.id,result:checks.every(check=>check.ok)?'PASS':'FAIL',checks};
 }catch(error){return{id:scenario.id,result:'FAIL',error:String(error.stack??error).slice(0,800)};}
 finally{await page.context().close();}
}

(async()=>{
 const {server,port}=await h.serve();
 const browser=await h.chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const results=[];
 try{
  assert.equal(CENARIOS.length,23);
  const cases=process.argv[3]?CENARIOS.filter(c=>c.id===process.argv[3]):CENARIOS;
  assert.ok(cases.length);
  for(let start=0;start<cases.length;start+=3){
   const rows=await Promise.all(cases.slice(start,start+3).map(item=>run(browser,port,item)));
   for(const row of rows){results.push(row);console.log(row.id,row.result,row.error||row.checks.filter(x=>!x.ok).map(x=>x.desc).join(', '));}
  }
  writeFileSync(process.argv[2],JSON.stringify({synthetic:true,medical_validation:false,results},null,2)+'\n');
  process.exitCode=Number(results.some(row=>row.result!=='PASS'));
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
