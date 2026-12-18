// Commercial Integration 4.1 • componentes de 4357754813cfa15166133d234f6f12e6c89e7d60.
// A autenticação, mídia, autorização, prontuário, histórico e IA pertencem ao aplicativo.
(()=>{
'use strict'
const byId=id=>document.getElementById(id)
const sheets=new Map()
const $=id=>{for(const root of sheets.values()){const node=root.getElementById(id);if(node)return node}return null}
'use strict'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),paths={
home:'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4',history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2',library:'M4 4v16M9 4v16M14 4l5 16M2 20h20',prefs:'M3 6h8m4 0h6M3 18h3m5 0h10M11 4v4h4V4ZM6 16v4h5v-4Z',plan:'M2 5h20v14H2ZM2 10h20M6 15h4',help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 2M12 17v.2',site:'M3 21h18M5 21V4h10v17M15 10h4v11M8 8h4m-2-2v4M9 21v-5h2v5',menu:'M3 5h18M3 12h18M3 19h18',arrow:'M4 12h16m-6-6 6 6-6 6',add:'M12 4v16M4 12h16',moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',out:'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',play:'M6 3v18l14-9Z',pulse:'M2 12h5l3-8 4 16 3-8h5',radar:'M21 11a9 9 0 1 1-8-8M16 12a4 4 0 1 1-4-4M12 12l8-8',copy:'M8 8h12v13H8ZM4 16V3h12',close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',pause:'M8 4v16M16 4v16',undo:'M4 10h10a6 6 0 0 1 0 12M10 4l-6 6 6 6'}
const icon=k=>k?`<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`:'',brand=`<div class="brand"><svg class="mark" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><path d="M5 28V9q0-6 4-2l18 22q4 4 4-2V7"/><path d="M20 7v6M17 10h6M15 24v6M12 27h6" stroke-width="3"/></svg>NEXA</div>`
function art(){return `<svg class="art" viewBox="0 0 600 330" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:48},(_,i)=>`<path d="M-5 ${140+i*2} C170 ${100+i*4} 222 ${383-i*6} 347 ${133+i*2.6} S495 ${72+i*4.4} 620 ${31+i*4}" stroke="#8ce9cf" stroke-opacity="${0.16+i*.008}" stroke-width=".95" fill="none"/>`).join('')}</svg>`}
const b=(a,t,c='',i='',attr='')=>`<button type="button" data-a="${esc(a)}" class="${c}" ${attr}>${icon(i)}${esc(t)}</button>`,ib=(a,i,t)=>b(a,'','sm ghost',i,`title="${esc(t)}" aria-label="${esc(t)}"`),options=(list,v)=>list.map(k=>`<option ${k===v?'selected':''}>${esc(k)}</option>`).join(''),check=(id,t,on=false)=>`<label class="row"><input type="checkbox" id="${id}" ${on?'checked':''}>${esc(t)}</label>`,pill=(s,c='')=>`<span class="chip ${c}">${esc(s)}</span>`,heading=(t,p='',buttons='')=>`<div class="between"><div><h1>${esc(t)}</h1>${p?`<p>${esc(p)}</p>`:''}</div>${buttons}</div>`
let toastTimer
function toast(s){$('notice').textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').textContent='',3700)}
function modal(t,h){dialogVisit=visit();const m=$('dialog');m.innerHTML=`<div class="stack"><div class="between"><h2>${esc(t)}</h2>${ib('close','close','Fechar')}</div>${h}<small role="alert" id="error"></small></div>`;if(!m.open)m.showModal();m.scrollTop=0}
function fail(s){if($('dialog').open)$('error').textContent=s;else toast(s)}
const closeBox=()=>$('dialog').close()

const library={
  "version": "nexa.library/2.0-draft.1",
  "source": "brief §§12–17",
  "review": "pending",
  "trainingAuthorized": false,
  "systems": [
    "Estado geral",
    "Sinais vitais",
    "Respiratório",
    "Cardiovascular",
    "Neurológico",
    "Abdominal",
    "Extremidades",
    "MMII",
    "Oroscopia",
    "Otoscopia",
    "Oftalmológico",
    "Dermatológico",
    "Osteomuscular",
    "Estado mental",
    "Toque retal",
    "Pediátrico",
    "Lactente",
    "Feridas",
    "Lacerações",
    "Trauma",
    "Avaliação neurovascular",
    "Exames direcionados"
  ],
  "phrases": [
    "PRESCREVO ANALGESIA NA UNIDADE.",
    "PRESCREVO MEDICAÇÃO SINTOMÁTICA NA UNIDADE.",
    "PRESCRIÇÃO MÉDICA CONFORME REGISTRO NO PEC.",
    "SOLICITO EXAMES LABORATORIAIS COMPLEMENTARES.",
    "PROGRAMO REAVALIAÇÃO APÓS MEDICAÇÃO.",
    "MANTENHO PACIENTE EM OBSERVAÇÃO CLÍNICA.",
    "CONCEDO ALTA MÉDICA APÓS REAVALIAÇÃO CLÍNICA.",
    "FORNEÇO ATESTADO MÉDICO POR [N] DIA(S).",
    "ORIENTO RETORNO IMEDIATO EM CASO DE SINAIS DE ALARME OU PIORA CLÍNICA E REAVALIAÇÃO EM CASO DE PERSISTÊNCIA DOS SINTOMAS.",
    "ESCLAREÇO AS DÚVIDAS APRESENTADAS.",
    "PACIENTE REFERE COMPREENSÃO E CONCORDÂNCIA COM A CONDUTA PROPOSTA.",
    "REALIZO SUTURA, CONFORME DESCRIÇÃO DO PROCEDIMENTO.",
    "ORIENTO CUIDADOS LOCAIS COM A FERIDA E RETORNO EM [N] DIAS PARA REAVALIAÇÃO E POSSÍVEL RETIRADA DOS PONTOS."
  ],
  "original": [
    "BEG, LOTE, NORMOCORADO, AFEBRIL, ACIANÓTICO, ANICTÉRICO, EUPNEICO E HIDRATADO.",
    "GLASGOW 15/15 (AO: 4, RV: 5, RM: 6). PUPILAS IFR. SEM SINAIS DE IRRITAÇÃO MENÍNGEA OU DÉFICITS NEUROLÓGICOS FOCAIS EVIDENTES.",
    "MVUA, SEM RA. SEM SINAIS DE ESFORÇO RESPIRATÓRIO.",
    "RCR, EM 2T, BNF, SEM SOPROS. TEC INFERIOR A 2 SEGUNDOS.",
    "PLANO, FLÁCIDO, RHA+, NORMOTIMPÂNICO, INDOLOR À PALPAÇÃO, SEM MASSAS OU VISCEROMEGALIAS PALPÁVEIS. SEM DEFESA OU RIGIDEZ. DB−, MURPHY−.",
    "PULSOS PERIFÉRICOS PRESENTES BILATERALMENTE, SEM EDEMAS, ASSIMETRIAS OU DOR À PALPAÇÃO DAS PANTURRILHAS."
  ]
}
const systems=library.systems
// A opção nunca é projetada como achado sem confirmação individual.
const models=[
['BEG','LOTE','NORMOCORADO','AFEBRIL','ACIANÓTICO','ANICTÉRICO','EUPNEICO','HIDRATADO'],[],
['MVUA','SEM RA','SEM SINAIS DE ESFORÇO RESPIRATÓRIO'],
['RCR, EM 2T','BNF','SEM SOPROS','TEC INFERIOR A 2 SEGUNDOS'],
['GLASGOW 15/15 (AO: 4, RV: 5, RM: 6)','PUPILAS IFR','SEM SINAIS DE IRRITAÇÃO MENÍNGEA','SEM DÉFICITS NEUROLÓGICOS FOCAIS EVIDENTES'],
[],['SEM EDEMA','PERFUSÃO PERIFÉRICA PRESERVADA'],['PULSOS PERIFÉRICOS PRESENTES BILATERALMENTE','SEM EDEMAS','SEM ASSIMETRIAS','SEM DOR À PALPAÇÃO DAS PANTURRILHAS'],
['OROFARINGE SEM EXSUDATO','SEM LESÕES VISÍVEIS'],['CONDUTO AUDITIVO EXTERNO LIVRE','MEMBRANA TIMPÂNICA ÍNTEGRA'],
['CONJUNTIVAS NORMOCORADAS','PUPILAS ISOCÓRICAS E FOTORREAGENTES'],['PELE ÍNTEGRA NA ÁREA EXAMINADA'],
['MOBILIDADE PRESERVADA','SEM DOR À PALPAÇÃO'],['VIGIL','ATENÇÃO PRESERVADA','DISCURSO COERENTE'],
[],['INTERAÇÃO ADEQUADA À IDADE','SEM SINAIS DE ESFORÇO RESPIRATÓRIO'],['REATIVIDADE PRESERVADA','FONTANELA ANTERIOR NORMOTENSA','SUCÇÃO EFETIVA'],
['BORDAS APROXIMADAS','SEM SECREÇÃO'],['SEM SANGRAMENTO ATIVO'],['SEM DEFORMIDADE VISÍVEL'],
['PERFUSÃO DISTAL PRESERVADA','SENSIBILIDADE PRESERVADA','MOTRICIDADE PRESERVADA'],[]]
const abdomen={
'Inspeção':{Formato:'Plano|Semigloboso|Globoso|Escavado ou escafoide|Pendular|Ventre de batráquio|Outro formato',Distensão:'Sem distensão|Distendido',Cicatrizes:'Sem cicatrizes|Com cicatrizes',Simetria:'Simétrico|Assimétrico',Hérnias:'Hérnia visível|Sem hérnia visível',Abaulamento:'Com abaulamento|Sem abaulamento'},
'Ausculta':{RHA:'RHA+|RHA normoativos|RHA aumentados|RHA diminuídos|RHA ausentes|Outros RHA'},
'Percussão':{Som:'Normotimpânico|Hipertimpanismo|Macicez'},
'Palpação':{Tônus:'Flácido|Rigidez|Sem rigidez',Defesa:'Sem defesa|Defesa voluntária|Defesa involuntária',Dor:'Indolor à palpação|Dor superficial|Dor profunda|Dor superficial e profunda',Massas:'Sem massas palpáveis|Massa palpável',Vísceras:'Sem visceromegalias palpáveis|Visceromegalia palpável'},
'Manobras':Object.fromEntries(['DB / Blumberg','Murphy','Rovsing','Psoas','Obturador','Giordano','Piparote','Macicez móvel'].map(k=>[k,k+' −|'+k+' +']))}
const prompts=['Descrição geral','Medida e unidade','Ruído e distribuição','Ritmo, sopro e foco','Consciência, força e reflexos','Descrição, localização ou distribuição','Perfusão, edema','Pulsos, edema, assimetria','Mucosas, tonsilas e exsudato','Conduto e membrana','Acuidade e segmento examinado','Lesão e distribuição','Mobilidade e dor','Comportamento e pensamento','Indicação, consentimento e achado avaliado','Interação e atividade','Fontanelas e reatividade','Leito e bordas','Extensão e profundidade','Mecanismo e lesões','Perfusão, sensibilidade e força','Achado específico']
const extras=['ENCAMINHO PARA [DESTINO].','SOLICITO TRANSFERÊNCIA PARA [DESTINO].','REGISTRO A RECUSA DE [ITEM].','PLANEJO [AÇÃO].','REALIZO CURATIVO EM [LOCAL].','REALIZO RETIRADA DE PONTOS EM [LOCAL].','REALIZO IMOBILIZAÇÃO EM [LOCAL].']
const phrases=library.phrases.concat(extras,'REAVALIO PACIENTE APÓS MEDICAÇÃO.')
const suture='Localização|Lateralidade|Extensão|Profundidade|Avaliação neurovascular|Consentimento|Limpeza|Anestesia|Técnica|Material|Número de pontos|Intercorrências|Curativo|Orientações|Retorno'.split('|')

const originals={
  "HOMEM": {
    "Estado geral": "BEG, LOTE, normocorado, afebril, acianótico, anictérico, eupneico e hidratado.",
    "Neurológico": "Neuro: Glasgow 15/15. Pupilas IFR. Sem sinais de meningismo ou déficits neurológicos focais.",
    "Aparelho respiratório": "AR: MVUA sem RA.",
    "Aparelho cardiovascular": "ACV: RCR, em 2T, sem sopros. TEC < 2s.",
    "Abdome": "Abd: plano, RHA+, normotimpânico, sem massas ou visceromegalias palpáveis, indolor à palpação, DB (Blumberg) −, Murphy −.",
    "Membros inferiores": "MMII: pulsos presentes bilateralmente, sem edemas, sem sinais de TVP.",
    "Oroscopia": "Oroscopia: cavidade oral sem secreções e sem sinais inflamatórios ou infecciosos.",
    "Exame oftalmológico": "Exame oftalmológico: pupilas isocóricas e fotorreativas. Conjuntivas e escleróticas sem alterações relevantes.",
    "Otoscopia": "Otoscopia: sem secreção ou sinais inflamatórios; membrana timpânica translúcida, sem sinais de infecção.",
    "Exame do estado mental": "Exame do estado mental: lúcido, orientado auto e alopsiquicamente, atenção e memória preservadas, pensamento organizado, linguagem clara e coerente, humor eutímico, sem alterações sensoperceptivas evidentes."
  },
  "MULHER": {
    "Estado geral": "BEG, LOTE, normocorada, afebril, acianótica, anictérica, eupneica e hidratada.",
    "Neurológico": "Neuro: Glasgow 15/15. Pupilas IFR. Sem sinais de meningismo ou déficits neurológicos focais.",
    "Aparelho respiratório": "AR: MVUA sem RA.",
    "Aparelho cardiovascular": "ACV: RCR, em 2T, sem sopros. TEC < 2s.",
    "Abdome": "Abd: plano, RHA+, normotimpânico, sem massas ou visceromegalias palpáveis, indolor à palpação, DB (Blumberg) −, Murphy −.",
    "Membros inferiores": "MMII: pulsos presentes bilateralmente, sem edemas, sem sinais de TVP.",
    "Oroscopia": "Oroscopia: cavidade oral sem secreções e sem sinais inflamatórios ou infecciosos.",
    "Exame oftalmológico": "Exame oftalmológico: pupilas isocóricas e fotorreativas. Conjuntivas e escleróticas sem alterações relevantes.",
    "Otoscopia": "Otoscopia: sem secreção ou sinais inflamatórios; membrana timpânica translúcida, sem sinais de infecção.",
    "Exame do estado mental": "Exame do estado mental: lúcida, orientada auto e alopsiquicamente, atenção e memória preservadas, pensamento organizado, linguagem clara e coerente, humor eutímico, sem alterações sensoperceptivas evidentes."
  },
  "LACTENTE_MENINO": {
    "Estado geral": "Ativo e reativo, hidratado, afebril, acianótico, eupneico.",
    "Aparelho respiratório": "AR: MV+ s/RA, sem esforço respiratório.",
    "Aparelho cardiovascular": "AC: BNRNF2T SS.",
    "Abdome": "Abd: plano, RHA+, normotimpânico, indolor à palpação, sem massas ou visceromegalias palpáveis.",
    "Oroscopia": "Oro: sem placas ou alterações inflamatórias relevantes.",
    "Otoscopia": "Oto: meato acústico externo sem hiperemia ou secreções; membrana timpânica íntegra.",
    "Neurológico": "Neuro: ativo e reativo, sem sinais meníngeos.",
    "Pele": "Pele: perfusão preservada, sem edema, sinais flogísticos ou lesões exantemáticas."
  },
  "LACTENTE_MENINA": {
    "Estado geral": "Ativa e reativa, hidratada, afebril, acianótica, eupneica.",
    "Aparelho respiratório": "AR: MV+ s/RA, sem esforço respiratório.",
    "Aparelho cardiovascular": "AC: BNRNF2T SS.",
    "Abdome": "Abd: plano, RHA+, normotimpânico, indolor à palpação, sem massas ou visceromegalias palpáveis.",
    "Oroscopia": "Oro: sem placas ou alterações inflamatórias relevantes.",
    "Otoscopia": "Oto: meato acústico externo sem hiperemia ou secreções; membrana timpânica íntegra.",
    "Neurológico": "Neuro: ativa e reativa, sem sinais meníngeos.",
    "Pele": "Pele: perfusão preservada, sem edema, sinais flogísticos ou lesões exantemáticas."
  }
}
const variants=['Adulto','Adulta','Lactente masculino','Lactente feminino']
const aliases=['Estado geral','','Aparelho respiratório','Aparelho cardiovascular','Neurológico','Abdome','','Membros inferiores','Oroscopia','Otoscopia','Exame oftalmológico','Pele','','Exame do estado mental']
const libraryFields=[
{Estado:'BEG|REG|MEG',Hidratação:'Hidratado|Desidratado',Coloração:'Normocorado|Hipocorado',Consciência:'Alerta|Sonolento|Comatoso'},
{},
{Murmúrio:'MVUA|MV presente|MV diminuído|MV abolido','Ruídos adventícios':'Sem RA|Sibilos|Roncos|Estertores|Atrito pleural',Esforço:'Sem esforço respiratório|Tiragem|Batimento de asas nasais|Uso de musculatura acessória',Expansibilidade:'Expansibilidade simétrica|Expansibilidade assimétrica'},
{Ritmo:'Ritmo regular|Ritmo irregular',Bulhas:'BNF|Bulhas hipofonéticas|Bulhas hiperfonéticas',Sopros:'Sem sopros|Sopro sistólico|Sopro diastólico|Sopro contínuo',Pulsos:'Pulsos simétricos|Pulsos assimétricos',Perfusão:'Perfusão preservada|Perfusão reduzida',TEC:'TEC inferior a 2 s|TEC igual a 2 s|TEC superior a 2 s'},
{Pupilas:'Isocóricas|Anisocóricas',Força:'Força preservada|Força reduzida',Sensibilidade:'Sensibilidade preservada|Hipoestesia',Meningismo:'Sem rigidez de nuca|Rigidez de nuca'},
Object.assign({},...Object.values(abdomen)),
{Edema:'Sem edema|Com edema',Perfusão:'Perfusão preservada|Perfusão reduzida'},
{Edema:'Sem edema|Com edema',Panturrilha:'Indolor|Dolorosa',Pulsos:'Pulsos palpáveis|Pulsos não palpáveis'},
{Orofaringe:'Sem hiperemia|Com hiperemia',Exsudato:'Sem exsudato|Com exsudato',Tonsilas:'Tonsilas sem aumento|Tonsilas aumentadas'},
{Conduto:'Livre|Edemaciado|Cerume',Membrana:'Íntegra|Perfurada|Abaulada|Não visualizada',Secreção:'Sem secreção|Com secreção'},
{Conjuntivas:'Normocoradas|Hipocoradas|Hiperemiadas',Pupilas:'Isocóricas|Anisocóricas',Fotoreação:'Presente|Ausente'},
{Morfologia:'Mácula|Pápula|Placa|Vesícula|Pústula',Distribuição:'Localizada|Difusa'},
{Amplitude:'Preservada|Limitada',Dor:'Sem dor à mobilização|Dor à mobilização'},
{Atenção:'Preservada|Prejudicada',Orientação:'Orientado|Desorientado',Discurso:'Coerente|Desorganizado',Humor:'Eutímico|Deprimido|Elevado'},
{Tônus:'Preservado|Reduzido|Aumentado',Dor:'Indolor|Doloroso',Sangue:'Sem sangue visível|Sangue visível'},
{Interação:'Interativo|Pouco interativo',Hidratação:'Hidratado|Desidratado'},
{Reatividade:'Ativo e reativo|Hipoativo',Fontanela:'Normotensa|Abaulada|Deprimida',Sucção:'Presente|Ausente'},
{Bordas:'Regulares|Irregulares',Secreção:'Ausente|Serosa|Purulenta'},
{Sangramento:'Ativo|Ausente',Bordas:'Aproximadas|Afastadas'},
{Deformidade:'Sem deformidade visível|Deformidade visível',Mobilidade:'Preservada|Limitada'},
{Sensibilidade:'Preservada|Reduzida',Motricidade:'Preservada|Reduzida',Perfusão:'Preservada|Reduzida'},
{Dor:'Presente|Ausente',Edema:'Presente|Ausente'}]
const fields=['Queixa principal','HDA','HMP','Comorbidades','Medicações em uso','Alergias','Sinais vitais','Exame físico','Avaliação / hipótese','Condutas','Prescrição','Exames','Orientações']
const names=['Analgesia','Medicação sintomática','Prescrição PEC','Solicitar LABS','Programar reavaliação','Observação','Alta','Atestado','Sinais de alarme','Esclarecer dúvidas','Compreensão referida','Sutura','Cuidados locais','Encaminhar','Transferir','Recusa','Planejar','Curativo','Retirar pontos','Imobilizar','Reavaliar agora']
const textOf=i=>phrases[i]
'use strict'
// Uma única definição para botão, prévia, parâmetros, inserção e auditoria.
const actionStatus = [
 'Prescrita','Prescrita','Prescrita','Solicitada','Planejada','Realizada',
 'Realizada','Realizada','Orientada','Realizada','Referida','Realizada','Orientada',
 'Realizada','Solicitada','Recusada','Planejada','Realizada','Realizada','Realizada','Realizada'
]
function sourceFor(key) {
 if (typeof key==='number') return {source:key,text:textOf(key),label:names[key],status:actionStatus[key]}
 const item=prefs.templates.find(x=>x.id===key)
 return item && {source:key,text:item.text,label:item.name,status:'Personalizada'}
}
const placeholders=text=>[...new Set(Array.from(text.matchAll(/\[([^\[\]\n]+)\]/gu),m=>m[1]))]
function previewAction(key,label){
 const item=sourceFor(key)
 const more=placeholders(item.text)
 const description=item.text+(more.length?'\n\nPreencher • '+more.map(x=>x==='N'?'Número de dias':x).join(', '):'')
 return b((typeof key==='number'?'act:':'insert:')+key,label,'sm phrase','',`data-tip="${esc(description)}" aria-description="${esc(description)}"`)
}
let area=-1,region='',variant=0,category='Frequentes',recent=-1,libPage='Condutas',filter='',pendingAct=null
function resetReview(){area=-1;region='';variant=0;category='Frequentes';filter='';recent=-1;pendingAct=null}
const clean=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),join=(list,sep='\n')=>list.filter(Boolean).join(sep)
const copyB=(k,t='Copiar')=>b('copy:'+k,t,'link sm','copy')
function update(i,v){assertWritable(i);if(d.f[i]!==v){d.edits.push({i,old:d.f[i],at:Date.now()});d.f[i]=v;write(i,v)}}
function composeExam(exam=d.exam){return join(Object.entries(exam).sort(([a],[b])=>orderOf().indexOf(+a)-orderOf().indexOf(+b)).map(([n,r])=>{let s=join(Object.entries(r).map(([where,parts])=>{let row=join(Object.entries(parts).map(([k,v])=>v?(k==='Modelo'||v.toLowerCase().startsWith(k.toLowerCase()+' ')?'':k+': ')+v:''),'. ');return row?(where==='geral'?'':where+' — ')+row:''}),'. ');return s?systems[n].toUpperCase()+': '+s:''}))}
function composeActs(acts=d.acts){return join(acts.map(x=>x.text))}
function reconcile(i,computed){
 if(!d.disputed?.[i])return ''
 return `<div class=hint><b>Texto editado preservado • confira divergências</b><p class=flow>${esc(computed||'Sem seleções estruturadas')}</p>${b('replace:'+i,'Usar somente a composição','sm')}</div>`
}
// Troca somente blocos inalterados. Nunca substituir um trecho livre por semelhança.
function mergeText(text,old,next){
 if(!old)return {text:join([text,next])}
 if(text===old)return {text:next}
 const at=('\n'+text+'\n').split('\n'+old+'\n')
 if(at.length===2)return {text:(at[0]+'\n'+(next?next+'\n':'')+at[1]).slice(1,-1)}
 if(next===old)return {text}
 if(next.startsWith(old+'\n'))return {text:join([text,next.slice(old.length+1)])}
 // Uma alteração externa à linha afetada não impede a edição da linha exata.
 let before=old.split('\n'),after=next?next.split('\n'):[]
 while(before.length&&before[0]===after[0]){before.shift();after.shift()}
 while(before.length&&before.at(-1)===after.at(-1)){before.pop();after.pop()}
 if(before.length&&before.join('\n')!==old)return mergeText(text,before.join('\n'),after.join('\n'))
 return {text,disputed:true}
}
function patch(i,fn,ev){
 const compose=i===7?composeExam:composeActs
 const old=structuredClone(i===7?d.exam:d.acts),before=d.f[i],manual=d.edited[i],prior=d.disputed?.[i]
 fn()
 const next=compose(),v=manual?mergeText(before,compose(old),next):{text:next}
 d.disputed??={}
 d.disputed[i]=Boolean(prior||v.disputed)
 if(v.disputed)toast('Texto manual mantido. Confira a composição antes de copiar.')
 const eventId=uid()
 d.edits.push({i,previous:old,at:Date.now(),before,after:v.text,manual,prior,eventId})
 update(i,v.text)

}
function undo(i){
 const last=d.edits.findLast(x=>x.i===i&&x.previous&&!x.reverted)
 if(!last)return toast('Nenhuma seleção a desfazer.')
 const beforeUndo=i===7?orderedLines(last.before,last.previous,orderOf()):last.before
 const afterUndo=i===7?orderedLines(last.after,d.exam,orderOf()):last.after
 const same=d.f[i]===afterUndo
 const v=same?{text:beforeUndo}:mergeText(d.f[i],afterUndo,beforeUndo)
 if(i===7){d.exam=structuredClone(last.previous);area=-1;recent=-1}
 else d.acts=structuredClone(last.previous)
 last.reverted=true
 d.disputed??={};d.disputed[i]=last.prior||v.disputed
 if(same)d.edited[i]=last.manual

 update(i,v.text);render()
 if(v.disputed)toast('Edição posterior mantida. Confira o texto final.')
}
function normal(i){if(i===14)return [];const data=Object.values(originals)[variant],v=data[aliases[i]]
 return v?[v]:variant>=2?[]:models[i]||[]}
function chooseNormal(i){
 const items=normal(i)
 if(!items.length)return openArea(i)
 const previous=d.exam[i]
 if(previous&&Object.keys(previous).length&&!confirm('Substituir os achados selecionados deste sistema pelo modelo normal?'))return
 area=-1;recent=i
 patch(7,()=>d.exam[i]={geral:{Modelo:join(items,'. ')}},{action:'normal',index:i,component:'Modelo',model:Object.keys(originals)[variant],text:join(items,'. '),modality:'modelo_pessoal'})
 render()
 if(previous)toast('Modelo substituído neste sistema. Você pode desfazer.')
 const row=$('recent')
 if(row){const r=row.getBoundingClientRect();if(r.bottom>innerHeight-82||r.top<70)row.scrollIntoView({block:'center'})}
}
function feedback(i){
 if(i!==recent||!d.exam[i])return ''
 const txt=composeExam({[i]:d.exam[i]})
 return `<div class=recent id=recent><div class=between><b>${esc(systems[i])}</b><div class=row>${b('undoExam','Desfazer','sm','undo')}${d.edited[7]?copyB(7,'Copiar exame editado'):copyB('system'+i)}${ib('drop:'+i,'close','Remover '+systems[i])}</div></div><p>${esc(txt)}</p></div>`
}
function exam(){
 const registered=orderOf().filter(i=>d.exam[i]&&Object.values(d.exam[i]).some(x=>Object.keys(x).length))
 return `<div class=between><div class=row>${registered.map(i=>b('custom:'+i,systems[i],'sm soft')+ib('drop:'+i,'close','Remover '+systems[i])).join('')||'<small>Nenhum sistema selecionado</small>'}</div><label>Modelo de referência<select id=variant>${options(variants,variants[variant])}</select></label></div><div class=sys>${orderOf().map(i=>i===1?`<div class="vitalSlot"><details><summary>Sinais vitais · adicionar medida</summary><div class=row><input id=vital placeholder="Medida, valor e unidade" style="flex:1">${b("vital","Registrar")}</div></details></div>`:`<div class=row><b>${esc(systems[i])}</b>${normal(i).length?b('normal:'+i,'Normal','sm ghost','',`title="${esc(join(normal(i),'. '))}"`):''}${b('custom:'+i,'Personalizar','sm '+(area===i?'on':''))}</div>${feedback(i)}`).join('')}</div>
 ${registered.length?'<div class=docSummary>'+esc(registered.map(n=>systems[n]).join(' · '))+'</div>':''}<div id=editor>${area<0?'':components()}</div>
 ${templateButtons('Exame')}${d.edited[7]?reconcile(7,composeExam()):''}<div class=between><div class=row>${b('undoExam','Desfazer','sm','undo')}${b('trail:7','Ver edições','link')}</div>${copyB(7,'Copiar exame físico')}</div>`}
function components(){
 let where=region||'geral',current=d.exam[area]?.[where]||{}
 return `<section class="trail stack"><div class=between><h3>${systems[area]}</h3>${b('fold','Recolher','sm')}</div>
 <div class=row>${['geral','Direita','Esquerda','Bilateral'].map(x=>b('region:'+x,x,'sm '+(x===where?'on':''))).join('')}${b('local','Outra região','sm')}${Object.keys(d.exam[area]||{}).filter(x=>!['geral','Direita','Esquerda','Bilateral'].includes(x)).map(x=>b('regionIndex:'+Object.keys(d.exam[area]).indexOf(x),x,x===where?'on':'')).join('')}</div>
 ${d.exam[area]?.geral?.Modelo?'<small>Personalizar substitui o modelo completo após confirmação.</small>':''}
 <div class=pair>${Object.entries(libraryFields[area]).map(([k,vs],i)=>['Ruídos adventícios','Esforço','Morfologia'].includes(k)?`<div><b>${k}</b><div class=row>${vs.split('|').map((v,j)=>b('many:'+i+':'+j,v,'sm '+(current[k]?.split(', ').includes(v)?'on':''))).join('')}${b('unset:'+i,'Não avaliado','sm ghost')}</div></div>`:`<label>${k}<select data-comp="${i}">${options(['Não avaliado',...vs.split('|')],current[k])}</select></label>`).join('')}</div><small>${esc(prompts[area])} · ${esc(where)}. O texto é atualizado abaixo.</small></section>`}
function openArea(i){closeBox();recent=-1;area=Number(i);region='';render();$('editor').scrollIntoView({block:'start'})}
function modify(i,value,multi=false){
 const r=region||'geral',k=Object.keys(libraryFields[area])[i],current=d.exam[area]?.[r]?.[k]
 if(multi){let list=current?current.split(', '):[];if(list.includes(value))list=list.filter(x=>x!==value);else list=/^Sem /.test(value)?[value]:[...list.filter(x=>!/^Sem /.test(x)),value];value=list.join(', ')}
 if(value==='Não avaliado')value=''
 if(!value&&!current)return
 if((!value||d.exam[area]?.geral?.Modelo)&&!confirm(value?'Substituir o modelo confirmado deste sistema por achados selecionados?':'Retirar somente este achado da região selecionada?'))return render()
 patch(7,()=>{let x=d.exam[area]??={};if(x.geral)delete x.geral.Modelo
 x[r]??={};if(value)x[r][k]=value;else delete x[r][k]
 if(!Object.keys(x[r]).length)delete x[r]}, {action:value?'option':'clear',index:area,component:k,region:r,option:value||current})
 render()}
const categories={Frequentes:[0,1,2,3,5,4,20,6,8,9,7,17,11],Favoritos:[],Tratamento:[0,1,2],Exames:[3],Reavaliação:[4,20,5,16],Procedimentos:[11,12,17,18,19],Destino:[6,13,14,15],Orientações:[8,9,10],Documentos:[7],Todas:names.map((_,i)=>i)}
function quick(libraryOnly=false){
 const ids=filter?categories.Todas:category==='Favoritos'?prefs.fav:categories[category]
 return ids.filter(i=>clean(names[i]+' '+textOf(i)).includes(clean(filter))).map(i=>libraryOnly?`<div class=item><div class=between><b>${names[i]}</b>${b('fav:'+i,prefs.fav.includes(i)?'★ Favorito':'☆ Favoritar','sm')}</div><p>${esc(textOf(i))}</p></div>`:previewAction(i,(prefs.fav.includes(i)?'★ ':'')+names[i])).join('')||'<small>Nenhum item encontrado.</small>'
}
function shelf(lib=false){return `<div class=row>${Object.keys(categories).map(k=>b('category:'+k,k,category===k?'sm on':'sm ghost')).join('')}</div><input type=search id=search placeholder="Buscar conduta" value="${esc(filter)}"><div class="${lib?'':'row'}" id=suggestions>${quick(lib)}</div>`}
function templateButtons(type){
 const ts=prefs.templates.filter(t=>t.type===type)
 return ts.length?`<div class=row>${ts.map(t=>previewAction(t.id,(d.profile.template===t.id?'★ ':'')+t.name)).join('')}</div>`:''
}
function conduct(){
 return `<div class=between><b>Condutas rápidas</b><small>Passe o mouse ou mantenha o toque para prévia</small></div>
 ${shelf()}${templateButtons('Conduta')}
 <div>${d.acts.map((x,i)=>`<div class="between item"><div class="grow quickLine">${esc(x.text)}</div><div class=row>${x.source===11?b('procedure:'+i,'Detalhar','sm'):''}${b('editAct:'+i,'Editar','sm')}${b('up:'+i,'↑','sm','',i?'aria-label="Subir"':'disabled')}${ib('deleteAct:'+i,'close','Remover')}</div></div>`).join('')}</div>
 ${d.edited[9]?reconcile(9,composeActs()):''}<div class=between>${b('undoAct','Desfazer','sm','undo')}${copyB(9,'Copiar condutas')}</div>`
}
function addAct(item,params={}){
 const {text,source,status}=item
 patch(9,()=>d.acts.push({text,source,status,params,at:Date.now()}))
 render()
}
function act(key){
 const item=sourceFor(key)
 if(!item)return fail('Modelo indisponível.')
 const fields=placeholders(item.text)
 if(!fields.length)return addAct(item)
 pendingAct=item
 modal(item.label,`<p class=flow>${esc(item.text)}</p>${fields.map((k,i)=>`<label>${k==='N'?'Número de dias':esc(k)}<input id="param${i}" required ${k==='N'?'type=number min=1 step=1':''}></label>`).join('')}${b('paramOK','Inserir','primary')}`)
}
function fillParams(){
 const params=Object.create(null)
 for(const [i,k] of placeholders(pendingAct.text).entries()){
   const input=$('param'+i)
   if(!input.checkValidity()||!input.value.trim()||/[\[\]]/.test(input.value))return fail('Preencha os dados indicados antes de inserir.')
   params[k]=input.value.trim()
 }
 const text=pendingAct.text.replace(/\[([^\[\]\n]+)\]/gu,(_,key)=>params[key])
 if(placeholders(text).length)return fail('Há parâmetros pendentes.')
 closeBox();addAct({...pendingAct,text},params);pendingAct=null
}
function editAct(i){
 pendingAct=i
 modal('Editar registro',`<textarea rows=4 id=actText>${esc(d.acts[i].text)}</textarea>${b('saveAct','Salvar','primary')}`)
}
function saveAct(text,extra={}){
 if(!text||placeholders(text).length)return fail('Complete a frase antes de inserir.')
 const prev=d.acts[pendingAct]
 closeBox()
 if(text!==prev.text)patch(9,()=>d.acts[pendingAct]={...prev,...extra,text,status:extra.details?prev.status:'Editada',originalStatus:prev.originalStatus||prev.status})
 render()
}
'use strict'
const initialOrder=()=>systems.map((_,i)=>i)
function validOrder(list){
 return Array.isArray(list)&&list.length===systems.length&&new Set(list).size===systems.length&&list.every(i=>Number.isInteger(i)&&i>=0&&i<systems.length)
}
const preferredOrder=site=>validOrder(site?.examOrder)?site.examOrder.slice():validOrder(prefs.examOrder)?prefs.examOrder.slice():initialOrder()
const orderOf=()=>validOrder(d?.examOrder)?d.examOrder:initialOrder()

// Texto editado é soberano. Movemos somente linhas individuais com identificador inequívoco.
function orderedLines(text,exam,order){
 const lines=text.split('\n')
 const matches=[]
 for(const i of order){
   if(!Object.hasOwn(exam,i))continue
   const prefix=systems[i].toUpperCase()+': '
   const positions=lines.flatMap((line,j)=>line.startsWith(prefix)?[j]:[])
   if(positions.length===1)matches.push(positions[0])
 }
 const output=lines.slice()
 matches.slice().sort((a,b)=>a-b).forEach((dest,j)=>output[dest]=lines[matches[j]])
 return output.join('\n')
}
function organize(scope,id){
 const visit=scope==='visit'
 const site=prefs.sites.find(x=>x.id===(visit?d.profile.siteId:id))
 let order=visit?orderOf().slice():preferredOrder(site)
 const subtitle=visit?'Atendimento atual':site?site.name:'Preferência global'
 modal('Organizar exame físico',`
 <small>${esc(subtitle)} · Arraste pela alça ou use as setas ↑ e ↓. Home e End movem para as extremidades.</small>
 <div class="orderList" role="list" aria-label="Sistemas examináveis"></div>
 <div class=between><button type=button id=resetOrder class="link sm">Restaurar original</button>
 ${scope==='site'?check('inherits','Usar ordem global',!validOrder(site?.examOrder)):''}</div>
 ${visit?`<label>Aplicar em<select id=destination><option value=visit>Apenas nesta consulta</option><option value=global>Consulta e padrão global</option>${site?'<option value=site>Consulta e local · '+esc(site.name)+'</option>':''}</select></label>`:''}
 <div class=between><small id=orderInfo role=status></small><div class=row>${b('close','Cancelar','sm ghost')}<button type=button id=applyOrder class=primary>${visit?'Aplicar':'Salvar ordem'}</button></div></div>`)
 const list=$('dialog').querySelector('.orderList'),inherit=$('inherits'),info=$('orderInfo')
 const show=()=>{
   list.innerHTML=order.map((i,j)=>`<div class=orderRow data-sys="${i}" role=listitem>
    <button class="grip sm ghost" aria-label="Mover ${esc(systems[i])}, posição ${j+1}" type=button>⠿</button>
    <span class=grow>${esc(systems[i])}</span>
    <button type=button class="sm ghost" aria-label="Subir ${esc(systems[i])}" data-step="-1" ${j?'':'disabled'}>↑</button>
    <button type=button class="sm ghost" aria-label="Descer ${esc(systems[i])}" data-step="1" ${j===order.length-1?'disabled':''}>↓</button></div>`).join('')
 }
 const original=order.slice()
 show()
 if(inherit)inherit.onchange=()=>{order=inherit.checked?preferredOrder():original.slice();show()}
 $('resetOrder').onclick=()=>{order=initialOrder();if(inherit)inherit.checked=false;show();list.scrollTop=0;info.textContent='Ordem original selecionada'}
 function move(i,to){
   const from=order.indexOf(i)
   if(from<0||to===from||to<0||to>=order.length)return
   order.splice(to,0,...order.splice(from,1))
   if(inherit)inherit.checked=false
   show()
   list.children[to].querySelector('.grip').focus({preventScroll:true})
   list.children[to].scrollIntoView({block:'nearest'})
   info.textContent=systems[i]+' · '+(to+1)+' de '+order.length
 }
 list.onclick=e=>{
   if(e.target.dataset.step){
     const i=+e.target.closest('.orderRow').dataset.sys
     move(i,order.indexOf(i)+Number(e.target.dataset.step))
   }
 }
 list.onkeydown=e=>{
   const row=e.target.closest('.orderRow')
   if(!row)return
   const i=+row.dataset.sys,n=order.indexOf(i)
   const dest={ArrowUp:n-1,ArrowDown:n+1,Home:0,End:order.length-1}[e.key]
   if(Number.isInteger(dest)){e.preventDefault();move(i,dest)}
 }
 let drag,frame
 function mark(){
   if(!drag)return
   const rect=list.getBoundingClientRect(),y=drag.y
   const step=y<rect.top+25?-9:y>rect.bottom-25?9:0
   if(step)list.scrollTop+=step
   const idx=Math.min(order.length-1,Math.max(0,Math.floor((y-rect.top+list.scrollTop)/list.children[0].getBoundingClientRect().height)))
   list.children[drag.to].classList.remove('to')
   drag.to=idx
   list.children[idx].classList.add('to')
   frame=requestAnimationFrame(mark)
 }
 list.onpointerdown=e=>{
   if(!e.target.closest('.grip')||drag||e.button!==0)return
   const row=e.target.closest('.orderRow'),i=+row.dataset.sys
   drag={id:e.pointerId,i,y:e.clientY,to:order.indexOf(i)}
   list.setPointerCapture(e.pointerId)
   row.classList.add('from');mark()
 }
 list.onpointermove=e=>{if(drag?.id===e.pointerId)drag.y=e.clientY}
 function stop(e){
   if(!drag||e&&e.pointerId!==drag.id)return
   cancelAnimationFrame(frame)
   if(e?.type==='pointerup'){drag.y=e.clientY;mark();cancelAnimationFrame(frame)}
   const {i,to}=drag;drag=null
   list.querySelectorAll('.from,.to').forEach(x=>x.classList.remove('from','to'))
   if(e?.type==='pointerup')move(i,to)
 }
 list.onpointercancel=list.onpointerup=list.onlostpointercapture=stop
 $('dialog').addEventListener('close',()=>stop(),{once:true})
 $('applyOrder').onclick=()=>{
   if(!validScope()||visit&&!withinVisit())return stale()
   if(visit)syncFields()
   const target=visit?$('destination').value:scope
   if(!validOrder(order))return fail('Ordem inválida.')
   if(target!=='visit'){
     const owner=target==='site'?site:prefs
     if(!owner)return fail('Local indisponível.')
     const prior=owner.examOrder
     if(inherit?.checked)delete owner.examOrder
     else owner.examOrder=order.slice()
     try{save()}
     catch{owner.examOrder=prior;return fail('Não foi possível salvar. A preferência anterior foi mantida.')}
   }
   if(visit){
     const old=orderOf()
     d.examOrder=order.slice()
     const text=d.edited[7]?orderedLines(d.f[7],d.exam,order):composeExam()
     d.edits.push({i:7,orderBefore:old,orderAfter:d.examOrder,at:Date.now()})

     update(7,text)
     recent=-1
   }
   const vital=visit?$('vital'):null
   const pending=vital?.value,open=vital?.closest('details').open
   closeBox();render()
   if(vital){$('vital').value=pending;$('vital').closest('details').open=open}
   if(visit)$('sec1').scrollIntoView({block:'start'})
   toast(target==='visit'?'Ordem desta consulta atualizada':'Preferência atualizada')
 }
}
function sites(){return heading('Locais de trabalho','Cada local guarda suas preferências para os próximos atendimentos.',b('profile','Criar local','primary','add'))+`<section class=box>${siteRow()}${prefs.sites.map(siteRow).join('')}</section>`}
function siteRow(x){let id=x?.id||'';return `<div class="item between"><div><b>${esc(x?.name||'Sem local de trabalho')}</b> ${x?.archived?pill('Arquivado'):prefs.site===id?pill('Ativo'):''}<small>${x?esc(x.mode)+' · '+(window.nexaRadarGate.capability("radar")?(x.radar?'Radar ligado':'Radar desligado')+' · ':'')+esc(x.copy):'Escolha o modo ao iniciar'}</small></div><div class=row>${!x?.archived?b('use:'+id,'Selecionar','sm'):''}${x?b('profile:'+id,'Editar','sm')+b('duplicate:'+id,'Duplicar','sm')+b('archive:'+id,x.archived?'Restaurar':'Arquivar','sm')+b('remove:'+id,'Remover','sm danger'):''}</div></div>`}
function profile(x={},dup=false){modal(dup||!x.id?'Criar local':'Editar local',`<label>Nome do local<input id=name maxlength=60 placeholder="Nome escolhido por você" value="${esc((x.name||'')+(dup?' • cópia':''))}"></label><label>Documentação<select id=mode>${options(modes,x.mode||prefs.mode)}</select></label>${window.nexaRadarGate.capability("radar")?check('rad','Radar ao iniciar',x.radar??prefs.radar??gate().preferenceFor()):''}<label>Cópia<select id=copy>${options(copies,x.copy||prefs.copy)}</select></label><label>Modelo pessoal favorito<select id=template><option value="">Nenhum</option>${prefs.templates.map(t=>`<option value="${t.id}" ${x.template===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>${b('saveSite:'+(dup?'':x.id||''),'Salvar e selecionar','primary')}`)}
function libraryPage(){
 return heading('Biblioteca clínica','Textos para revisão e inserção explícita.',b('template','Novo modelo','primary','add'))+`<div class=row>${['Condutas','Exame físico','Meus modelos'].map(k=>b('lib:'+k,k,k===libPage?'on':'')).join('')}</div><div class="box stack">${libPage==='Condutas'?shelf(true):libPage==='Exame físico'?Object.entries(originals).map(([k,v],i)=>`<details><summary>${variants[i]}</summary>${Object.entries(v).map(([a,t])=>`<div class=item><b>${esc(a)}</b><p>${esc(t)}</p></div>`).join('')}</details>`).join('')+`<small>${systems.length} sistemas no catálogo, incluindo medidas no exame direcionado.</small>`:prefs.templates.map(t=>`<div class="item between"><div><b>${esc(t.name)}</b> · ${esc(t.type)}<p class=flow>${esc(t.text)}</p></div><div class=row>${b('template:'+t.id,'Editar','sm')}${b('removeTpl:'+t.id,'Excluir','sm danger')}</div></div>`).join('')||'Crie um modelo pessoal ou conjunto de condutas.'}</div>`}
function action(a,k,j,el){let i=Number(k),x=prefs.sites.find(v=>v.id===k),t=prefs.templates.find(v=>v.id===k)
switch(a){
case 'switch':return modal('Local ativo',`<small>Aplica-se ao próximo atendimento.</small>${b('use:','Sem local de trabalho')}${prefs.sites.filter(v=>!v.archived).map(v=>b('use:'+v.id,v.name+' · '+v.mode,prefs.site===v.id?'on':'')).join('')}${b('profile','Criar local','link','add')}`)
case 'profile':case 'duplicate':return profile(x,a==='duplicate')
case 'use':return use(k)
case 'saveSite':{let name=$('name').value.trim();if(!name||prefs.sites.some(v=>v.id!==k&&v.name.toLowerCase()===name.toLowerCase()))return fail('Informe um nome exclusivo.')
let v={id:k||uid(),name,mode:$('mode').value,copy:$('copy').value,radar:$('rad')?.checked??false,template:$('template').value}
if(x)Object.assign(x,v,{archived:false});else prefs.sites.push(v);return use(v.id)}
case 'archive':case 'remove':if(a==='remove'){if(!confirm('Remover este local? O histórico será mantido.'))return;prefs.sites=prefs.sites.filter(v=>v!==x)}else x.archived=!x.archived;return use(prefs.site===k?'':prefs.site)
 case 'copy':return copy(k)
 case 'customCopy':return modal('Cópia personalizada',`<div class=pair>${visibleFields.map(n=>check('co'+n,fields[n],!!d.f[n])).join('')}</div>${b('copySelected','Copiar seleção','primary')}`)
 case 'copySelected':{const sel=visibleFields.filter(n=>$('co'+n).checked);closeBox();return copy('custom',sel)}
 case 'orderVisit':return organize('visit')
 case 'orderGlobal':return organize('global')
 case 'orderSite':return organize('site',k)
 case 'normal':return chooseNormal(i)
 case 'undoExam':return undo(7)
 case 'custom':return openArea(i)
 case 'drop':if(confirm('Remover as seleções deste sistema?')){patch(7,()=>delete d.exam[i],{action:'clear',index:i});area=-1;render()}return
 case 'fold':area=-1;return render()
 case 'region':region=k;return render()
 case 'regionIndex':region=Object.keys(d.exam[area])[i];return render()
 case 'local':return modal('Região examinada','<input id=location maxlength=55 placeholder="Ex. Quadrante superior direito">'+b('localOK','Selecionar','primary'))
 case 'localOK':{let s=$('location').value.trim().normalize('NFC').toLocaleLowerCase('pt-BR');s=s.charAt(0).toUpperCase()+s.slice(1);if(!s||s in Object.prototype||s==='Geral')return fail('Informe uma região.');region=s;closeBox();return render()}
 case 'many':return modify(i,Object.values(libraryFields[area])[i].split('|')[j],true)
 case 'unset':return modify(i,'')
 case 'vital':{let v=$('vital').value.trim();if(v){patch(7,()=>{let s=d.exam[1]??={};s.geral={Modelo:join([s.geral?.Modelo,v],', ')}},{action:'free',index:1,component:'Modelo',text:join([d.exam[1]?.geral?.Modelo,v],', '),modality:'texto_livre'});render()}return}
 case 'trail':return modal('Edições do exame',d.edits.filter(x=>x.i===i).reverse().slice(0,40).map(x=>`<div class=item>${new Date(x.at).toLocaleTimeString()} · ${esc(x.orderAfter?'Ordem · '+x.orderAfter.map(i=>systems[i]).join(' → '):x.old??JSON.stringify(x.previous))}</div>`).join('')||'Sem edições.')
 case 'replace':if(confirm('Substituir a edição manual pelo texto estruturado? A edição anterior ficará no histórico.')){delete d.edited[i];if(d.disputed)delete d.disputed[i];update(i,i===7?composeExam():composeActs());render()}return
 case 'category':category=k;filter='';return render()
 case 'act':return act(i)
 case 'paramOK':return fillParams()
 case 'procedure':pendingAct=i;return modal('Detalhar procedimento',suture.map((name,n)=>`<label>${name}<input id="detail${n}" value="${esc(d.acts[i].details?.[n])}"></label>`).join('')+b('detailOK','Salvar','primary'))
 case 'detailOK':{
   const details=suture.map((_,n)=>$('detail'+n).value.trim())
   const item=d.acts[pendingAct],base=item.base||item.text
   return saveAct(join([base,...details.map((v,n)=>v?suture[n]+': '+v:'')]),{details,base})
 }
 case 'editAct':return editAct(i)
 case 'saveAct':return saveAct($('actText').value.trim(),{base:null,details:null})
 case 'up':patch(9,()=>d.acts.splice(i-1,0,...d.acts.splice(i,1)));return render()
 case 'deleteAct':patch(9,()=>d.acts.splice(i,1));return render()
 case 'undoAct':return undo(9)
 case 'fav':{let n=Number(k);prefs.fav=prefs.fav.includes(n)?prefs.fav.filter(v=>v!==n):[...prefs.fav,n];break}
 case 'lib':libPage=k;break
 case 'template':return modal('Modelo pessoal',`<label>Nome<input id=tplName value="${esc(t?.name)}" maxlength=65></label><label>Tipo<select id=tplType>${options(['Conduta','Exame'],t?.type)}</select></label><label>Texto ou conjunto<textarea id=tplText rows=5>${esc(t?.text)}</textarea></label><small>Salvo no navegador. Não inclua dados pessoais.</small>${b('saveTpl:'+k,'Salvar modelo','primary')}`)
 case 'saveTpl':{let v={id:k||uid(),name:$('tplName').value.trim(),type:$('tplType').value,text:$('tplText').value.trim()};if(!v.name||!v.text)return fail('Preencha nome e texto.');if(t)Object.assign(t,v);else prefs.templates.push(v);closeBox();libPage='Meus modelos';break}
 case 'removeTpl':if(confirm('Excluir o modelo?'))prefs.templates=prefs.templates.filter(x=>x!==t);break
 case 'close':return closeBox()
 case 'prefs':return preferences()
 case 'go':return k==='site'?modal('Locais de trabalho',sites()):preferences()
 case 'library':libPage='Condutas';category='Frequentes';filter='';return browse()
 case 'templates':libPage='Meus modelos';return browse()
 case 'insert':if(t?.type==='Conduta')return act(k)
   if(t?.type==='Exame'){d.edited[7]=true;update(7,join([d.f[7],t.text]));return render()}
   return
 case 'savePrefs':
   prefs.mode=$('pMode').value;prefs.copy=$('pCopy').value
   if($('pRad'))prefs.radar=$('pRad').checked
   return use(prefs.site)
 case 'quickCopy':return copy('all')
 default:return
 }
 if(a!=='lib')save()
 browse()
}
const modes=['Contínuo','SOAP Rápido'],copies=['Com títulos','Linha única','Sem títulos']
const nativeKeys=['queixa_principal','hda','antecedentes','comorbidades','medicacoes','alergias','sinais_vitais','exame_fisico','hipotese_diagnostica','conduta']
const visibleFields=nativeKeys.map((_,i)=>i)
const uid=()=>crypto.randomUUID()
const account=()=>window.currentProf?.clinical_access?String(window.currentProf.id||''):''
const visit=()=>document.documentElement.dataset.nexaEncounterId||String(window.activeHistoryId||'')
const flow=()=>window.nexaContinuousSoap1811
const gate=()=>window.nexaRadarGate
const active=()=>prefs.sites.find(x=>x.id===prefs.site&&!x.archived)
const defaults=()=>active()||prefs
const siteName=()=>active()?.name||'Sem local de trabalho'
const native=i=>i===9?byId('conductRecordText'):document.querySelector(`.field[data-key="${nativeKeys[i]}"] textarea`)
const doctor=()=>document.body.classList.contains('nexa-doctor-view')
const validScope=()=>!!owner&&account()===owner&&doctor()&&ready
const reviewing=()=>['review','error'].includes(document.body.dataset.nexaClinicalPhase)
const withinVisit=()=>validScope()&&d&&d.id===visit()&&reviewing()
const isDark=()=>['theme','nexaTheme'].some(k=>document.documentElement.dataset[k]==='dark')
let owner='',ready=false,prefs,d,revision=0,writing=false,task=Promise.resolve(),baseline,unavailable=false
const prefKey=id=>'nexa.commercial41.'+id
const aad=id=>({ownerId:id,queue:'commercial41',recordId:'prefs',seq:1})
function blank(){
 return {sites:[],site:'',mode:flow().mode==='soap'?modes[1]:modes[0],copy:copies[0],templates:[],fav:[0,1,2,3,5,7]}
}
function reset(){
 revision++;d=null;resetReview()
 if($('dialog')){closeBox();$('dialog').replaceChildren()}
 for(const id of ['sec1','act41','notice'])if($(id))$(id).replaceChildren()
 if($('phrase-tip'))$('phrase-tip').hidden=true
}
function stale(){reset();toast('O atendimento mudou. Confira o registro atual antes de continuar.');schedule()}
function safePrefs(x){
 return x&&Array.isArray(x.sites)&&Array.isArray(x.templates)&&Array.isArray(x.fav)&&modes.includes(x.mode)&&copies.includes(x.copy)&&
 [...x.sites,...x.templates].every(t=>/^[0-9a-f-]{36}$/.test(t.id)&&typeof t.name==='string')&&
 x.sites.every(s=>modes.includes(s.mode)&&copies.includes(s.copy))&&x.templates.every(t=>typeof t.text==='string')
}
async function load(id){
 reset();owner=id;ready=false;baseline=null;unavailable=false;prefs=blank()
 const gen=revision
 document.body.classList.remove('commercial41')
 if(!id)return
 try{
  baseline=localStorage.getItem(prefKey(id))
  if(baseline){
   const item=await window.nexaLocalSealS93.openJson(aad(id),JSON.parse(baseline))
   if(gen!==revision||account()!==id){if(id===owner){owner='';schedule()}return}
   if(!safePrefs(item))throw Error('PROFILE')
   prefs=item
  }
 }catch{if(gen!==revision){if(id===owner){owner='';schedule()}return}unavailable=true}
 if(gen!==revision||account()!==id||!doctor()){owner='';return}
 ready=true
 if(unavailable)toast('Preferências inacessíveis. A cópia anterior foi preservada.')
 if(baseline&&!unavailable)applyDefaults()
 schedule()
}
function save(){
 if(!validScope()||unavailable)throw Error('PROFILE')
 const id=owner,key=prefKey(id),snapshot=structuredClone(prefs)
 task=task.then(async()=>{
   if(id!==account()||owner!==id)return
   const sealed=JSON.stringify(await window.nexaLocalSealS93.sealJson({...aad(id),value:snapshot}))
   if(id!==account()||owner!==id)return
   if(unavailable||localStorage.getItem(key)!==baseline)throw Error('CONFLICT')
   localStorage.setItem(key,sealed)
   if(localStorage.getItem(key)!==sealed)throw Error('WRITE')
   baseline=sealed;toast('Preferências salvas neste navegador')
 }).catch(()=>{if(id===owner){unavailable=true;toast('Preferências não salvas. Recarregue antes de continuar.')}})
}
function applyDefaults(){
 if(!validScope()||reviewing()||document.body.dataset.r3Phase!=='pre'||window.nexaRadarTransport?.recording?.())return
 if(!baseline&&!active()&&prefs.radar===undefined)return
 flow().setMode(defaults().mode===modes[1]?'soap':'continuous')
 const on=defaults().radar
 if(typeof on==='boolean'&&gate()?.capability('radar')&&gate().isOn()!==on)gate().set(on,{persist:false})
}
function use(id){
 prefs.site=id;save();closeBox();applyDefaults();render()
 if(d)toast('Preferência para as próximas consultas. Atendimento atual preservado.')
}
function preferences(){
 const rad=gate()?.capability('radar')?check('pRad','Radar ao iniciar',prefs.radar??gate().preferenceFor()):''
 modal('Preferências',`<label>Documentação<select id=pMode>${options(modes,prefs.mode)}</select></label>
 <label>Estilo de cópia<select id=pCopy>${options(copies,prefs.copy)}</select></label>${rad}
 <div class=row>${b('savePrefs','Salvar preferências','primary')}${b('go:site','Locais de trabalho')}${b('templates','Meus modelos')}</div>
 <h3>Ordem do exame físico</h3><div class=between>Global ${b('orderGlobal','Organizar','sm')}</div>
 ${prefs.sites.filter(s=>!s.archived).map(s=>`<div class=between><div>${esc(s.name)}<small>${validOrder(s.examOrder)?'Ordem própria':'Herda a ordem global'}</small></div>${b('orderSite:'+s.id,'Organizar','sm')}</div>`).join('')}
 <small>Preferências desta conta neste navegador. Os locais podem ter padrões próprios. Não inclua dados de pacientes.</small>`)
}
function browse(){modal('Biblioteca clínica',libraryPage())}
function syncFields(){
 if(writing||!d)return
 for(const i of visibleFields){
  const text=native(i)?.value||''
  if(d.f[i]!==text){d.f[i]=text;d.edited[i]=true}
 }
}
function assertWritable(i){
 const node=native(i)
 if(!withinVisit()||!node||node.disabled||node.readOnly||node.value!==d.f[i])throw Error('STALE')
}
function write(i,text){
 const node=native(i)
 writing=true
 try{
  node.value=text
  node.dispatchEvent(new Event('input',{bubbles:true}))
  node.dispatchEvent(new Event('change',{bubbles:true}))
 }finally{writing=false}
 syncFields()
}
function formatCopy(text){
 if(!withinVisit())return text
 const style=d.profile.copy
 if(style===copies[1])return text.replace(/\n+/g,' · ')
 if(style===copies[2]){
  // Only known section titles. Never strip prefixes inside a physician's prose.
  const titles=['QP','HDA','QUEIXA PRINCIPAL','HISTÓRIA DA DOENÇA ATUAL','HMP — HISTÓRIA MÓRBIDA PREGRESSA','COMORBIDADES','MEDICAÇÕES EM USO','ALERGIAS','SINAIS VITAIS','EXAME FÍSICO','AVALIAÇÃO / HIPÓTESE','CID CONFIRMADO','CONDUTAS','EXAMES','PRESCRIÇÃO']
  return text.split('\n\n').map(x=>{const title=titles.find(t=>x.startsWith(t+':\n'));return title?x.slice(title.length+2):x}).join('\n\n')
 }
 return text
}
async function copy(k,sel=visibleFields){
 syncFields()
 let text=k==='all'?(flow().mode==='soap'?flow().composeSoap():flow().composeContinuous()):k==='custom'?sel.filter(n=>d.f[n]).map(n=>fields[n].toUpperCase()+':\n'+d.f[n]).join('\n\n'):k.startsWith('system')?composeExam({[+k.slice(6)]:d.exam[+k.slice(6)]}):d.f[k]
 if(!text)return toast('Nenhum texto preenchido.')
 if(placeholders(text).length)return toast('Confira os parâmetros em aberto antes de copiar.')
 const id=d
 try{await navigator.clipboard.writeText(formatCopy(text));if(d===id)toast('Copiado')}
 catch{if(d===id)toast('Cópia não confirmada. Selecione o texto manualmente.')}
}
function render(){
 if(!validScope())return
 for(const root of sheets.values()){
   const button=root.querySelector('[data-a="switch"]')
   if(button)button.textContent=(d?.profile.siteName||siteName())+'  ▾'
 }
 if(!withinVisit())return
 syncFields()
 const search=$('search'),pos=search?.selectionStart,focus=search&&search.getRootNode().activeElement===search
 const pending=$('vital')?.value,opened=$('vital')?.closest('details')?.open
 $('sec1').innerHTML=`<div class=between><b>Exame por sistema</b>${b('orderVisit','Organizar','sm link')}</div>`+exam()
 $('act41').innerHTML=conduct()
 if(pending){$('vital').value=pending;$('vital').closest('details').open=opened}
 if(focus){$('search').focus({preventScroll:true});$('search').setSelectionRange(pos,pos)}
}
function listen(type,fn,...opts){for(const root of sheets.values())root.addEventListener(type,fn,...opts)}
function mount(name,parent,html,before=null){
 const el=document.createElement('div')
 el.id='ce41'+name
 const r=el.attachShadow({mode:'open'})
 r.innerHTML=`<link rel="stylesheet" href="./nexa-commercial-controls.css?v=41a">${html}`
 sheets.set(name,r)
 parent.insertBefore(el,before)
}
function dispatch(e){
 const target=e.target.closest?.('[data-a]')
 if(!target)return
 const [a,k='',j]=target.dataset.a.split(':')
 if(!validScope())return stale()
 const from=target.getRootNode()
 if(['Exam','Acts','Copy'].some(key=>sheets.get(key)===from)&&!withinVisit())return stale()
 if(from===sheets.get('Panel')&&$('dialog').open&&dialogVisit!==visit())return stale()
 try{
  syncFields()
  if(a==='category'&&$('dialog').open){category=k;filter='';return browse()}
  action(a,k,j,target)
 }catch(err){if(err.message==='PROFILE')return fail('Préférences não salvas. Recarregue para verificar.');stale()}
}
let dialogVisit='',frame
function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync()})}
function sync(){
 const id=doctor()?account():''
 if(id!==owner){void load(id);return}
 if(!validScope())return
 if(!document.body.classList.contains('commercial41'))document.body.classList.add('commercial41')
 for(const root of sheets.values())root.host.classList.toggle('dark',isDark())
 if(d&&(d.id!==visit()||!reviewing()))reset()
 if(!d&&reviewing()&&visit()){
  d={id:visit(),profile:{siteName:siteName(),siteId:active()?.id,copy:defaults().copy,template:defaults().template},examOrder:preferredOrder(active()),exam:{},acts:[],edited:{},edits:[],f:[]}
  syncFields();render()
 }else if(!d)render()
 for(const name of ['Exam','Acts','Copy'])sheets.get(name).host.hidden=!withinVisit()
}
function boot(){
 if(!flow()||!byId('nfSide')||!byId('conductRecordText')||!byId('nexaFlowCopyAll')||!byId('examPhysicalBlock')||!gate()){
   const watcher=new MutationObserver(()=>{if(flow()&&byId('nfSide')&&byId('nexaFlowCopyAll')&&gate()){watcher.disconnect();boot()}})
   watcher.observe(document.body,{childList:true,subtree:true});return
 }
 const logo=byId('nfBrand')
 if(logo)logo.innerHTML=brand
 document.querySelector('#nexaDoctorHome .nexa-home-hero')?.insertAdjacentHTML('afterbegin',art())
 for(const [key,selector] of [['mic','[data-go=radar]'],['library','[data-go=summary]'],['history','[data-go=history]'],['prefs','#nfSettings'],['out','#nfLogout']]){
  const btn=byId('nfSide').querySelector(selector)
  if(btn)btn.insertAdjacentHTML('afterbegin',icon(key))
 }
 const top=byId('nfTop')
 if(!top)return
 mount('Panel',document.body,'<div id=app><dialog id=dialog></dialog><div id=notice role=status></div></div>')
 mount('Exam',byId('examPhysicalBlock'),'<div class=stack id=sec1></div>',byId('examPhysicalBlock').querySelector('.field-head')?.nextSibling)
 mount('Acts',byId('conductBlock'),'<div class=stack id=act41></div>',byId('conductBlock').querySelector('.conduct-picker'))
 mount('Copy',byId('nexaFlowCopyAll').parentElement,b('customCopy','Cópia personalizada','sm','library'))
 mount('Top',byId('nfTop'),b('switch','Local','sm','site'),byId('nfThemeToggle'))
 const links=b('go:site','Locais de trabalho','','site')+b('library','Biblioteca clínica','','library')+b('prefs','Preferências','','prefs')
 mount('Links',byId('nfSide'),links,byId('nfSide').querySelector('.nf-sep'))
 const live=byId('nexaFlowLive').querySelector('.nexa-flow-body')
 mount('Mobile',live,`<div class=row>${b('switch','Local','sm','site')}${ib('go:site','site','Locais de trabalho')}${ib('library','library','Biblioteca clínica')}${ib('prefs','prefs','Preferências')}</div>`,live.firstChild)
 for(const [k,root] of sheets)if(['Exam','Acts','Copy'].includes(k))root.host.hidden=true
 tooltips()
 listen('click',dispatch)
 listen('change',e=>{
  if(!withinVisit())return
  syncFields()
  const t=e.target
  if(t.dataset.comp)modify(Number(t.dataset.comp),t.value)
  if(t.id==='variant'){variant=t.selectedIndex;render()}
 })
 listen('input',e=>{
  if(!validScope()||e.target.id!=='search')return
  filter=e.target.value
  const r=e.target.getRootNode()
  r.getElementById('suggestions').innerHTML=quick(r===sheets.get('Panel'))
 })
 document.addEventListener('input',e=>{if(withinVisit()&&!writing&&[native(7),native(9)].includes(e.target))syncFields()})
 window.addEventListener('nexa:consultation-reset',()=>{reset();schedule();setTimeout(applyDefaults,100)})
 window.addEventListener('nexa:commercial-account',()=>{owner='';ready=false;reset();document.body.classList.remove('commercial41');schedule()})
 window.addEventListener('pagehide',()=>{owner='';ready=false;reset();prefs=null})
 window.addEventListener('pageshow',schedule)
 const w=new MutationObserver(schedule)
 w.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-nexa-theme','data-nexa-encounter-id']})
 w.observe(document.body,{attributes:true,attributeFilter:['class','data-r3-phase','data-nexa-clinical-phase']})
 document.addEventListener('click',e=>{if(e.target.closest('#nexaNewCaseBtn'))setTimeout(applyDefaults,100)},true)
 window.nexaCommercial41=Object.freeze({formatCopy})
 schedule()
}

function tooltips(){
;(()=>{
 let active,hold,block,start
 const tip=document.createElement('div')
 tip.setAttribute('role','tooltip');tip.id='phrase-tip';tip.hidden=true
 $('app').appendChild(tip)
 const target=e=>e.target.closest?.('button[data-tip]')
 function hide(){
   clearTimeout(hold)
   active?.removeAttribute('aria-describedby')
   active=null;tip.hidden=true
 }
 function reveal(el,touch=false){
   hide()
   if(!el?.isConnected)return
   active=el
   tip.textContent=el.dataset.tip;tip.hidden=false
   el.setAttribute('aria-describedby',tip.id)
   tip.classList.remove('long');tip.style.maxHeight=''
   const r=el.getBoundingClientRect(),gap=9
   const ceiling=70, floor=innerHeight-76
   const above=r.top-ceiling-gap,below=floor-r.bottom-gap
   const top=above>=tip.offsetHeight||above>=below&&below<tip.offsetHeight
   if(tip.offsetHeight>Math.max(above,below)){
     tip.classList.add('long')
     tip.style.maxHeight=Math.max(90,Math.max(above,below))+'px'
   }else tip.style.maxHeight=''
   tip.style.left=Math.max(10,Math.min(r.left+r.width/2-tip.offsetWidth/2,innerWidth-tip.offsetWidth-10))+'px'
   tip.style.top=Math.max(6,Math.min(innerHeight-tip.offsetHeight-6,top?r.top-tip.offsetHeight-gap:r.bottom+gap))+'px'
   tip.scrollTop=0
 }
 listen('pointerover',e=>{
   let el=target(e)
   if(!start&&!block&&el&&e.pointerType==='mouse'&&el!==active)reveal(el)
 })
 listen('pointerout',e=>{
   if(!start&&!block&&e.pointerType==='mouse'&&active&&target(e)===active&&!active.contains(e.relatedTarget)&&e.relatedTarget!==tip&&!tip.classList.contains('long'))hide()
 })
 listen('focusin',e=>{if(target(e)&&!start)reveal(target(e))})
 listen('focusout',e=>{if(target(e)===active&&!block)hide()})
 listen('keydown',e=>{
   if(e.key==='Escape')hide()
   if(e.key==='Enter'||e.key===' '){block=null;hide()}
   if(active&&tip.classList.contains('long')&&['PageDown','PageUp'].includes(e.key)){
     e.preventDefault();tip.scrollBy(0,(e.key==='PageDown'?1:-1)*tip.clientHeight*.85)
   }
 })
 listen('pointerdown',e=>{
   if(e.target===tip)return
   hide();block=null;start=null
   const el=target(e)
   if(el&&e.pointerType!=='mouse'){
     start={id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,x0:scrollX,y0:scrollY}
     hold=setTimeout(()=>{block=el;reveal(el,true)},400)
   }
 },true)
 listen('pointermove',e=>{
   if(start&&start.id===e.pointerId&&start.type===e.pointerType&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>10)clearTimeout(hold)
   if(active&&e.pointerType==='mouse'&&tip.classList.contains('long')&&e.target!==tip&&target(e)!==active){
     const r=tip.getBoundingClientRect()
     if(e.clientY<r.top-12||e.clientY>r.bottom+12||e.clientX<r.left||e.clientX>r.right)hide()
   }
 })
 for(const event of ['pointerup','pointercancel'])listen(event,e=>{if(start&&start.id===e.pointerId&&start.type===e.pointerType){start=null;clearTimeout(hold)}},true)
 listen('contextmenu',e=>{if(target(e))e.preventDefault()})
 listen('click',e=>{
   if(block&&target(e)===block){e.preventDefault();e.stopImmediatePropagation();return}
   if(e.target!==tip)hide()
 },true)
 window.addEventListener('scroll',()=>{
   // Uma rolagem já concluída pode notificar após o pointerdown.
   if(active||start&&(start.y0!==scrollY||start.x0!==scrollX))hide()
 })
 window.addEventListener('resize',()=>{if(active)hide()})
 new MutationObserver(()=>{if(active&&!active.isConnected)hide()}).observe($('app'),{subtree:true,childList:true})
})()

}
boot()
})()
