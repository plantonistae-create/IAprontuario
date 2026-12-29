import { numeros } from './numeros.mjs';
// Regras fixas do Core sobre o texto já escrito. Só mexe no que tem resposta única; nunca acrescenta fato clínico.
export const CAMPOS=['queixa_principal','hda','comorbidades','antecedentes','medicacoes','alergias','meta_sexo','meta_idade_anos'];
const TEMPO=[[/\b(?:desde a |na )?semana passada\b/gi,'há cerca de 7 dias'],[/\b(?:desde a |na )?semana retrasada\b/gi,'há cerca de 14 dias'],[/\b(?:desde o |no )?m[eê]s passado\b/gi,'há cerca de 30 dias'],[/\b(?:desde o |no )?ano passado\b/gi,'há cerca de 1 ano'],[/\b(?:desde o |no )?ano retrasado\b/gi,'há cerca de 2 anos']];
export function ajustar(o,fala){const r={...o};
 for(const k of ['queixa_principal','hda','comorbidades','antecedentes','medicacoes'])for(const [re,v] of TEMPO)r[k]=r[k].replace(re,v);
 r.hda=r.hda.trim().replace(/[,;\s]*(?:nega|sem) (?:demais|outras) queixas\.?$/i,'').trim();
 if(r.hda)r.hda=r.hda.replace(/[.\s]*$/,'.')+' Sem demais queixas.';
 // Ninguém falou em alergia: a negativa inventada sai. Nunca vira afirmação.
 if(typeof fala==='string'&&/^\s*(?:nega|sem|nao)\b/.test(sem(r.alergias))&&!/alerg/.test(sem(fala)))r.alergias='NÃO RELATADO NA CONSULTA';
 return r}
// Travas: comparam o texto com a conversa e avisam. Nada é completado por adivinhação; o que não foi dito é retirado e avisado.
const sem=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Resposta estável a uma pergunta direta de sintoma. O contexto da pergunta
// é necessário: "normal" sobre uma função preservada pode ser afirmativo.
export function respostaEstavel(pergunta,resposta){
 const q=sem(pergunta).trim(),r=sem(resposta).trim();
 return /^(?:(?:tem|teve|sente|sentiu|esta com|percebeu|notou|emagreceu|perdeu peso|doi|doeu)\b)/.test(q) &&
  !/\b(?:nao|nunca|nem|sem|ou|qual|como|quanto|quando|piora|melhora)\b/.test(q) &&
  /^(?:(?:continuo|continua|esta|estou|ficou|permanece|tudo) (?:com )?)?(?:o |a )?(?:mesm[oa]|normal|igual|como sempre)(?: peso| de sempre| ao normal)?[.! ]*$/.test(r);
}
export function revisar(o,fala){
 const f=sem(fala),nf=new Set(numeros(f)),av=[];
 for(const m of o.medicacoes.matchAll(/(\d+(?:[.,]\d+)?)\s?(?:mg|mcg|g|ml|ui|gotas|comprimidos?)\b/gi))if(!nf.has(m[1].replace(',','.')))av.push(`dose não dita: ${m[0]}`);
 if(/\b[0-3]-[0-3]-[0-3]\b/.test(o.medicacoes)&&!/manha|noite|tarde|vez|hora|almoco|dia/.test(f))av.push('horário de remédio não dito');
 if(o.meta_idade_anos&&!nf.has(o.meta_idade_anos))av.push('idade não dita');
 // A resposta à pergunta sobre alergia precisa aparecer no campo.
 const perg=f.match(/alerg[^\n]*\n[^:\n]*:([^\n]*)/),disse=perg&&!/^\s*(?:nao|nenhuma|nunca|nego)\b/.test(perg[1]);
 if(disse&&/nega|nao relatad/.test(sem(o.alergias)))av.push('alergia respondida e não escrita');
 if(perg&&!disse&&/nao relatad/.test(sem(o.alergias)))av.push('negativa de alergia não escrita');
 if(/nao relatad/.test(sem(o.comorbidades))&&comorbidadeNegada(f))av.push('negativa de comorbidade não escrita');
 // Negativas curtas: a pergunta do médico respondida com "não" precisa aparecer na HDA.
 for(const [re,nome] of [[/febre/,'febre'],[/falta de ar|dispneia/,'falta de ar'],[/vomit/,'vômito'],[/sangue/,'sangue'],[/dor no peito|dor toracica/,'dor no peito']])if(re.test(f)&&!re.test(sem(o.hda))&&!(nome==='falta de ar'&&/dispneia/.test(sem(o.hda))))av.push(`citado na conversa e ausente da HDA: ${nome}`);
 for(const l of ['direit','esquerd'])if(new RegExp(l).test(sem(o.hda+o.antecedentes))&&!new RegExp(l).test(f))av.push('lado não dito');
 if(/acompanhante:|\bmae:|\bpai:/.test(f)&&/paciente (?:refere|relata)/.test(sem(o.hda)))av.push('quem falou foi o acompanhante');
 if(/\b(?:parei|parou|suspendi|suspendeu|nao tomo|deixei de tomar)\b/.test(f)&&!/nega|nao relatad/.test(sem(o.medicacoes)))av.push('confira: houve remédio parado ou não usado');
 return [...av,...negativas(o,fala),...negativasLivres(o,fala)]}
// Negativas: cada "nega X" do texto precisa ter X na conversa, e a resposta à pergunta sobre X precisa ser negativa.
const SINONIMO=[[/febre/,'febre'],[/falta de ar|dispneia/,'falta de ar'],[/vomit/,'vômito'],[/diarr/,'diarreia'],[/tosse/,'tosse'],[/sangue|sangramento/,'sangue'],[/dor no peito|dor toracica/,'dor no peito'],[/alerg/,'alergia'],[/secrec/,'secreção'],[/mancha/,'manchas']];
const NEG=/^\s*(?:nao|nenhum[a]?|nem|nunca|nego|tambem nao|nada)\b/;
export function negativas(o,fala){
 const linhas=sem(fala).split('\n').map(l=>{const i=l.indexOf(':');return{med:/^\s*medic/.test(l.slice(0,i))||(i<0||/^\s*incerto/.test(l.slice(0,i)))&&/\?\s*$/.test(l),t:l.slice(i+1)}}),av=[];
 const hda=sem(o.hda).split(/[.;]/).filter(x=>/^\s*nega\b/.test(x)||/, nega\b/.test(x)).map(x=>x.slice(x.indexOf('nega'))).join(' . ');
 for(const [re,nome] of SINONIMO){
  const texto=nome==='alergia'?(/^nega/.test(sem(o.alergias).trim())?'nega alergia':''):hda;
  if(!re.test(texto))continue;
  let citado=false,negado=false,afirmado=false;
  linhas.forEach((l,i)=>{if(!re.test(l.t))return;citado=true;
   if(l.med){const r=linhas.slice(i+1).find(x=>!x.med);if(r)(NEG.test(r.t)||respostaEstavel(l.t,r.t)||/\bnao (?:tenho|tive|teve|senti|apresent)/.test(r.t)?negado=true:afirmado=true)}
   else for(const p of l.t.split(/[.,;]|\bmas\b/))if(re.test(p))(/\b(?:nao|nem|sem|nega|nunca)\b/.test(p)?negado=true:afirmado=true)});
  if(!citado)av.push(`negativa inventada: ${nome}`);else if(afirmado&&!negado)av.push(`negativa ao contrário do que foi dito: ${nome}`)}
 return av}

// Qualquer outro "nega X" da HDA, com ou sem nome de quem falou na transcrição.
const COMUM=/^(?:demais|outras?|outros?|queixas?|sintomas?|sobre|quando|tambem|associad[oa]s?|episodios?|historico|historia)$/;
const RESPOSTA_NAO=/^\s*(?:nao|nenhum[a]?|nem|nunca|nego|nada|negativo)\b/;
export function negativasLivres(o,fala){
 const av=[],frases=(sem(fala).replace(/^[^\n:?.]{1,20}:/gm,'').match(/[^.?!\n]+[.?!]?/g)||[]).flatMap(x=>x.split(/,|\bmas\b/)).filter(x=>x.trim());
 for(const trecho of sem(o.hda).match(/\bnega\b[^.;]*/g)||[])for(const item of trecho.replace(/^nega\s+/,'').split(/,|\s+e\s+|\s+ou\s+|\s+nem\s+/)){
  if(SINONIMO.some(([re])=>re.test(item)))continue;
  const chave=(item.match(/[a-z]{4,}/g)||[]).filter(x=>!COMUM.test(x));if(!chave.length)continue;
  let negado=false,afirmado=false;
  frases.forEach((x,i)=>{if(!chave.every(c=>x.includes(c.slice(0,Math.max(4,c.length-2)))))return;
   const resposta=/\?\s*$/.test(x)?frases[i+1]||'':x;
   if(RESPOSTA_NAO.test(resposta)||/\?\s*$/.test(x)&&respostaEstavel(x,resposta)||/\b(?:nao|nem|sem|nega|nunca)\b/.test(resposta))negado=true;else afirmado=true});
  if(afirmado&&!negado)av.push(`negativa ao contrário do que foi dito: ${item.trim()}`)}
 return av}

// Pergunta e resposta vizinhas, inclusive quando o reconhecimento junta as
// duas na mesma linha. Perguntas sobre parentes não descrevem o paciente.
function comorbidadeNegada(f){
 const trechos=(f.match(/[^.!?\n]+[.!?]?/g)||[]).map(x=>{
  const m=x.match(/^\s*(medico|paciente|acompanhante|mae|pai|incerto)\s*:\s*/);
  return {papel:m?.[1],t:x.slice(m?.[0].length||0).trim()}
 });
 const parentes=/\b(?:familia(?:r|res)?|mae|pai|irma[oa]s?|avos?|tia?s?|tios?|filh[oa]s?|marido|esposa|parentes?)\b/;
 return trechos.some(({papel,t},i)=>{
  if(papel&&!['medico','incerto'].includes(papel))return false;
  if(parentes.test(t)||!/\b(?:doencas?|comorbidades?|problemas? de saude|hipertensao|pressao alta|diabetes|asma)\b/.test(t))return false;
  if(!/\?$/.test(t)&&!/^(?:e |voce |ele |ela |o senhor |a senhora )?(?:tem|possui|sofre de|alguma|algum|quais)\b/.test(t))return false;
  const r=trechos[i+1];
  return r&&r.papel!=='medico'&&/^(?:nao(?: (?:tenho|tem|possuo)(?: nenhum[a]?(?: doenca| comorbidade)?| nada)?)?|nenhum[a]?|nego|negativo)(?:,? (?:nenhum[a]?|nao tenho|nao tem|nada|nunca tive))?[.!]?$/.test(r.t);
 });
}
