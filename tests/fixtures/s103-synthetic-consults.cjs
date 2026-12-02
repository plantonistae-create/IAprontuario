'use strict';
// SYNTHETIC consultations (no real patient data). Each utterance: [seconds, speaker, text, relevant?]. relevant = carries a clinical fact the Radar should react to quickly.
const P='Paciente',M='Médico',A='Acompanhante';
function expand(base,minutes){ // ~one realtime transcript segment every ~5.5 s of speech (130 words/min); neutral filler turns carry no clinical fact
  const total=minutes*60,slots=Math.max(base.length,Math.floor((total-8)/5.5)),filler=[[M,'Certo, entendi.'],[P,'Sim, doutor.'],[M,'Pode continuar, estou ouvindo.'],[P,'É isso mesmo, doutor.'],[M,'Hum, e depois?'],[P,'Foi acontecendo aos poucos.'],[A,'Isso, foi assim mesmo.'],[M,'Entendo, vamos seguir.']];
  const gaps=slots-base.length,out=[];let f=0,t=5,per=base.length?gaps/base.length:0,acc=0;
  for(const [spk,txt,rel] of base){out.push([Math.round(t*10)/10,spk,txt,!!rel]);t+=5.5;acc+=per;while(acc>=1){const [fs,ft]=filler[f++%filler.length];out.push([Math.round(t*10)/10,fs,ft,false]);t+=5.5;acc-=1}}
  return out.filter(x=>x[0]<=total);
}
const RESP=[[M,'Qual o motivo da consulta?'],[P,'Estou com tosse e falta de ar há três dias.',1],[M,'Teve febre?'],[P,'Acho que tive febre, mas não medi.',1],[M,'Alguma doença crônica?'],[P,'Tenho asma desde criança.',1],[M,'Alergia a algum remédio?'],[P,'Nenhuma alergia.',1],[M,'Usa alguma medicação contínua?'],[P,'Uso salbutamol de resgate e budesonida 400 mcg duas vezes ao dia.',1],[M,'Dor no peito?'],[P,'Não, dor no peito não.',1],[M,'Vou examinar. Saturação 93%, frequência respiratória 24.',1],[M,'Sibilos difusos à ausculta.',1],[M,'Vamos prescrever prednisona 40 mg por cinco dias.',1]];
const GI=[[M,'O que está sentindo?'],[P,'Diarreia e vômitos desde ontem.',1],[A,'Ela não consegue beber líquidos, vomita tudo.',1],[M,'Tem sangue nas fezes?'],[P,'Não, sem sangue.',1],[M,'Alergias?'],[P,'Alergia a dipirona.',1],[M,'Doenças de base?'],[P,'Hipertensão, tomo losartana 50 mg.',1],[M,'Urinou hoje?'],[A,'Urinou pouco.',1],[M,'Abdome doloroso à palpação em fossa ilíaca direita.',1],[M,'Vou pedir hidratação e ondansetrona 4 mg.',1]];
const OSTEO=[[M,'Qual a queixa?'],[P,'Dor na lombar há duas semanas, piora ao levantar.',1],[M,'Irradia para a perna?'],[P,'Não sei dizer, às vezes formiga.',1],[M,'Perda de força ou de controle urinário?'],[P,'Não.',1],[M,'Já se medicou?'],[P,'Tomei ibuprofeno 600 mg ontem.',1],[M,'Alergias?'],[P,'Nenhuma conhecida.',1],[M,'Doenças crônicas?'],[P,'Diabetes tipo dois.',1],[M,'Lasègue positivo à direita.',1],[M,'Prescrevo ciclobenzaprina 5 mg à noite.',1]];
const CONTRA=[[M,'Alguma alergia?'],[P,'Não tenho alergia.',1],[M,'Tem certeza?'],[P,'Na verdade tive alergia a penicilina na infância.',1],[M,'Doenças crônicas?'],[A,'Ele tem pressão alta e diabetes.',1],[P,'Eu não sei se tenho diabetes.',1],[M,'Tosse há quanto tempo?'],[P,'Cinco dias, com febre de 38 graus ontem.',1]];
const SCEN={
  resp3:{minutes:3,domain:'respiratory',u:expand(RESP.slice(0,9),3)},
  resp5:{minutes:5,domain:'respiratory',u:expand(RESP,5)},
  gi4:{minutes:4,domain:'gastrointestinal',u:expand(GI,4)},
  osteo5:{minutes:5,domain:'musculoskeletal',u:expand(OSTEO,5)},
  contra4:{minutes:4,domain:'respiratory',u:expand(CONTRA,4)},
  resp10:{minutes:10,domain:'respiratory',u:expand(RESP,10)},
};
module.exports={SCEN};
