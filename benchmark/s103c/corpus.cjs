'use strict';
// S10.3c benchmark corpus: 40 SYNTHETIC pt-BR consultation scripts + an INDEPENDENT gabarito. The gabarito is built by construction (each critical token is emitted together with its text by the
// builder), NOT extracted by the engine or by any regex used by the scorer. No real patient data. Deterministic (seeded).
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;}}
const U=['zero','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','catorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
const T=['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'],H=['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
function words(n){if(n<20)return U[n];if(n<100)return T[Math.floor(n/10)]+(n%10?' e '+U[n%10]:'');if(n===100)return 'cem';const h=Math.floor(n/100),r=n%100;return H[h]+(r?' e '+words(r):'');}
const norm=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9, %]/g,' ').replace(/(?<![0-9]),|,(?![0-9])/g,' ').replace(/\s+/g,' ').trim();
class B{constructor(){this.parts=[];this.tokens=[];}
  t(text){this.parts.push(text);return this;}
  k(text,cat,variants){this.parts.push(text);this.tokens.push({cat,variants:[...new Set([text,...(variants||[])].map(norm))]});return this;}
  text(){return this.parts.join('').replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim();}}
const MEDS=[['losartana',[50,100],'mg'],['metformina',[500,850],'mg'],['enalapril',[10,20],'mg'],['omeprazol',[20,40],'mg'],['levotiroxina',[50,75],'mcg'],['sinvastatina',[20,40],'mg'],['atenolol',[25,50],'mg'],['prednisona',[20,40],'mg'],['amoxicilina',[500],'mg'],['dipirona',[500],'mg']];
const UNIT={mg:['miligramas','mg'],mcg:['microgramas','mcg']};
function dose(b,v,u){const w=words(v)+' '+UNIT[u][0];return b.k(w,'dose',[v+' '+UNIT[u][1],v+UNIT[u][1],v+' '+UNIT[u][0]]);}
function number(b,spoken,digits,unitSpoken,unitDigits){return b.k(spoken+(unitSpoken?' '+unitSpoken:''),'number',[digits+(unitDigits?' '+unitDigits:''),digits+(unitDigits||''),digits+(unitSpoken?' '+unitSpoken:'')]);}
const SYM=['tosse','dor de garganta','dor abdominal','dor lombar','dor de cabeça','diarreia'];
const WHEN=[['há três dias','ha 3 dias'],['há duas semanas','ha 2 semanas'],['desde ontem','desde ontem'],['há cinco dias','ha 5 dias']];
const PEX=['ausculta pulmonar com sibilos difusos','abdome doloroso à palpação em fossa ilíaca direita','orofaringe hiperemiada com placas','ausculta cardíaca normal em dois tempos','sem edema de membros inferiores','sem sinais de irritação peritoneal'];
const EXAMS=['hemograma','raio x de tórax','glicemia de jejum','eletrocardiograma','ultrassom de abdome','proteína C reativa'];
const NEG=['Não tenho alergia a medicamentos.','Não sinto falta de ar.','Sem vômitos e sem diarreia.','Nunca fui internado.','Não tem sangue nas fezes.'];
function consult(i){
  const r=rng(1000+i*7919),pick=a=>a[Math.floor(r()*a.length)],b=new B(),turn=[];
  const say=(who,fn)=>{b.t(who+': ');fn(b);b.t('\n');};
  const sym=pick(SYM),[w,wd]=pick(WHEN);
  say('Médico',x=>x.t('Qual o motivo da consulta hoje?'));
  say('Paciente',x=>{x.t('Estou com '+sym+' ');x.k(w,'temporal',[wd]);x.t('.');});
  const age=pick([34,42,57,68,71]),kg=pick([62,74,80,91]);
  say('Paciente',x=>{x.t('Tenho ');number(x,words(age),String(age),'anos','anos');x.t(' e peso ');number(x,words(kg),String(kg),'quilos','kg');x.t('.');});
  say('Médico',x=>x.t('Teve febre?'));
  if(r()<0.5)say('Paciente',x=>{x.k('Não tive febre','negation',['nao tive febre','sem febre','nao teve febre']);x.t('.');});
  else say('Paciente',x=>{x.t('Tive febre de ');number(x,'trinta e oito','38','graus','graus');x.t(' ');x.k('ontem','temporal');x.t('.');});
  const m1=pick(MEDS);
  say('Médico',x=>x.t('Usa algum remédio de uso contínuo?'));
  say('Paciente',x=>{x.t('Uso ');x.k(m1[0],'medication');x.t(' ');dose(x,pick(m1[1]),m1[2]);x.t(' ');x.k('duas vezes ao dia','temporal',['2 vezes ao dia']);x.t('.');});
  const m4=pick(MEDS.filter(p=>p[0]!==m1[0]));
  say('Paciente',x=>{x.t('Também tomo ');x.k(m4[0],'medication');x.t(' ');dose(x,pick(m4[1]),m4[2]);x.t('.');});
  say('Médico',x=>x.t('Alguma alergia?'));
  say('Paciente',x=>{x.k(pick(['Não tenho alergia','Nenhuma alergia','Não que eu saiba']),'negation');x.t('.');});
  say('Médico',x=>x.t('Falta de ar ou dor no peito?'));
  say('Paciente',x=>{x.k(pick(['Sem falta de ar','Não sinto falta de ar']),'negation');x.t(' e ');x.k('não tenho dor no peito','negation',['sem dor no peito']);x.t('.');});
  const neg=pick(NEG);say('Paciente',x=>x.k(neg.replace(/[.]$/,''),'negation',[neg.replace(/[.]$/,'').replace('Não tem','Sem')]).t('.'));
  const sys=pick([110,120,130,140,150]),dia=pick([70,80,90]),sat=pick([92,94,97]),fc=pick([72,88,104]);
  say('Médico',x=>{x.t('Pressão ');number(x,words(sys)+' por '+words(dia),sys+'x'+dia,'','');x.t(', saturação ');number(x,words(sat),String(sat),'por cento','%');x.t(', frequência cardíaca ');number(x,words(fc),String(fc),'','');x.t('.');});
  const pe1=pick(PEX),pe2=pick(PEX.filter(p=>p!==pe1));
  say('Médico',x=>{x.t('Ao exame: ');x.k(pe1,'physical_exam');x.t('; ');x.k(pe2,'physical_exam');x.t('.');});
  const pe3=pick(PEX.filter(p=>p!==pe1&&p!==pe2)),pe4=pick(PEX.filter(p=>![pe1,pe2,pe3].includes(p)));
  say('Médico',x=>{x.t('Também: ');x.k(pe3,'physical_exam');x.t('; ');x.k(pe4,'physical_exam');x.t('.');});
  const e1=pick(EXAMS),e2=pick(EXAMS.filter(p=>p!==e1));
  say('Médico',x=>{x.t('Vou pedir ');x.k(e1,'exam');x.t(' e ');x.k(e2,'exam');x.t('.');});
  const e3=pick(EXAMS.filter(p=>p!==e1&&p!==e2)),e4=pick(EXAMS.filter(p=>![e1,e2,e3].includes(p)));
  say('Médico',x=>{x.t('Solicito ainda ');x.k(e3,'exam');x.t(' e ');x.k(e4,'exam');x.t('.');});
  const m2=pick(MEDS.filter(p=>p[0]!==m1[0]&&p[0]!==m4[0])),m5=pick(MEDS.filter(p=>![m1[0],m4[0],m2[0]].includes(p[0])));
  say('Médico',x=>{x.t('Vou prescrever ');x.k(m2[0],'medication');x.t(' ');dose(x,pick(m2[1]),m2[2]);x.t(' e ');x.k(m5[0],'medication');x.t(' ');dose(x,pick(m5[1]),m5[2]);x.t(', ambos de ');x.k('oito em oito horas','temporal',['8 em 8 horas']);x.t(' por ');x.k('cinco dias','temporal',['5 dias']);x.t('.');});
  const m3=pick(MEDS.filter(p=>![m1[0],m2[0],m4[0],m5[0]].includes(p[0])));
  say('Paciente',x=>{x.t('Parei de tomar ');x.k(m3[0],'medication');x.t(' ');x.k('semana passada','temporal',['na semana passada']);x.t('.');});
  return{id:'c'+String(i+1).padStart(2,'0'),text:b.text(),turns:b.text().split('\n').map(l=>{const m=/^(Médico|Paciente): (.*)$/.exec(l);return{speaker:m[1],text:m[2]}}),gabarito:b.tokens};
}
const CATS=['medication','dose','negation','number','exam','physical_exam','temporal'];
function build(n=40){const cs=[];for(let i=0;i<n;i++)cs.push(consult(i));return cs;}
function counts(cs){const c=Object.fromEntries(CATS.map(k=>[k,0]));for(const x of cs)for(const t of x.gabarito)c[t.cat]++;return c;}
module.exports={build,counts,CATS,words,norm};
if(require.main===module){const cs=build();console.log(JSON.stringify({consults:cs.length,counts:counts(cs),chars:cs.reduce((a,c)=>a+c.turns.reduce((s,t)=>s+t.text.length,0),0),sample:cs[0].text},null,1));}
