/* The physical preview exercises the app with a deliberately fictional provider response. */
(()=>{
 const original=window.fetch;
 window.fetch=async function(url,...args){
  const response=await original.call(this,url,...args);
  if(!String(url).includes('process-consultation')||!response.ok)return response;
  const data=await response.json();
  Object.assign(data.fields,{
   queixa_principal:'Cefaleia',
   hda:'Paciente refere cefaleia há 6 horas. Relata cirurgia prévia na região temporal esquerda há 2 anos.',
   antecedentes:'Cirurgia na região temporal esquerda há 2 anos.',
   comorbidades:'Nega.',medicacoes:'Não relatado na consulta.',alergias:'Nega.',
   exame_fisico:''
  });
  return Response.json(data);
 };
 window.addEventListener('DOMContentLoaded',()=>{
  const notice=document.createElement('p');
  notice.textContent='LABORATÓRIO NEXA · resposta e microfone fictícios · nenhuma IA conectada';
  notice.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:200000;background:#132d43;color:white;padding:4px;text-align:center;pointer-events:none;font-size:11px';
  document.body.append(notice);
 });
})();
