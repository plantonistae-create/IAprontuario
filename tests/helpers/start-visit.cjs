// Inicia o atendimento a partir do Início. No celular o app sai do Início sozinho enquanto o teste tenta clicar;
// nesse caso o botão é acionado direto. Se o Início continua aberto e o clique real falha, é defeito e o erro sobe.
module.exports.novoAtendimento=async page=>{
  const btn=page.locator('#nexaNewCaseBtn');
  if(!await btn.isVisible())return;
  try{await btn.click({timeout:4000})}
  catch(e){
    if(await page.evaluate(()=>document.body.classList.contains('doctor-home-open')))throw e;
    await page.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());
  }
};
