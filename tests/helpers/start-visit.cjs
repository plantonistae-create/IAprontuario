// Inicia o atendimento a partir do Início. O caminho alternativo só é permitido após o Início fechar.
module.exports.novoAtendimento=async page=>{
  const btn=page.locator('#nexaNewCaseBtn');
  const active=()=>!document.body.classList.contains('doctor-home-open')&&
    document.querySelector('.nexa-stage-view[data-stage="radar"]')?.classList.contains('active')&&
    !document.querySelector('.nexa-stage-view[data-stage="radar"]')?.hidden&&
    document.body.dataset.nexaStage==='radar'&&document.body.dataset.nexaClinicalPhase==='consult'&&!!window.nexaEncounterAutosave18101?.currentEncounterId?.();
  if(await page.evaluate(()=>document.body.classList.contains('doctor-home-open'))){
    try{await btn.click({timeout:4000})}
    catch(e){
      const leftHome=await page.evaluate(()=>{
        if(document.body.classList.contains('doctor-home-open'))return false;
        document.getElementById('nexaNewCaseBtn').click();
        return true;
      });
      if(!leftHome)throw e;
    }
  }
  // No celular o app pode já ter saído do Início sem atendimento criado: aí o mesmo comando é acionado direto.
  if(!await page.evaluate(()=>document.body.classList.contains('doctor-home-open')||!!window.nexaEncounterAutosave18101?.currentEncounterId?.()))
    await page.evaluate(()=>document.getElementById('nexaNewCaseBtn')?.click());
  await page.waitForFunction(active,null,{timeout:15000});
};
