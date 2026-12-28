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
const closeBox=()=>{const lesson=$('licaoDia');if(lesson)lesson.value='';$('dialog').close()}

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
    "ORIENTO RETORNO IMEDIATO EM CASO DE [SINAIS DE ALARME] OU PIORA CLÍNICA, E REAVALIAÇÃO [PRAZO].",
    "ESCLAREÇO AS DÚVIDAS APRESENTADAS.",
    "ESCLAREÇO DÚVIDAS. PACIENTE REFERE COMPREENSÃO E CONCORDÂNCIA COM A CONDUTA PROPOSTA.",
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
const phrases=library.phrases.concat(extras,'REAVALIO PACIENTE APÓS MEDICAÇÃO.','ORIENTO HIPÓTESE DIAGNÓSTICA, TRATAMENTO, USO DAS MEDICAÇÕES E EVOLUÇÃO ESPERADA.')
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
const names=['Analgesia','Medicação sintomática','Prescrição PEC','Solicitar LABS','Programar reavaliação','Observação','Alta','Atestado','Sinais de alarme','Esclarecer dúvidas','Compreensão referida','Sutura','Cuidados locais','Encaminhar','Transferir','Recusa','Planejar','Curativo','Retirar pontos','Imobilizar','Reavaliar agora','Orientação de alta']
// Textos e nomes que o médico editou em Preferências valem no lugar dos originais.
const textOf=i=>prefs?.condutas?.[i]?.t||phrases[i]
const nameOf=i=>prefs?.condutas?.[i]?.n||names[i]
const COMBO=[21,8,10]   // orientação, sinais de alarme com campo, dúvidas e compreensão (texto aprovado pelo proprietário, 27/12/2026)
const comboItens=()=>(Array.isArray(prefs?.combo)&&prefs.combo.length?prefs.combo:COMBO).filter(k=>sourceFor(k))
'use strict'
// Uma única definição para botão, prévia, parâmetros, inserção e auditoria.
const actionStatus = [
 'Prescrita','Prescrita','Prescrita','Solicitada','Planejada','Realizada',
 'Realizada','Realizada','Orientada','Realizada','Referida','Realizada','Orientada',
 'Realizada','Solicitada','Recusada','Planejada','Realizada','Realizada','Realizada','Realizada','Orientada'
]
function sourceFor(key) {
 if (typeof key==='number') return {source:key,text:textOf(key),label:nameOf(key),status:actionStatus[key]}
 const item=prefs.templates.find(x=>x.id===key)
 return item && {source:key,text:item.text,label:item.name,status:'Personalizada'}
}
const placeholders=text=>[...new Set(Array.from(text.matchAll(/\[([^\[\]\n]+)\]/gu),m=>m[1]))]
function previewAction(key,label){
 const item=sourceFor(key)
 const more=placeholders(item.text)
 const description=cs(item.text)+(more.length?'\n\nPreencher • '+more.map(x=>x==='N'?'Número de dias':x).join(', '):'')
 return b((typeof key==='number'?'act:':'insert:')+key,label,'sm phrase','',`data-tip="${esc(description)}" aria-description="${esc(description)}"`)
}
let area=-1,region='',variant=0,category='Frequentes',recent=-1,exBusca='',maisAberto=false,dxBusca='',dxAchados=[],libPage='Condutas',filter='',pendingAct=null
const perfilVariante=()=>{try{return window.nexaRadarGuiado?.variante?.()??0}catch{return 0}}   // sexo e idade marcados no Radar escolhem o modelo de exame; o médico pode trocar
function resetReview(){area=-1;region='';variant=perfilVariante();category='Frequentes';filter='';recent=-1;pendingAct=null;exBusca='';maisAberto=false;dxBusca='';dxAchados=[]}
const clean=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),join=(list,sep='\n')=>list.filter(Boolean).join(sep)
const copyB=(k,t='Copiar')=>b('copy:'+k,t,'link sm','copy')
// ───────── Capitalização da documentação (CAIXA ALTA por padrão ou convencional) ─────────
const capsList=['upper','normal'],capsLabel={upper:'CAIXA ALTA',normal:'Capitalização convencional'}
const capsOptions=sel=>capsList.map(k=>`<option value="${k}" ${k===sel?'selected':''}>${capsLabel[k]}</option>`).join('')
const capsPref=()=>(active()?.caps&&capsList.includes(active().caps)?active().caps:capsList.includes(prefs?.caps)?prefs.caps:'upper')
const capsNow=()=>d?.profile?.caps||capsPref()
// Siglas médicas (mantidas em maiúsculas na capitalização convencional) e unidades sensíveis à caixa.
const ACR=new Set('HAS DM DPOC IAM AVC ITU AINE IECA BRA DRGE GECA VO EV IM SC SOS BEG REG MEG LOTE MVUA RA RCR BNF TEC RHA DB FID FIE MMII MMSS HDA HMP PA FC FR CID PEC ECG RX TC USG UPA PS TCE IOT SNG SVD IV AAS IC TEP LABS EPF EAS PCR TGO TGP CPK HIV HCV HBV COVID LCR SRAG ICC FA TV TSV PNM RM EDA ECO'.split(' '))
const UNITS={mg:'mg',mcg:'mcg','µg':'µg','μg':'µg',kg:'kg',ml:'mL',mmhg:'mmHg',bpm:'bpm',irpm:'irpm',rpm:'rpm',meq:'mEq',mmol:'mmol',kcal:'kcal',cm:'cm',mm:'mm',dl:'dL',g:'g',l:'L',h:'h',min:'min',ui:'UI',m2:'m²'}
const unitRe=/(\d(?:[.,]\d+)?\s?)(MG|MCG|[ΜµμΜ]G|KG|ML|MMHG|BPM|IRPM|RPM|MEQ|MMOL|KCAL|CM|MM|DL|G|L|H|MIN)(?![A-Za-zÀ-ÿ0-9])((?:\/(?:ML|DL|L|H|MIN|KG|M2))?)/giu
const unitFix=t=>t.replace(unitRe,(_,n,u,r)=>n+(UNITS[u.toLowerCase()]||u)+(r?'/'+(UNITS[r.slice(1).toLowerCase()]||r.slice(1)):''))
function cs(text,mode=capsNow()){
 const t=String(text??'');if(!t)return t
 if(mode==='upper')return unitFix(t.toLocaleUpperCase('pt-BR'))
 // Convencional: baixa só palavras inteiramente em caixa alta que não sejam siglas, números ou códigos; depois capitaliza início de frase.
 const low=unitFix(t).replace(/[A-Za-zÀ-ÿµμ0-9][A-Za-zÀ-ÿµμ0-9'’\-]*/gu,w=>{
   if(/\d/.test(w)||w!==w.toLocaleUpperCase('pt-BR')||(w.length>1&&ACR.has(w.replace(/-/g,''))))return w
   return w.toLocaleLowerCase('pt-BR')})
 return low.replace(/(^|[.!?]\s+|\n\s*)([a-zà-ÿ])/gu,(_,a,c)=>a+c.toLocaleUpperCase('pt-BR'))
}
const upperNow=()=>capsNow()==='upper'
// Texto digitado ou ditado nos campos nativos segue a preferência (só em caixa alta; na convencional o texto do médico é preservado).
function normalizeNative(){
 if(!withinVisit()||!upperNow())return
 for(const i of visibleFields){const n=native(i);if(!n||n.disabled||n.readOnly)continue;const v=cs(n.value);if(v!==n.value){writing=true;try{n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}))}finally{writing=false}}}
 syncFields()
}
function update(i,v){v=cs(v);assertWritable(i);if(d.f[i]!==v){const before=d.f[i];d.edits.push({i,old:before,at:Date.now()});d.f[i]=v;write(i,v);try{window.nexaFecharDia?.edited(nativeKeys[i],before,v)}catch{}}}
function composeExam(exam=d.exam){return cs(composeExamRaw(exam))}
function composeExamRaw(exam=d.exam){return join(Object.entries(exam).sort(([a],[b])=>orderOf().indexOf(+a)-orderOf().indexOf(+b)).map(([n,r])=>{let s=join(Object.entries(r).map(([where,parts])=>{let row=join(Object.entries(parts).map(([k,v])=>v?(k==='Modelo'||v.toLowerCase().startsWith(k.toLowerCase()+' ')?'':k+': ')+v:''),'. ');return row?(where==='geral'?'':where+' — ')+row:''}),'. ');return s?systems[n].toUpperCase()+': '+s:''}))}
function composeActs(acts=d.acts){return join(acts.map(x=>cs(x.text)))}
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
const PREFIXO=/^(?:Neuro|AR|ACV|AC|Abd|MMII|Oroscopia|Otoscopia|Exame oftalmológico|Exame do estado mental|Pele): /
function normalPadrao(i,v=variant){const t=Object.values(originals)[v]?.[aliases[i]]
 return i===14?'':t?t.replace(PREFIXO,''):v>=2?'':join(models[i]||[],'. ')}
const normalDe=(i,v=variant)=>prefs?.exames?.[v]?.[i]||normalPadrao(i,v)
const normal=i=>[normalDe(i)].filter(Boolean)
function chooseNormal(i){
 const items=normal(i)
 if(!items.length)return openArea(i)
 const previous=d.exam[i],texto=join(items,'. ')
 if(previous?.geral?.Modelo===texto&&Object.keys(previous).length===1){exBusca='';return render()}
 if(previous&&Object.keys(previous).length&&!confirm('Substituir os achados selecionados deste sistema pelo modelo normal?'))return
 area=-1;recent=i;exBusca=''
 patch(7,()=>d.exam[i]={geral:{Modelo:texto}},{action:'normal',index:i,component:'Modelo',model:Object.keys(originals)[variant],text:texto,modality:'modelo_pessoal'})
 render()
 if(previous)toast('Modelo substituído neste sistema. Você pode desfazer.')
}
// Começo de palavra que lembra cada sistema na busca do exame.
const LEMBRA=['est ger geral ectoscopia beg reg meg lote corado hidratado','sinais vitais pressao temperatura saturacao','resp pulm pulmao pulmonar torax ausculta ar mv mvua','card cardiaco cardiologico cardiovascular coracao acv cv rcr bulhas sopro','neuro neurologico glasgow pupilas meningeo','abd abdome abdominal barriga rha','ext extremidades perfusao pulsos edema','mmii membros inferiores pernas panturrilhas tvp','oro oroscopia garganta boca orofaringe amigdalas tonsilas','oto otoscopia ouvido timpano','oft oftalmologico olhos ocular conjuntiva','derm dermatologico pele lesao','osteo osteomuscular musculo musculoesqueletico articular articulacao ortopedico coluna','estado mental psiquico psiquiatrico humor','toque retal reto anal prostata','ped pediatrico crianca infantil','lactente bebe fontanela','feridas ulcera curativo','laceracoes corte sutura','trauma queda fratura','neurovascular avaliacao distal','direcionados exames especial']
const lembra=(texto,busca)=>{const ps=clean(texto).split(/[^a-z0-9]+/);return clean(busca).split(/[^a-z0-9]+/).filter(Boolean).every(t=>ps.some(p=>p.startsWith(t)))}
const achaExame=()=>orderOf().filter(i=>i!==1&&lembra(systems[i]+' '+LEMBRA[i],exBusca))
const achaModelo=()=>prefs.templates.filter(t=>t.type==='Exame'&&lembra(t.name,exBusca))
// O que está escrito no campo é o que vale: a linha mostra o texto do prontuário.
function linhaDe(i){
 if(!d.exam[i])return ''
 const prefixo=systems[i].toUpperCase()+': ',l=String(d.f[7]||'').split('\n').find(x=>x.toUpperCase().startsWith(prefixo))
 return (l||composeExam({[i]:d.exam[i]})).slice(l||composeExam({[i]:d.exam[i]})?prefixo.length:0)
}
function linhaExame(i){
 const txt=linhaDe(i),tem=!!txt
 return `<div class="exRow${tem?' tem':''}" data-exrow="${i}"><b>${esc(systems[i])}</b><span class=exTxt title="${esc(txt)}">${esc(txt)}</span><div class=exBt>${normalDe(i)?b('normal:'+i,'Normal','sm '+(tem?'soft':''),'',`title="${esc(cs(normalDe(i)))}"`):''}${b('custom:'+i,'Alterar','sm '+(area===i?'on':'ghost'))}<span class="${tem?'':'vazio'}">${ib('drop:'+i,'close','Remover '+systems[i])}</span></div></div>${area===i?`<div id=editor>${components()}</div>`:''}`
}
function listaExame(){
 if(exBusca.trim()){
  const l=achaExame(),m=achaModelo()
  return (l.map(linhaExame).join('')+m.map(t=>`<div class=exRow><b>${esc(t.name)}</b><span class=exTxt>${esc(cs(t.text))}</span><div class=exBt>${b('insert:'+t.id,'Inserir','sm')}</div></div>`).join(''))||'<small>Nenhum exame encontrado.</small>'
 }
 const o=orderOf().filter(i=>i!==1),perto=o.slice(0,9),resto=o.slice(9),aberto=maisAberto||resto.some(i=>d.exam[i]||i===area)
 return perto.map(linhaExame).join('')+`<details id=maisSis ${aberto?'open':''}><summary>Mais sistemas (${resto.length})</summary>${resto.map(linhaExame).join('')}</details>`
}
function exam(){
 return `<div class=exTopo><input type=search id=examSearch autocomplete=off placeholder="Buscar exame: est, card, pulm, abd… Enter marca o primeiro como normal" aria-label="Buscar exame físico" value="${esc(exBusca)}"><select id=variant aria-label="Modelo de referência">${options(variants,variants[variant])}</select></div>
 <label class=exVit><b>Sinais vitais</b><input id=vital autocomplete=off placeholder="Não aferidos" value="${esc(d.f[6]||'')}"></label>
 <div class=sys id=exLista>${listaExame()}</div>
 ${templateButtons('Exame')}${d.edited[7]?reconcile(7,composeExam()):''}<div class=between><div class=row>${b('undoExam','Desfazer','sm','undo')}${b('trail:7','Ver edições','link')}</div>${copyB(7,'Copiar vitais e exame')}</div>`}
function components(){
 let where=region||'geral',current=d.exam[area]?.[where]||{}
 return `<section class="trail stack"><div class=between><h3>${systems[area]}</h3>${b('fold','Recolher','sm')}</div>
 <div class=row>${['geral','Direita','Esquerda','Bilateral'].map(x=>b('region:'+x,x,'sm '+(x===where?'on':''))).join('')}${b('local','Outra região','sm')}${Object.keys(d.exam[area]||{}).filter(x=>!['geral','Direita','Esquerda','Bilateral'].includes(x)).map(x=>b('regionIndex:'+Object.keys(d.exam[area]).indexOf(x),x,x===where?'on':'')).join('')}</div>
 ${where==='geral'?`<label>Texto deste sistema<textarea rows=2 data-extexto="${area}" placeholder="Escreva o achado ou use as opções abaixo">${esc(linhaDe(area)||'')}</textarea></label>`:''}${d.exam[area]?.geral?.Modelo?'<small>Edite as palavras acima. As opções abaixo substituem o modelo completo, após confirmação.</small>':''}
 <div class=pair>${Object.entries(libraryFields[area]).map(([k,vs],i)=>['Ruídos adventícios','Esforço','Morfologia'].includes(k)?`<div><b>${k}</b><div class=row>${vs.split('|').map((v,j)=>b('many:'+i+':'+j,v,'sm '+(current[k]?.split(', ').includes(v)?'on':''))).join('')}${b('unset:'+i,'Não avaliado','sm ghost')}</div></div>`:`<label>${k}<select data-comp="${i}">${options(['Não avaliado',...vs.split('|')],current[k])}</select></label>`).join('')}</div><small>${esc(prompts[area])} · ${esc(where)}. O texto é atualizado abaixo.</small></section>`}
function openArea(i){closeBox();recent=-1;area=Number(i);region='';render()}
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
const categories={Frequentes:[7,2,6,1,0,3,5,4,20,21,8,10,9,11,17],Favoritos:[],Tratamento:[0,1,2],Exames:[3],Reavaliação:[4,20,5,16],Procedimentos:[11,12,17,18,19],Destino:[6,13,14,15],Orientações:[8,9,10],Documentos:[7],Todas:names.map((_,i)=>i)}
const ordemActs=()=>{const o=prefs?.ordemCondutas;return Array.isArray(o)&&new Set(o).size===names.length&&o.every(i=>Number.isInteger(i)&&i>=0&&i<names.length)?o:null}
const naOrdem=l=>{const o=ordemActs();return o?l.slice().sort((a,b)=>o.indexOf(a)-o.indexOf(b)):l}
function quick(libraryOnly=false){
 const ids=naOrdem(filter?categories.Todas:category==='Favoritos'?prefs.fav:categories[category])
 return ids.filter(i=>clean(nameOf(i)+' '+textOf(i)).includes(clean(filter))).map(i=>libraryOnly?`<div class=item><div class=between><b>${esc(nameOf(i))}</b>${b('fav:'+i,prefs.fav.includes(i)?'★ Favorito':'☆ Favoritar','sm')}</div><p>${esc(textOf(i))}</p></div>`:previewAction(i,nameOf(i))).join('')||'<small>Nenhum item encontrado.</small>'
}
function shelf(lib=false){return `<div class=row>${Object.keys(categories).map(k=>b('category:'+k,k,category===k?'sm on':'sm ghost')).join('')}</div><input type=search id=search placeholder="Buscar conduta" value="${esc(filter)}"><div class="${lib?'':'row'}" id=suggestions>${quick(lib)}</div>`}
const textoDe=k=>sourceFor(k)?.text||''
function templateButtons(type){
 const ts=prefs.templates.filter(t=>t.type===type)
 return ts.length?`<div class=row>${ts.map(t=>previewAction(t.id,(d.profile.template===t.id?'★ ':'')+t.name)).join('')}</div>`:''
}
// Entra só o que ainda não está no plano: nada sai repetido.
// Frase com campo conta como presente quando o começo dela já está numa linha do plano.
const jaTem=t=>{const ls=String(d.f[9]||'').split('\n').map(clean),x=clean(cs(t)),c=x.split('[')[0].trim();return x.includes('[')?c.length>11&&ls.some(l=>l.startsWith(c)):ls.includes(x)}
const CAMPOS=['SINAIS DE ALARME','PRAZO'],soCampos=t=>{const f=placeholders(t);return f.length>0&&f.every(k=>CAMPOS.includes(k))}
const entra=l=>{patch(9,()=>d.acts.push(...l.map(({text,source,status,params})=>({text,source,status,params:params||{},at:Date.now()}))));render()}
function combo(){
 syncFields()
 const faltam=comboItens().map(sourceFor).filter(x=>!jaTem(x.text))
 if(!faltam.length)return toast('O combo de alta já está no plano.')
 if(faltam.some(x=>soCampos(x.text)))return abreAlarme(faltam.filter(x=>!placeholders(x.text).length||soCampos(x.text)))
 const prontos=faltam.filter(x=>!placeholders(x.text).length)
 if(prontos.length)entra(prontos)
 const resta=faltam.find(x=>placeholders(x.text).length);if(resta)act(resta.source)
}
// ── Sinais de alarme: lista da fonte para o diagnóstico que o médico definiu, para o CID ou para o sistema; só entram depois que o médico confere e toca em Inserir.
let alarme=null
// O prazo vem da patologia, já escrito num campo que o médico pode apagar e reescrever (pedido do proprietário, 27/12/2026).
const PRAZOS={'48h':'SE NÃO HOUVER MELHORA EM 48 HORAS','72h':'SE NÃO HOUVER MELHORA EM 72 HORAS','7d':'SE NÃO HOUVER MELHORA EM 7 DIAS',dengue:'NO DIA EM QUE A FEBRE BAIXAR OU, SE NÃO BAIXAR, NO 5º DIA DA DOENÇA'},PRAZO0='EM CASO DE PERSISTÊNCIA DOS SINTOMAS'
// Trecho no meio da frase, na caixa escolhida pelo médico (sem maiúscula inicial na convencional).
const cx=t=>{const x=cs(t);return capsNow()==='upper'||!/^\p{Lu}\p{Ll}/u.test(x)?x:x[0].toLocaleLowerCase('pt-BR')+x.slice(1)}
const Al=()=>window.NexaAlarmesAlta
const perfilRadar=()=>{try{return window.nexaRadarGuiado?.ativo?.()&&window.nexaRadarGuiado.estado().perfil||{}}catch{return {}}}
const partesAl=t=>String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)
const chaveAl=l=>l.map(x=>x.cid||x.sistema||x.nome).join('+')
function usaBase(base,de){
 const k=chaveAl(base),meu=k&&prefs.alarmes?.[k]
 const op=base.length&&base[0].sistema?Al()?.lista(base[0].sistema)||[]:Al()?.sinais(base,perfilRadar())||[]
 Object.assign(alarme,{base,de,opcoes:[...new Set([...op,...partesAl(meu)].map(cx))],texto:(meu?partesAl(meu):op).map(cx).join(', '),meu:!!meu,busca:'',achados:[]})
 if(!alarme.prazoMeu)alarme.prazo=cx(PRAZOS[Al()?.prazo(base)]||PRAZO0)
}
function abreAlarme(itens){
 alarme={itens,prazo:cx(PRAZO0),id:d}
 const meus=dx().map(x=>x.cid?x:{...x,id:(window.NexaModoConsulta?.SINT||[]).find(s=>clean(s.nome)===semDuvida(x.nome))?.id});usaBase(meus,meus.length?'da sua avaliação':'')
 if(!alarme.opcoes.length)usaBase([],'')
 modal('Sinais de alarme',`<div id=alarmeBox class=stack>${alarmeHtml()}</div>`);$('alarmeOK')?.focus({preventScroll:true})
}
function alarmeHtml(){
 const A=alarme,tem=new Set(partesAl(A.texto).map(clean)),nome=A.base.map(x=>x.nome+(x.cid?' · '+x.cid:'')).join(' + ')
 return `<div class=between><span>${nome?`Para <b>${esc(nome)}</b> <small>(${esc(A.meu?'seu texto salvo':A.de)})</small>`:'<b>Sem hipótese definida.</b> <small>Escolha um CID ou um sistema, ou deixe genérico.</small>'}</span></div>
 ${A.opcoes.length?`<div class=row id=alarmeOps>${A.opcoes.map((x,n)=>b('alTroca:'+n,x,'sm '+(tem.has(clean(x))?'on':'ghost'),'',`aria-pressed="${tem.has(clean(x))}"`)).join('')}</div>`:''}
 ${nome&&!A.meu?`<small id=alarmeFonte>${fonteAl(A.base)}</small>`:''}<label>Sinais de alarme<textarea id=alarmeTxt rows=3 placeholder="${esc(cx('Vazio entra como: sinais de alarme'))}">${esc(A.texto)}</textarea></label>
 <label>Reavaliação<input id=alarmePrazo autocomplete=off value="${esc(A.prazo)}"></label>
 <details ${nome?'':'open'}><summary>${nome?'Trocar CID ou sistema':'Escolher CID ou sistema'}</summary><div class=stack><input type=search id=alarmeCid autocomplete=off placeholder="Buscar CID ou diagnóstico" aria-label="Buscar CID ou diagnóstico" value="${esc(A.busca)}"><div class=row id=alarmeAchados></div><div class=row>${(Al()?.SISTEMAS||[]).map(([n],i)=>b('alSistema:'+i,n,'sm')).join('')}</div></div></details>
 <div class=between><div class=row>${b('alGenerico','Deixar genérico','link')}${A.base.length?`<label class=row><input type=checkbox id=alarmeSalva>Guardar este texto para ${esc(A.base.map(x=>x.nome).join(' + '))}</label>`:''}</div><button type=button class=primary id=alarmeOK data-a="alOK">Inserir</button></div>`
}
const fonteAl=base=>{const a=Al(),l=a?.fontesDe?.(base)||[];return l.length?'Fonte: '+l.map(f=>`<a href="${esc(f[1])}" target=_blank rel="noopener noreferrer">${esc(f[0])}</a>`).join('; '):'Lista ainda sem fonte oficial localizada. Confira antes de inserir.'}
const leAlarme=()=>{if($('alarmeTxt'))alarme.texto=$('alarmeTxt').value;const x=$('alarmePrazo')?.value.trim();if(x!==undefined&&x!==alarme.prazo){alarme.prazo=x;alarme.prazoMeu=true}}
const pintaAlarme=()=>{const s=$('alarmeSalva')?.checked;$('alarmeBox').innerHTML=alarmeHtml();if(s&&$('alarmeSalva'))$('alarmeSalva').checked=true}
function confirmaAlarme(){
 if(!alarme||alarme.id!==d)return stale()
 leAlarme()
 if(/[\[\]]/.test(alarme.texto+alarme.prazo))return fail('Tire os colchetes do texto.')
 const lista=partesAl(alarme.texto),k=chaveAl(alarme.base)
 if($('alarmeSalva')?.checked&&k&&lista.length){prefs.alarmes={...(prefs.alarmes||{}),[k]:lista.join(', ').slice(0,600)};save()}
 const v={'SINAIS DE ALARME':lista.join(', ')||'SINAIS DE ALARME',PRAZO:alarme.prazo.replace(/[.\s]+$/,'')||PRAZO0}
 const itens=alarme.itens.map(x=>soCampos(x.text)?{...x,text:x.text.replace(/\[([^\[\]\n]+)\]/gu,(_,c)=>v[c]),params:{...v,base:k||'generico'}}:x)
 alarme=null;closeBox();entra(itens)
}

function conduct(){
 return `<div class=comboBar>${b('combo','Combo de alta','primary','check',`data-tip="${esc(comboItens().map(k=>cs(textoDe(k))).join('\n'))}"`)}<small>${esc(comboItens().map(k=>sourceFor(k).label).join(' + '))}</small></div>
 ${shelf()}${templateButtons('Conduta')}
 <div>${d.acts.map((x,i)=>`<div class="between item"><div class="grow quickLine">${esc(cs(x.text))}</div><div class=row>${x.source===11?b('procedure:'+i,'Detalhar','sm'):''}${b('editAct:'+i,'Editar','sm')}${b('up:'+i,'↑','sm','',i?'aria-label="Subir"':'disabled')}${ib('deleteAct:'+i,'close','Remover')}</div></div>`).join('')}</div>
 ${d.edited[9]?reconcile(9,composeActs()):''}${fraseIA()?`<small id=fraseIA>Entra no fim da cópia do plano: “${esc(cs(fraseIA()))}”</small>`:''}<div class=between>${b('undoAct','Desfazer','sm','undo')}${copyB(9,'Copiar condutas')}</div>`
}
function addAct(item,params={}){
 const {text,source,status}=item
 if(jaTem(text))return toast('Essa conduta já está no plano.')
 patch(9,()=>d.acts.push({text,source,status,params,at:Date.now()}))
 render()
}
function act(key){
 const item=sourceFor(key)
 if(!item)return fail('Modelo indisponível.')
 const fields=placeholders(item.text)
 if(!fields.length)return addAct(item)
 if(jaTem(item.text)&&soCampos(item.text))return toast('Essa conduta já está no plano.')
 if(soCampos(item.text))return abreAlarme([item])
 pendingAct=item
 modal(item.label,`<p class=flow>${esc(cs(item.text))}</p>${fields.length===1&&fields[0]==='N'?`<div class=row>${[1,2,3,5,7,10,14].map(n=>b('dias:'+n,n===1?'1 dia':n+' dias')).join('')}</div>`:''}${fields.map((k,i)=>`<label>${k==='N'?(fields.length===1?'Outro número de dias':'Número de dias'):esc(k)}<input id="param${i}" required ${k==='N'?'type=number min=1 step=1':''}></label>`).join('')}${b('paramOK','Inserir','primary')}`)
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
// Ordem do proprietário (27/12/2026): geral, neurológico, cardíaco, pulmonar, abdominal, extremidades.
const initialOrder=()=>[0,1,4,3,2,...systems.map((_,i)=>i).slice(5)]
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
   closeBox();render()
   if(visit)$('sec1').scrollIntoView({block:'start'})
   toast(target==='visit'?'Ordem desta consulta atualizada':'Preferência atualizada')
 }
}
// ───────── Avaliação: um diagnóstico principal e quantos complementares o médico quiser ─────────
// Só entra o que o médico disse na consulta, toca ou digita (modo consulta, 27/12/2026): o NEXA não sugere diagnóstico.
const DX={avc:'AVC',toracica:'Dor torácica',alergia:'Reação alérgica',convulsao:'Crise convulsiva',dispneia:'Dispneia',tce:'TCE',cefaleia:'Cefaleia',febreinf:'Febre',dengue:'Suspeita de dengue',gripal:'IVAS',geca:'GECA',dorabd:'Dor abdominal',lombar:'Lombalgia',colica:'Cólica renal',itu:'ITU',garganta:'Faringite aguda',ouvido:'Otalgia',tontura:'Tontura',pa:'HAS',membro:'Dor em membro',pele:'Celulite',olho:'Queixa ocular',sangramento:'Sangramento uterino anormal',mental:'Ansiedade',malestar:'Mal-estar e fadiga',palpita:'Palpitações',hemdig:'Hemorragia digestiva',ictericia:'Icterícia',azia:'Dispepsia',vomitos:'Náuseas e vômitos',constip:'Constipação',glicemia:'Hiperglicemia',corrimento:'Corrimento vaginal',ist:'IST',testiculo:'Dor testicular',articular:'Monoartrite',cervical:'Cervicalgia',epistaxe:'Epistaxe',sinusite:'Sinusite aguda',lesaopele:'Lesão de pele',intox:'Intoxicação',peconhento:'Acidente por animal peçonhento',agitacao:'Agitação',exposicao:'Exposição a doença transmissível',febread:'Febre',gestante:'Gestação',queimadura:'Queimadura',dente:'Odontalgia'}
const ponte=()=>window.nexaClinicalBridge18101
const dx=()=>{try{return ponte()?.diagnosticos?.()||[]}catch{return []}}
const guardaDx=l=>{ponte()?.setDiagnosticos?.(l);const c=byId('physicianCid');if(c)c.value=l[0]?.cid||''}
const textoDx=l=>cs(join(l.map(x=>x.nome)))
// Botões fixos do médico: sempre a mesma lista dele, em qualquer paciente. Nunca muda pelo que foi dito ou respondido.
const DXPADRAO=[['IVAS','J06.9','gripal'],['Gastroenterite aguda','A09','geca'],['Cefaleia','R51','cefaleia'],['Lombalgia','M54.5','lombar'],['ITU','N39.0','itu'],['Faringite aguda','J02.9','garganta'],['Dor abdominal','R10.4','dorabd'],['HAS','I10','pa']].map(([nome,cid,id])=>({nome,cid,id}))
const meusDx=()=>Array.isArray(prefs?.diagnosticos)?prefs.diagnosticos:DXPADRAO
// O que o NEXA ouviu o médico dizer nesta consulta. Só na tela: a frase não é salva.
let ditas=[],sintomasAuto=[]
window.addEventListener('nexa:hipoteses-ditas',e=>{ditas=e.detail?.itens||[];sintomasAuto=e.detail?.sintomas||[];schedule()})
window.addEventListener('nexa:consultation-reset',()=>{ditas=[];sintomasAuto=[]})
const semDuvida=t=>clean(t).replace('?','')
const fontesDx=l=>{const P=window.NexaRadarGuiadoCore,M=window.NexaModoConsulta?.DIAG||[],ids=new Set(l.map(x=>M.find(y=>semDuvida(y.nome)===semDuvida(x.nome))?.id||Object.values(P?.PROTOCOLOS||{}).find(p=>x.cid&&p.cid===x.cid)?.id).filter(Boolean)),v=new Map()
 for(const id of ids)for(const k of P?.PROTOCOLOS?.[id]?.f||[]){const f=P.FONTES[k];if(f)v.set(f[1],f[0])}
 return [...v]}
function dxHtml(){
 const l=dx(),tem=x=>l.some(y=>semDuvida(y.nome)===semDuvida(x.nome)),meus=meusDx().filter(x=>!tem(x)),ouvi=ditas.filter(x=>x.frase&&tem(x)),fontes=fontesDx(l)
 const linha=(x,i)=>`<div class=dxRow><small>${i?'Complementar':'Principal'}</small><b>${esc(cs(x.nome))}</b>${x.cid?b('dxCid:'+i,x.cid,'sm soft','copy',`title="Copiar este CID"`):'<small>sem CID</small>'}<div class=exBt>${i?b('dxPrincipal:'+i,'Tornar principal','sm ghost'):''}${b('dxDuvida:'+i,'?','sm '+(/\?$/.test(x.nome)?'on':'ghost'),'','title="Marcar como interrogada" aria-label="Interrogada"')}${ib('dxTira:'+i,'close','Remover '+x.nome)}</div></div>`
 return `${l.map(linha).join('')}${ouvi.map(x=>`<small class=dxOuvi>${x.medico?'Você disse':'Ouvido na consulta'}: “${esc(x.frase)}” Confira.</small>`).join('')}${l.some(ehSintoma)?'<small class=dxOuvi>Só os sintomas da queixa: não ouvi você dizer uma hipótese. Ao escolher uma, ela entra no lugar deles.</small>':''}<div class=row id=dxMeus>${meus.map(x=>b('dxPoe:'+encodeURIComponent(JSON.stringify(x)).replace(/:/g,'%3A'),x.nome,'sm','add')).join('')}${b('nav:diagnosticos','Editar meus botões','link sm')}</div>
 <input type=search id=dxBusca autocomplete=off placeholder="${l.length?'Incluir diagnóstico complementar':'Buscar diagnóstico ou CID'}" aria-label="Buscar diagnóstico ou CID" value="${esc(dxBusca)}"><div class=row id=dxAchados>${dxLista()}</div>${fontes.length?`<details id=dxFontes><summary>Consultar diretriz</summary>${fontes.map(([u,t])=>`<p><a href="${esc(u)}" target=_blank rel="noopener noreferrer">${esc(t)}</a></p>`).join('')}</details>`:''}`
}
const dxBt=x=>b('dxPoe:'+encodeURIComponent(JSON.stringify(x)).replace(/:/g,'%3A'),x.nome+(x.cid?' · '+x.cid:' · sem CID'),'sm')
const dxLista=()=>dxBusca.trim().length<2?'':dxAchados.map(dxBt).join('')+dxBt({nome:dxBusca.trim(),cid:''})
function mostraDx(){const el=$('dxAchados');if(el)el.innerHTML=dxLista()}
let dxEspera=0
// Fichas do Radar na hora; catálogo CID-10 logo depois. `mostra(lista)` pode ser chamada duas vezes.
let dxEsperaVez=0
function procuraDx(q,mostra){
 const vez=++dxEsperaVez,P=Object.values(window.NexaRadarGuiadoCore?.PROTOCOLOS||{})
 let l=q.length<2?[]:P.filter(p=>lembra([DX[p.id],p.titulo,p.nome].join(' '),q)||String(p.cid).toLowerCase().startsWith(q.toLowerCase())).slice(0,5).map(p=>({id:p.id,nome:DX[p.id]||p.nome,cid:p.cid||''}))
 mostra(l);clearTimeout(dxEspera);if(q.length<3||typeof window.cid10Api!=='function')return
 dxEspera=setTimeout(async()=>{try{const r=await window.cid10Api({action:'search',q,limit:12});if(vez!==dxEsperaVez||!withinVisit())return
  const ja=new Set(l.map(x=>x.cid));mostra([...l,...(r.items||[]).filter(x=>x.code&&!ja.has(x.code)).map(x=>({nome:String(x.description||x.code),cid:x.code}))].slice(0,10))}catch{}},300)
}
const buscaDx=()=>procuraDx(dxBusca.trim(),l=>{dxAchados=l;mostraDx()})
const buscaAlarme=()=>procuraDx(alarme.busca.trim(),l=>{const el=$('alarmeAchados');if(el&&alarme)el.innerHTML=l.map(x=>b('alCid:'+encodeURIComponent(JSON.stringify(x)),x.nome+(x.cid?' · '+x.cid:''),'sm')).join('')})
function trocaDx(l){
 const antes=textoDx(dx()),depois=textoDx(l),atual=d.f[8]||'',ia=ponte()?.assessment?.().ai||''
 const v=!atual.trim()||(!antes&&clean(atual)===clean(ia))?{text:depois}:mergeText(atual,antes,depois)
 guardaDx(l);update(8,v.text);ponte()?.setAssessment?.(d.f[8],l[0]?.cid||'');syncFields();d.dxIA=ia;render()
 if(v.disputed)toast('Seu texto foi mantido. Confira a hipótese.')
}
// Sintoma colocado pelo NEXA sai quando o médico escolhe a hipótese; o que ele mesmo incluiu fica.
const ehSintoma=x=>sintomasAuto.some(n=>clean(n)===clean(x.nome))
function poeDx(x){const l=dx().filter(y=>!ehSintoma(y)||clean(y.nome)===clean(x.nome));dxBusca='';dxAchados=[];dxEsperaVez++;if(l.some(y=>clean(y.nome)===clean(x.nome)))return render();trocaDx([...l,{nome:String(x.nome).slice(0,160),cid:String(x.cid||'').slice(0,12)}])}

// ───────── Exames e condutas do médico (Preferências e primeiro acesso) ─────────
let exVar=0,rascunho=null
const linhaEd=(id,nome,corpo)=>`<div class="item edItem" data-ed="${esc(clean(nome))}">${corpo}</div>`
function examesPage(){
 return heading('Meus exames físicos','O texto que entra quando você toca em Normal. Escreva do seu jeito.',b('nav:prefs','Voltar','sm'))+`<section class="box stack"><div class=row>${variants.map((v,i)=>b('exVar:'+i,v,'sm '+(i===exVar?'on':''))).join('')}${b('orderGlobal','Mudar a ordem','link')}</div>
 <input type=search id=persBusca placeholder="Buscar exame" aria-label="Buscar exame">
 ${orderEd().map(i=>linhaEd(i,systems[i]+' '+LEMBRA[i],`<label>${esc(systems[i])}<textarea rows=2 data-edexame="${i}" placeholder="Sem modelo. Escreva o seu.">${esc(prefs.exames?.[exVar]?.[i]||normalPadrao(i,exVar))}</textarea></label>${prefs.exames?.[exVar]?.[i]?b('exOriginal:'+i,'Voltar ao original','link sm'):''}`)).join('')}
 <div class="between edSalvar"><label class=row><input type=checkbox id=exPar checked>Usar as mudanças também em ${esc(variants[exVar^1])}, onde ainda não editei</label>${b('salvaExames','Salvar exames','primary')}</div></section>`
}
const orderEd=()=>preferredOrder().filter(i=>i!==1)
function salvaExames(){
 const r=sheets.get('Page'),novo={}
 for(const t of r.querySelectorAll('[data-edexame]')){const i=Number(t.dataset.edexame),v=t.value.trim();if(v&&v!==normalPadrao(i,exVar))novo[i]=v}
 const par=exVar^1,antes=prefs.exames?.[exVar]||{},outro={...(prefs.exames?.[par]||{})}
 if(r.querySelector('#exPar')?.checked)for(const [i,v] of Object.entries(novo))if(v!==antes[i]&&(!outro[i]||outro[i]===antes[i]))outro[i]=v
 prefs.exames={...(prefs.exames||{}),[exVar]:novo,[par]:outro};save();shell()
}
const exSujo=()=>[...(sheets.get('Page')?.querySelectorAll('[data-edexame]')||[])].some(t=>t.value.trim()!==(normalDe(Number(t.dataset.edexame),exVar)))
function filtraEdicao(q){for(const el of sheets.get('Page').querySelectorAll('.edItem'))el.hidden=!!q.trim()&&!lembra(el.dataset.ed,q)}
function lerRascunho(){
 const r=sheets.get('Page');if(!rascunho||!r)return
 for(const el of r.querySelectorAll('[data-edcond]')){const i=Number(el.dataset.edcond);rascunho.condutas[i]={n:el.querySelector('input:not([type=checkbox])').value.trim()||names[i],t:el.querySelector('textarea').value.trim()||phrases[i]}}
}
function condutasPage(){
 rascunho??={ordem:(ordemActs()||naFrente()).slice(),condutas:Object.fromEntries(names.map((_,i)=>[i,{n:nameOf(i),t:textOf(i)}]))}
 const R=rascunho
 return heading('Minhas condutas','Nome do botão e texto que entra no prontuário.',b('nav:prefs','Voltar','sm'))+`<section class="box stack"><div class=row>${b('template','Nova conduta','sm','add')}${b('nav:combo','Montar combo de alta','sm')}</div>
 <input type=search id=persBusca placeholder="Buscar conduta" aria-label="Buscar conduta">
 ${prefs.templates.filter(t=>t.type==='Conduta').map(t=>linhaEd(t.id,t.name+' '+t.text,`<div class=between><b>${esc(t.name)}</b><div class=row>${b('template:'+t.id,'Editar','sm')}${b('removeTpl:'+t.id,'Excluir','sm danger')}</div></div><p class=flow>${esc(t.text)}</p>`)).join('')}
 ${R.ordem.map((i,j)=>linhaEd(i,R.condutas[i].n+' '+R.condutas[i].t,`<div data-edcond="${i}"><div class=row><input class=grow maxlength=40 aria-label="Nome do botão" value="${esc(R.condutas[i].n)}">${b('cdMove:'+i+':-1','↑','sm','',(j?'':'disabled ')+'aria-label="Subir"')}${b('cdMove:'+i+':1','↓','sm','',(j<R.ordem.length-1?'':'disabled ')+'aria-label="Descer"')}</div><textarea rows=2 aria-label="Texto da conduta">${esc(R.condutas[i].t)}</textarea></div>`)).join('')}
 <div class="between edSalvar"><small>[N] vira a pergunta do número de dias.</small><div class=row>${b('cdOriginal','Voltar ao original','link')}${b('salvaCondutas','Salvar condutas','primary')}</div></div></section>`
}
// Combo de alta do médico: frases na ordem dele. Frase nova vira modelo pessoal, com o mesmo registro das outras condutas.
let comboRasc=null
const chaveCombo=k=>/^\d+$/.test(k)?Number(k):k
function lerCombo(){
 const r=sheets.get('Page');if(!comboRasc||!r)return
 for(const el of r.querySelectorAll('[data-cbtexto]')){const x=comboRasc[Number(el.dataset.cbtexto)];if(x)x.t=el.value}
}
const novoCombo=()=>comboItens().map(k=>({k,n:sourceFor(k).label,t:sourceFor(k).text}))
function comboPage(){
 comboRasc??=novoCombo()
 const C=comboRasc,usados=new Set(C.map(x=>x.k)),livres=[...prefs.templates.filter(t=>t.type==='Conduta').map(t=>t.id),...naFrente()].filter(k=>!usados.has(k)&&(!placeholders(textoDe(k)).length||soCampos(textoDe(k))))
 return heading('Meu combo de alta','As frases que entram juntas no plano, nesta ordem.',b('nav:prefs','Voltar','sm'))+`<section class="box stack">
 ${C.map((x,j)=>`<div class="item edItem"><div class=between><b>${j+1}. ${esc(x.n)}</b><div class=row>${b('cbMove:'+j+':-1','↑','sm','',(j?'':'disabled ')+'aria-label="Subir"')}${b('cbMove:'+j+':1','↓','sm','',(j<C.length-1?'':'disabled ')+'aria-label="Descer"')}${ib('cbTira:'+j,'close','Tirar '+x.n)}</div></div><textarea rows=2 data-cbtexto="${j}" aria-label="Frase ${j+1}" placeholder="Escreva a frase">${esc(x.t)}</textarea></div>`).join('')||'<small>Combo vazio. Escreva uma frase ou inclua uma conduta.</small>'}
 <div class=row>${b('cbNova','Escrever frase nova','','add')}<select id=cbInclui aria-label="Incluir conduta pronta" style="width:auto"><option value="">Incluir conduta pronta…</option>${livres.map(k=>`<option value="${esc(k)}">${esc(sourceFor(k).label)}</option>`).join('')}</select></div>
 <div class="between edSalvar"><small>[SINAIS DE ALARME] e [PRAZO] são preenchidos na hora, conforme a hipótese. Mudar uma frase aqui muda também o botão dela.</small><div class=row>${b('cbOriginal','Voltar ao original','link')}${b('salvaCombo','Salvar combo','primary')}</div></div></section>`
}
function salvaCombo(){
 lerCombo();const l=comboRasc.map(x=>({...x,t:x.t.trim()})).filter(x=>x.t)
 if(!l.length)return toast('Inclua ao menos uma frase.')
 if(l.some(x=>placeholders(x.t).some(k=>!CAMPOS.includes(k))))return toast('No combo só valem os campos [SINAIS DE ALARME] e [PRAZO].')
 for(const x of l){
  if(typeof x.k==='number'){if(x.t!==textOf(x.k)){const c={...(prefs.condutas?.[x.k]||{})};if(x.t===phrases[x.k])delete c.t;else c.t=x.t;prefs.condutas={...(prefs.condutas||{}),[x.k]:c};if(!Object.keys(c).length)delete prefs.condutas[x.k]}}
  else{const t=prefs.templates.find(y=>y.id===x.k);if(t)t.text=x.t;else prefs.templates.push({id:x.k,name:x.t.slice(0,40),type:'Conduta',text:x.t})}
 }
 prefs.combo=l.map(x=>x.k);comboRasc=null;save();shell()
}
// Meus diagnósticos: os botões fixos da Avaliação, escolhidos e ordenados pelo médico.
let dxPrefBusca=''
function diagnosticosPage(){
 const l=meusDx()
 return heading('Meus diagnósticos','Os botões que aparecem na Avaliação, sempre os mesmos e nesta ordem.',b('nav:prefs','Voltar','sm'))+`<section class="box stack">
 ${l.map((x,j)=>`<div class="item between"><div><b>${esc(x.nome)}</b> <small>${esc(x.cid||'sem CID')}</small></div><div class=row>${b('mdMove:'+j+':-1','↑','sm','',(j?'':'disabled ')+'aria-label="Subir"')}${b('mdMove:'+j+':1','↓','sm','',(j<l.length-1?'':'disabled ')+'aria-label="Descer"')}${ib('mdTira:'+j,'close','Tirar '+x.nome)}</div></div>`).join('')||'<small>Nenhum botão.</small>'}
 <input type=search id=mdBusca autocomplete=off placeholder="Incluir diagnóstico ou CID" aria-label="Incluir diagnóstico ou CID" value="${esc(dxPrefBusca)}"><div class=row id=mdAchados></div>
 <div class=row>${b('mdOriginal','Voltar ao original','link')}</div></section>`
}
const buscaMeusDx=()=>procuraDx(dxPrefBusca.trim(),l=>{const el=sheets.get('Page')?.getElementById('mdAchados');if(el)el.innerHTML=l.map(x=>b('mdPoe:'+encodeURIComponent(JSON.stringify(x)).replace(/:/g,'%3A'),x.nome+(x.cid?' · '+x.cid:''),'sm','add')).join('')})
function guardaMeusDx(l){prefs.diagnosticos=l.slice(0,24).map(x=>({nome:String(x.nome).slice(0,160),cid:String(x.cid||'').slice(0,12),...(x.id?{id:x.id}:{})}));save();shell()}
const naFrente=()=>[...categories.Frequentes,...names.map((_,i)=>i).filter(i=>!categories.Frequentes.includes(i))]
function salvaCondutas(){
 lerRascunho();const c={}
 for(const [i,x] of Object.entries(rascunho.condutas)){const y={};if(x.n!==names[i])y.n=x.n;if(x.t!==phrases[i])y.t=x.t;if(Object.keys(y).length)c[i]=y}
 prefs.condutas=c;prefs.ordemCondutas=rascunho.ordem;rascunho=null;save();shell()
}
function comecarPage(){
 return heading('Deixe o NEXA com a sua cara','Leva poucos minutos. Você pode mudar tudo depois em Preferências.')+`<section class="box stack">
 <div class=grid>${[['exames','Exame físico','O texto que entra quando você toca em Normal','pulse'],['condutas','Condutas','Suas frases e a ordem delas','library'],['combo','Combo de alta','O que entra com um toque na alta','check'],['site','Locais de trabalho','SOAP ou contínuo em cada lugar','site']].map(([k,t,x,i])=>`<button class=tile data-a="nav:${k}"><span class=ico>${icon(i)}</span><b>${t}</b><small>${x}</small></button>`).join('')}</div>
 <div class=row>${b('guiaOk','Concluir','primary')}<small>Se preferir, comece com os textos prontos do NEXA.</small></div></section>`
}
// Conta sem nada salvo: convite no Início; quem acabou de criar a senha cai direto na tela.
let contaNova=false
const convidar=()=>contaNova&&!prefs?.guia&&!baseline

function sites(){return heading('Locais de trabalho','Cada local guarda suas preferências para os próximos atendimentos.',b('profile','Criar local','primary','add'))+`<section class=box>${siteRow()}${prefs.sites.map(siteRow).join('')}</section>`}
function siteRow(x){let id=x?.id||'';return `<div class="item between"><div><b>${esc(x?.name||'Sem local de trabalho')}</b> ${x?.archived?pill('Arquivado'):prefs.site===id?pill('Ativo'):''}<small>${x?esc(x.mode)+' · '+(window.nexaRadarGate.capability("radar")?(x.radar?'Radar ligado':'Radar desligado')+' · ':'')+esc(x.copy):'Escolha o modo ao iniciar'}</small></div><div class=row>${!x?.archived?b('use:'+id,'Selecionar','sm'):''}${x?b('profile:'+id,'Editar','sm')+b('duplicate:'+id,'Duplicar','sm')+b('archive:'+id,x.archived?'Restaurar':'Arquivar','sm')+b('remove:'+id,'Remover','sm danger'):''}</div></div>`}
function profile(x={},dup=false){modal(dup||!x.id?'Criar local':'Editar local',`<label>Nome do local<input id=name maxlength=60 placeholder="Nome escolhido por você" value="${esc((x.name||'')+(dup?' • cópia':''))}"></label><label>Documentação<select id=mode>${options(modes,x.mode||prefs.mode)}</select></label>${window.nexaRadarGate.capability("radar")?check('rad','Radar ao iniciar',x.radar??prefs.radar??gate().preferenceFor()):''}<label>Cópia<select id=copy>${options(copies,x.copy||prefs.copy)}</select></label><label>Texto da documentação<select id=caps>${capsOptions(x.caps||prefs.caps||'upper')}</select></label><label>Modelo pessoal favorito<select id=template><option value="">Nenhum</option>${prefs.templates.map(t=>`<option value="${t.id}" ${x.template===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>${b('saveSite:'+(dup?'':x.id||''),'Salvar e selecionar','primary')}`)}
function libraryPage(){
 return heading('Biblioteca clínica','Textos para revisão e inserção explícita.',b('template','Novo modelo','primary','add'))+`<div class=row>${['Condutas','Exame físico','Meus modelos'].map(k=>b('lib:'+k,k,k===libPage?'on':'')).join('')}</div><div class="box stack">${libPage==='Condutas'?shelf(true):libPage==='Exame físico'?Object.entries(originals).map(([k,v],i)=>`<details><summary>${variants[i]}</summary>${Object.entries(v).map(([a,t])=>`<div class=item><b>${esc(a)}</b><p>${esc(t)}</p></div>`).join('')}</details>`).join('')+`<small>${systems.length} sistemas no catálogo, incluindo medidas no exame direcionado.</small>`:prefs.templates.map(t=>`<div class="item between"><div><b>${esc(t.name)}</b> · ${esc(t.type)}<p class=flow>${esc(t.text)}</p></div><div class=row>${b('template:'+t.id,'Editar','sm')}${b('removeTpl:'+t.id,'Excluir','sm danger')}</div></div>`).join('')||'Crie um modelo pessoal ou conjunto de condutas.'}</div>`}
function action(a,k,j,el){let i=Number(k),x=prefs.sites.find(v=>v.id===k),t=prefs.templates.find(v=>v.id===k)
switch(a){
case 'switch':return modal('Local ativo',`<small>Aplica-se ao próximo atendimento.</small>${b('use:','Sem local de trabalho')}${prefs.sites.filter(v=>!v.archived).map(v=>b('use:'+v.id,v.name+' · '+v.mode,prefs.site===v.id?'on':'')).join('')}${b('profile','Criar local','link','add')}`)
case 'profile':case 'duplicate':return profile(x,a==='duplicate')
case 'use':return use(k)
case 'saveSite':{let name=$('name').value.trim();if(!name||prefs.sites.some(v=>v.id!==k&&v.name.toLowerCase()===name.toLowerCase()))return fail('Informe um nome exclusivo.')
let v={id:k||uid(),name,mode:$('mode').value,copy:$('copy').value,caps:$('caps').value,radar:$('rad')?.checked??false,template:$('template').value}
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
 case 'drop':if(!d.exam[i])return;{patch(7,()=>delete d.exam[i],{action:'clear',index:i});area=-1;render()}return
 case 'fold':area=-1;return render()
 case 'region':region=k;return render()
 case 'regionIndex':region=Object.keys(d.exam[area])[i];return render()
 case 'local':return modal('Região examinada','<input id=location maxlength=55 placeholder="Ex. Quadrante superior direito">'+b('localOK','Selecionar','primary'))
 case 'localOK':{let s=$('location').value.trim().normalize('NFC').toLocaleLowerCase('pt-BR');s=s.charAt(0).toUpperCase()+s.slice(1);if(!s||s in Object.prototype||s==='Geral')return fail('Informe uma região.');region=s;closeBox();return render()}
 case 'many':return modify(i,Object.values(libraryFields[area])[i].split('|')[j],true)
 case 'unset':return modify(i,'')
 case 'trail':return modal('Edições do exame',d.edits.filter(x=>x.i===i).reverse().slice(0,40).map(x=>`<div class=item>${new Date(x.at).toLocaleTimeString()} · ${esc(x.orderAfter?'Ordem · '+x.orderAfter.map(i=>systems[i]).join(' → '):x.old??JSON.stringify(x.previous))}</div>`).join('')||'Sem edições.')
 case 'replace':if(confirm('Substituir a edição manual pelo texto estruturado? A edição anterior ficará no histórico.')){delete d.edited[i];if(d.disputed)delete d.disputed[i];update(i,i===7?composeExam():composeActs());render()}return
 case 'category':category=k;filter='';return render()
 case 'act':return act(i)
 case 'paramOK':return fillParams()
 case 'dias':$('param0').value=k;return fillParams()
 case 'combo':return combo()
 case 'alOK':return confirmaAlarme()
 case 'alTroca':{leAlarme();const x=alarme.opcoes[i],l=partesAl(alarme.texto),n=l.findIndex(y=>clean(y)===clean(x));if(n>=0)l.splice(n,1);else l.push(x);alarme.texto=l.join(', ');return pintaAlarme()}
 case 'alGenerico':leAlarme();alarme.texto='';alarme.base=[];alarme.opcoes=[];if(!alarme.prazoMeu)alarme.prazo=cx(PRAZO0);return pintaAlarme()
 case 'alSistema':{leAlarme();const [n,c]=Al().SISTEMAS[i];usaBase([{nome:n,sistema:c}],'por sistema');return pintaAlarme()}
 case 'alCid':{leAlarme();const x=JSON.parse(decodeURIComponent(k));usaBase([x],'pelo CID');if(!alarme.opcoes.length)toast('Sem sugestão para este CID. Escolha o sistema ou escreva.');return pintaAlarme()}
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
 case 'template':return modal('Modelo pessoal',`<label>Nome<input id=tplName value="${esc(t?.name)}" maxlength=65></label><label>Tipo<select id=tplType>${options(['Conduta','Exame'],t?.type)}</select></label><label>Texto ou conjunto<textarea id=tplText rows=5>${esc(t?.text)}</textarea></label><small>Salvo na sua conta. Não inclua dados de pacientes.</small>${b('saveTpl:'+k,'Salvar modelo','primary')}`)
 case 'saveTpl':{let v={id:k||uid(),name:$('tplName').value.trim(),type:$('tplType').value,text:$('tplText').value.trim()};if(!v.name||!v.text)return fail('Preencha nome e texto.');if(t)Object.assign(t,v);else prefs.templates.push(v);closeBox();if(page==='condutas'){lerRascunho();save();return shell()}libPage='Meus modelos';break}
 case 'removeTpl':if(confirm('Excluir o modelo?'))prefs.templates=prefs.templates.filter(x=>x!==t);if(page==='condutas'){save();return shell()}break
 case 'close':return closeBox()
 case 'fecharDia':return fecharDia()
 case 'copiarDia':return copiarDia()
 case 'prefs':return showPage('prefs')
 case 'go':return showPage(k==='site'?'site':'prefs')
 case 'library':libPage='Condutas';category='Frequentes';filter='';return showPage('library')
 case 'templates':libPage='Meus modelos';return showPage('library')
 case 'nav':return navigate(k)
 case 'tool':return openTool(k)
 case 'tab':return jump(k)
 case 'flowMode':return setFlowMode(k)
 case 'conclude':return conclude()
 case 'drawer':return drawer(!document.documentElement.classList.contains('ce41-drawer'))
 case 'insert':if(t?.type==='Conduta')return act(k)
   if(t?.type==='Exame'){d.edited[7]=true;update(7,join([d.f[7],t.text]));return render()}
   return
 case 'mdPoe':{const x=JSON.parse(decodeURIComponent(k));dxPrefBusca='';return meusDx().some(y=>clean(y.nome)===clean(x.nome))?shell():guardaMeusDx([...meusDx(),x])}
 case 'mdTira':return guardaMeusDx(meusDx().filter((_,n)=>n!==i))
 case 'mdMove':{const l=meusDx().slice(),q=i+Number(j);if(l[q])[l[i],l[q]]=[l[q],l[i]];return guardaMeusDx(l)}
 case 'mdOriginal':delete prefs.diagnosticos;save();return shell()
 case 'dxPoe':return poeDx(JSON.parse(decodeURIComponent(k)))
 case 'dxTira':return trocaDx(dx().filter((_,n)=>n!==i))
 case 'dxPrincipal':{const l=dx();l.unshift(...l.splice(i,1));return trocaDx(l)}
 case 'dxDuvida':return trocaDx(dx().map((x,n)=>n===i?{...x,nome:/\?$/.test(x.nome)?x.nome.slice(0,-1):x.nome+'?'}:x))
 case 'dxCid':{const c=dx()[i]?.cid;if(c)navigator.clipboard.writeText(c).then(()=>toast(c+' copiado'),()=>toast('Cópia não confirmada.'));return}
 case 'exVar':if(exSujo()&&!confirm('Há textos não salvos. Trocar mesmo assim?'))return;exVar=i;return shell()
 case 'salvaExames':return salvaExames()
 case 'exOriginal':{const x={...(prefs.exames?.[exVar]||{})};delete x[i];prefs.exames={...prefs.exames,[exVar]:x};save();return shell()}
 case 'salvaCondutas':return salvaCondutas()
 case 'salvaCombo':return salvaCombo()
 case 'cbNova':lerCombo();comboRasc.push({k:uid(),n:'Frase minha',t:''});shell();sheets.get('Page').querySelector(`[data-cbtexto="${comboRasc.length-1}"]`)?.focus();return
 case 'cbTira':lerCombo();comboRasc.splice(i,1);return shell()
 case 'cbMove':{lerCombo();const m=i+Number(j);if(m>=0&&m<comboRasc.length)comboRasc.splice(m,0,...comboRasc.splice(i,1));return shell()}
 case 'cbOriginal':comboRasc=COMBO.map(k=>({k,n:names[k],t:phrases[k]}));return shell()
 case 'cdMove':{lerRascunho();const o=rascunho.ordem,n=o.indexOf(i),m=n+Number(j);if(m<0||m>=o.length)return;o.splice(m,0,...o.splice(n,1));return shell()}
 case 'cdOriginal':if(!confirm('Voltar nomes, textos e ordem ao original?'))return;delete prefs.condutas;delete prefs.ordemCondutas;rascunho=null;save();return shell()
 case 'guiaOk':prefs.guia=1;save();return navigate('home')
 case 'savePrefs':
   prefs.mode=$('pMode').value;prefs.copy=$('pCopy').value;prefs.caps=$('pCaps').value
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
 return {caps:'upper',sites:[],site:'',mode:flow().mode==='soap'?modes[1]:modes[0],copy:copies[0],templates:[],fav:[0,1,2,3,5,7]}
}
function reset(){
 revision++;d=null;resetReview()
 if($('dialog')){closeBox();$('dialog').replaceChildren()}
 for(const id of ['sec1','act41','dx41','notice'])if($(id))$(id).replaceChildren()
 if($('phrase-tip'))$('phrase-tip').hidden=true
}
function stale(){reset();toast('O atendimento mudou. Confira o registro atual antes de continuar.');schedule()}
function safePrefs(x){
 return x&&Array.isArray(x.sites)&&Array.isArray(x.templates)&&Array.isArray(x.fav)&&modes.includes(x.mode)&&copies.includes(x.copy)&&(x.caps===undefined||capsList.includes(x.caps))&&
 [...x.sites,...x.templates].every(t=>/^[0-9a-f-]{36}$/.test(t.id)&&typeof t.name==='string')&&
 ['exames','condutas'].every(k=>x[k]===undefined||x[k]&&typeof x[k]==='object'&&!Array.isArray(x[k])&&Object.values(x[k]).every(o=>o&&typeof o==='object'&&Object.values(o).every(t=>typeof t==='string')))&&(x.alarmes===undefined||x.alarmes&&typeof x.alarmes==='object'&&Object.values(x.alarmes).every(t=>typeof t==='string'))&&(x.diagnosticos===undefined||Array.isArray(x.diagnosticos)&&x.diagnosticos.every(t=>t&&typeof t.nome==='string'&&typeof t.cid==='string'))&&['combo','ordemCondutas'].every(k=>x[k]===undefined||Array.isArray(x[k]))&&
 x.sites.every(s=>modes.includes(s.mode)&&copies.includes(s.copy)&&(s.caps===undefined||capsList.includes(s.caps)))&&x.templates.every(t=>typeof t.text==='string')
}
/* Cópia deste navegador (lacrada) + cópia da conta. "conta" = última versão igual nos dois lados; null = ainda não sincronizou. */
let conta=null,gravado=null,sincronizando=false,denovo=false,forcar=false,ultima=0
const junta=()=>window.NexaAccountPrefs
const cliente=()=>window.nexaClinicalSupabase18101||window.sb
const aberto=async(id,texto)=>{
 const {conta:c,...item}=await window.nexaLocalSealS93.openJson(aad(id),JSON.parse(texto))
 if(!safePrefs(item))throw Error('PROFILE')
 return {item,conta:c&&Number.isInteger(c.rev)&&safePrefs(c.base)?c:null}
}
async function load(id){
 reset();owner=id;ready=false;baseline=null;unavailable=false;prefs=blank();conta=null;gravado=null;ultima=0;contaNova=false;rascunho=null;comboRasc=null;alarme=null
 const gen=revision
 document.body.classList.remove('commercial41')
 if(!id)return
 try{
  baseline=localStorage.getItem(prefKey(id))
  if(baseline){
   const r=await aberto(id,baseline)
   if(gen!==revision||account()!==id){if(id===owner){owner='';schedule()}return}
   prefs=r.item;conta=r.conta;gravado=structuredClone(prefs)
  }
 }catch{if(gen!==revision){if(id===owner){owner='';schedule()}return}unavailable=true}
 if(gen!==revision||account()!==id||!doctor()){owner='';return}
 ready=true
 if(baseline&&!unavailable)applyDefaults()
 schedule()
 const perdida=unavailable
 void sincronizar().then(()=>{if(id===owner&&window.nexaPrimeiroAcesso&&convidar()&&!busy()){window.nexaPrimeiroAcesso=false;showPage('comecar')}
  if(perdida&&unavailable&&id===owner)toast('Preferências inacessíveis. A cópia anterior foi preservada.')})
}
/* Grava neste navegador. Se outra aba gravou antes, junta as duas em vez de sobrescrever. */
function gravar(){
 const id=owner,key=prefKey(id)
 const vez=task.then(async()=>{
   if(id!==account()||owner!==id||unavailable)return false
   for(let n=0;n<3;n++){
    const outra=localStorage.getItem(key)
    if(outra!==baseline&&outra){
     const r=await aberto(id,outra)
     if(id!==account()||owner!==id)return false
     prefs=junta().merge(gravado,prefs,r.item);gravado=r.item;baseline=outra
     if(r.conta&&(!conta||r.conta.rev>conta.rev))conta=r.conta
    }
    const valor=structuredClone(prefs)
    const sealed=JSON.stringify(await window.nexaLocalSealS93.sealJson({...aad(id),value:conta?{...valor,conta}:valor}))
    if(id!==account()||owner!==id)return false
    if((localStorage.getItem(key)||null)!==(outra||null))continue
    localStorage.setItem(key,sealed)
    if(localStorage.getItem(key)!==sealed)throw Error('WRITE')
    baseline=sealed;gravado=valor;return true
   }
   throw Error('CONFLICT')
 }).catch(()=>false)
 task=vez.then(()=>{});return vez
}
/* Traz e leva as preferências da conta. Sem conexão (ou sem a tabela), nada muda: vale a cópia do navegador e tenta de novo depois. */
async function sincronizar(){
 if(!validScope()||!junta()||!cliente()?.rpc)return false
 if(sincronizando){denovo=true;return false}
 sincronizando=true;const id=owner,vale=()=>validScope()&&owner===id;let ok=false
 try{
  do{
   denovo=false;const force=forcar;forcar=false
   let mudou=false
   const r=await junta().sync({
    call:(nome,args)=>vale()?cliente().rpc(nome,{...args,p_owner:id}).then(r=>{if(nome==='nexa_prefs_load'&&vale())contaNova=!r.error&&!r.data;return r}):{error:{message:'conta trocada'}},valid:safePrefs,base:conta?.base,force,
    push:!unavailable&&(!!baseline||force),
    get:()=>vale()?prefs:null,
    set:(x,daConta)=>{if(unavailable&&!conta){const velha=localStorage.getItem(prefKey(id));if(velha)try{localStorage.setItem(prefKey(id)+'.ilegivel',velha)}catch{};baseline=velha}
     prefs=x;conta=daConta;mudou=true}
   })
   if(!vale())return false
   if(!r)break
   if(unavailable){if(!mudou)prefs=junta().clone(r.base);mudou=true;unavailable=false;gravado=null}
   conta={rev:r.rev,base:r.base};ultima=Date.now();ok=true
   await gravar()
   if(!vale())return false
   if(mudou){applyDefaults();if(!$('dialog')?.open&&page!=='prefs')render();shell()}
  }while(denovo)
 }catch(e){ok=false;console.warn('Preferências da conta indisponíveis:',e?.message)}
 finally{sincronizando=false;if(denovo){denovo=false;setTimeout(()=>void sincronizar(),0)}}   /* pedido que chegou durante uma sincronização interrompida (ex.: outro médico entrou) */
 return ok
}
function save(){
 if(!validScope()||unavailable)throw Error('PROFILE')
 const id=owner;forcar=true
 void gravar().then(async local=>{
  let naConta=await sincronizar()
  for(let n=0;!naConta&&sincronizando&&n<40;n++)await new Promise(r=>setTimeout(r,150))
  naConta=naConta||(!!conta&&!junta().pending(prefs,conta.base))
  if(id!==owner||id!==account())return
  toast(naConta?'Preferências salvas na sua conta':local?'Preferências salvas neste navegador. Vão para a conta quando a conexão voltar.':'Preferências não salvas. Verifique a conexão e salve de novo.')
 })
}
function applyDefaults(){
 if(!validScope()||reviewing()||document.body.dataset.r3Phase!=='pre'||window.nexaRadarTransport?.recording?.())return
 {const r=document.querySelector(`input[name=caseMode][value="${capsPref()}"]`);if(r&&!r.checked){r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}))}}
 if(!baseline&&!active()&&prefs.radar===undefined)return
 flow().setMode(defaults().mode===modes[1]?'soap':'continuous')
 const on=defaults().radar
 if(typeof on==='boolean'&&gate()?.capability('radar')&&gate().isOn()!==on)gate().set(on,{persist:false})
}
function use(id){
 prefs.site=id;save();closeBox();applyDefaults();render();shell()
 if(d)toast('Preferência para as próximas consultas. Atendimento atual preservado.')
}
function preferences(){showPage('prefs')}
let resumoDia=null
async function fecharDia(){
 resumoDia=null
 const who=owner,gen=revision
 modal('Fechar o dia',`<div id=resumoDia>Carregando…</div><label>O que o NEXA errou, em uma frase (opcional)<textarea id=licaoDia rows=3 autocomplete=off spellcheck=false></textarea></label><small>Conte só o erro, sem nome, data, local ou história do paciente.</small>${b('copiarDia','Copiar para o chat','primary','copy','disabled')}`)
 const box=$('resumoDia'),summary=await window.nexaFecharDia?.summary()
 if(!validScope()||owner!==who||gen!==revision||!$('dialog').open||$('resumoDia')!==box)return
 if(!summary){box.textContent='Não foi possível ver as contagens deste dia.';return}
 resumoDia=summary
 box.innerHTML=`<p><b>${summary.total} ${summary.total===1?'atendimento':'atendimentos'} hoje</b></p>${summary.list.length?`<ul>${summary.list.map(x=>`<li>${esc(x.label)}: ${x.count} ${x.count===1?'vez':'vezes'}</li>`).join('')}</ul>`:'<p>Nenhum campo precisou de correção hoje.</p>'}`
 $('dialog').querySelector('[data-a="copiarDia"]').disabled=false
}
async function copiarDia(){
 const resumo=resumoDia,licao=$('licaoDia')?.value.trim()||'',who=owner
 if(!resumo)return
 try{await navigator.clipboard.writeText(window.nexaFecharDia.message(resumo,licao));if(validScope()&&owner===who&&resumoDia===resumo){closeBox();toast('Resumo copiado')}}catch{if(validScope()&&owner===who)fail('Não foi possível copiar. Tente novamente.')}
}

function prefsPage(){
 const rad=gate()?.capability('radar')?check('pRad','Radar ao iniciar',prefs.radar??gate().preferenceFor()):''
 return heading('Preferências','Padrões para atendimentos sem local definido.')+`<section class="box stack"><label>Documentação<select id=pMode>${options(modes,prefs.mode)}</select></label>
 <label>Estilo de cópia<select id=pCopy>${options(copies,prefs.copy)}</select></label><label>Texto da documentação<select id=pCaps>${capsOptions(prefs.caps||'upper')}</select></label>${rad}
 <div class=row>${b('savePrefs','Salvar preferências','primary')}${b('go:site','Locais de trabalho')}${b('templates','Meus modelos')}</div>
 <h3>Exames físicos e condutas</h3><p>Edite os textos, a ordem e o combo de alta.</p><div class=row>${b('nav:exames','Editar exames físicos')}${b('nav:condutas','Editar condutas')}${b('nav:combo','Meu combo de alta')}${b('nav:diagnosticos','Meus diagnósticos')}</div>
 <h3>Ordem do exame físico</h3><div class=between>Global ${b('orderGlobal','Organizar','sm')}</div>
 ${prefs.sites.filter(s=>!s.archived).map(s=>`<div class=between><div>${esc(s.name)}<small>${validOrder(s.examOrder)?'Ordem própria':'Herda a ordem global'}</small></div>${b('orderSite:'+s.id,'Organizar','sm')}</div>`).join('')}
 <small>Preferências da sua conta, em qualquer computador. O local ativo é lembrado em cada computador. Os locais podem ter padrões próprios. Não inclua dados de pacientes.</small></section>
 <section class="box stack"><h2>Fechar o dia</h2><p>Veja os campos que mais corrigiu hoje neste aparelho.</p><div class=row>${b('fecharDia','Fechar o dia')}</div></section>
 <section class="box stack"><h2>Conta</h2><p>Dados de acesso, senha e configurações do aplicativo.</p><div class=row>${b('tool:settings','Configurações da conta','','prefs')}</div></section>`
}
function browse(){showPage('library')}
// O médico apagou uma linha no campo: ela sai também da lista (antes a lista e o texto se contradiziam).
function acompanha(i,text){
 const t='\n'+clean(text)+'\n'
 if(i===9)d.acts=d.acts.filter(x=>t.includes('\n'+clean(cs(x.text))+'\n'))
 if(i===7)for(const k of Object.keys(d.exam))if(!t.includes('\n'+clean(systems[k])+': '))delete d.exam[k]
 if(i===8&&dx().length){const l=dx().filter(x=>clean(text).includes(clean(x.nome)));if(l.length!==dx().length)guardaDx(l)}
}
function syncFields(){
 if(writing||!d)return
 for(const i of visibleFields){
  const text=native(i)?.value||''
  if(d.f[i]!==text){d.f[i]=text;d.edited[i]=true;acompanha(i,text)}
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
 if(upperNow())text=cs(text)
 const style=d.profile.copy
 if(style===copies[1])return text.replace(/\n+/g,' · ')
 if(style===copies[2]){
  // Only known section titles. Never strip prefixes inside a physician's prose.
  const titles=['QP','HDA','QUEIXA PRINCIPAL','HISTÓRIA DA DOENÇA ATUAL','HMP — HISTÓRIA MÓRBIDA PREGRESSA','COMORBIDADES','MEDICAÇÕES EM USO','ALERGIAS','SINAIS VITAIS','EXAME FÍSICO','AVALIAÇÃO / HIPÓTESE','CID CONFIRMADO','CID','CONDUTAS','EXAMES','PRESCRIÇÃO','USO DE IA']
  return text.split('\n\n').map(x=>{const title=titles.find(t=>x.startsWith(t+':\n'));return title?x.slice(title.length+2):x}).join('\n\n')
 }
 return text
}
async function copy(k,sel=visibleFields){
 syncFields()
 let text=k==='all'?(flow().mode==='soap'?flow().composeSoap():flow().composeContinuous()):k==='custom'?sel.filter(n=>d.f[n]).map(n=>fields[n].toUpperCase()+':\n'+d.f[n]).join('\n\n'):k==='7'?join([d.f[6]&&'SINAIS VITAIS: '+d.f[6],d.f[7]]):k==='cid'?dx().map(x=>x.cid).filter(Boolean).join(', '):k.startsWith('system')?composeExam({[+k.slice(6)]:d.exam[+k.slice(6)]}):d.f[k]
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
 const foco=['vital','examSearch','dxBusca'].find(id=>$(id)&&$(id).getRootNode().activeElement===$(id)),marca=foco&&$(foco).selectionStart,vitDig=foco==='vital'?$('vital').value:null
 if($('maisSis'))maisAberto=$('maisSis').open
 $('sec1').innerHTML=`<div class=between><b>Exame por sistema</b>${b('orderVisit','Organizar','sm link')}</div>`+exam()
 $('act41').innerHTML=conduct()
 if($('dx41'))$('dx41').innerHTML=dxHtml()
 if(foco&&$(foco)){if(vitDig!==null)$('vital').value=vitDig;$(foco).focus({preventScroll:true});try{$(foco).setSelectionRange(marca,marca)}catch{}}
 if(focus){$('search').focus({preventScroll:true});$('search').setSelectionRange(pos,pos)}
}
function listen(type,fn,...opts){for(const root of sheets.values())root.addEventListener(type,fn,...opts)}
function mount(name,parent,html,before=null){
 const el=document.createElement('div')
 el.id='ce41'+name
 const r=el.attachShadow({mode:'open'})
 r.innerHTML=`<link rel="stylesheet" href="./nexa-commercial-controls.css?v=41c">${html}`
 sheets.set(name,r)
 parent.insertBefore(el,before)
}
function dispatch(e){
 const target=e.target.closest?.('[data-a]')
 if(!target)return
 const [a,k='',j]=target.dataset.a.split(':')
 if(!validScope())return stale()
 const from=target.getRootNode()
 if(['Exam','Acts','Dx','Copy'].some(key=>sheets.get(key)===from)&&!withinVisit())return stale()
 if(from===sheets.get('Panel')&&$('dialog').open&&dialogVisit!==visit())return stale()
 try{
  syncFields()
  if(a==='category'&&$('dialog').open){category=k;filter='';return browse()}
  action(a,k,j,target)
 }catch(err){if(err.message==='PROFILE')return fail('Preferências não salvas. Recarregue para verificar.');stale()}
}
let dialogVisit='',frame,refaz=0
// Redesenha logo depois: não engole o toque que tirou o foco do campo.
const depois=()=>{clearTimeout(refaz);refaz=setTimeout(()=>{if(withinVisit())render()},350)}
function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync()})}
function sync(){
 const id=doctor()?account():''
 if(id!==owner){void load(id);return}
 if(!validScope())return
 if(!document.body.classList.contains('commercial41'))document.body.classList.add('commercial41')
 for(const root of sheets.values())root.host.classList.toggle('dark',isDark())
 if(d&&(d.id!==visit()||!reviewing()))reset()
 if(!d&&reviewing()&&visit()){
  d={id:visit(),profile:{siteName:siteName(),siteId:active()?.id,copy:defaults().copy,caps:capsPref(),template:defaults().template},examOrder:preferredOrder(active()),exam:{},acts:[],edited:{},edits:[],f:[]}
  syncFields();render()
 }else if(!d)render()
 for(const name of ['Exam','Acts','Dx','Copy'])sheets.get(name).host.hidden=!withinVisit()
 shell()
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
 $('dialog').addEventListener('close',()=>{if(!$('dialog').open){const lesson=$('licaoDia');if(lesson)lesson.value='';resumoDia=null}})
 mount('Exam',byId('examPhysicalBlock'),'<div class=stack id=sec1></div>',byId('examPhysicalBlock').querySelector('.field-head')?.nextSibling)
 mount('Acts',byId('conductBlock'),'<div class=stack id=act41></div>',byId('conductBlock').querySelector('.conduct-picker'))
 mount('Dx',document.querySelector('.field[data-key="hipotese_diagnostica"]').parentElement,'<div class=stack id=dx41></div>',document.querySelector('.field[data-key="hipotese_diagnostica"]'))
 mount('Copy',byId('nexaFlowCopyAll').parentElement,b('customCopy','Cópia personalizada','sm','library'))
 mount('Top',byId('nfTop'),b('switch','Local','sm','site'),byId('nfThemeToggle'))
 shellBoot()
 for(const [k,root] of sheets)if(['Exam','Acts','Dx','Copy'].includes(k))root.host.hidden=true
 tooltips()
 listen('click',dispatch)
 listen('change',e=>{
  if(!withinVisit())return
  syncFields()
  const t=e.target
  if(t.dataset.comp)modify(Number(t.dataset.comp),t.value)
  if(t.id==='cbInclui'&&t.value){lerCombo();const k=chaveCombo(t.value);comboRasc.push({k,n:sourceFor(k).label,t:sourceFor(k).text});return shell()}
  if(t.id==='variant'){variant=t.selectedIndex;render()}
  if(t.id==='vital'&&t.value!==d.f[6]){update(6,t.value.trim());depois()}
  if(t.dataset.extexto){const i=Number(t.dataset.extexto),v=t.value.trim().replace(/\s*\n\s*/g,' ');if(v!==linhaDe(i)){patch(7,()=>{if(v)d.exam[i]={geral:{Modelo:v}};else delete d.exam[i]});depois()}}
 })
 listen('input',e=>{
  if(!validScope())return
  if(e.target.id==='persBusca'){filtraEdicao(e.target.value);return}
  if(withinVisit()&&e.target.id==='examSearch'){exBusca=e.target.value;$('exLista').innerHTML=listaExame();return}
  if(e.target.id==='alarmeCid'&&alarme){alarme.busca=e.target.value;buscaAlarme();return}
  if(e.target.id==='mdBusca'){dxPrefBusca=e.target.value;buscaMeusDx();return}
  if(withinVisit()&&e.target.id==='dxBusca'){dxBusca=e.target.value;buscaDx();return}
  if(e.target.id!=='search')return
  filter=e.target.value
  const r=e.target.getRootNode()
  r.getElementById('suggestions').innerHTML=quick(r===sheets.get('Panel'))
 })
 listen('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||!validScope())return
  const id=e.target.id
  if(id?.startsWith('param')&&pendingAct){e.preventDefault();return fillParams()}
  if(id==='alarmeTxt'||id==='alarmePrazo'){e.preventDefault();return confirmaAlarme()}
  if(!withinVisit())return
  if(id==='examSearch'){e.preventDefault();if(!exBusca.trim())return;syncFields();const i=achaExame()[0],m=achaModelo()[0];if(i!==undefined)chooseNormal(i);else if(m){exBusca='';action('insert',m.id)}}
  if(id==='dxBusca'){e.preventDefault();syncFields();const x=dxAchados[0]||(dxBusca.trim()&&{nome:dxBusca.trim(),cid:''});if(x)poeDx(x)}
  if(id==='vital')e.target.blur()
 })
 document.addEventListener('input',e=>{if(withinVisit()&&!writing&&[native(7),native(8),native(9)].includes(e.target)){syncFields();depois()}})
 window.addEventListener('nexa:radar-perfil',()=>{variant=perfilVariante();schedule()})
 window.addEventListener('nexa:consultation-reset',()=>{reset();schedule();setTimeout(applyDefaults,100)})
 window.addEventListener('nexa:commercial-account',()=>{owner='';page='';ready=false;reset();document.body.classList.remove('commercial41');schedule()})
 window.addEventListener('pagehide',()=>{owner='';ready=false;reset();prefs=null})
 window.addEventListener('pageshow',schedule)
 const atualizar=()=>{if(validScope()&&!reviewing()&&!$('dialog')?.open&&!window.nexaRadarTransport?.recording?.())void sincronizar()}
 window.addEventListener('online',atualizar)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-ultima>60000)atualizar()})
 const w=new MutationObserver(schedule)
 w.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-nexa-theme','data-nexa-encounter-id']})
 w.observe(document.body,{attributes:true,attributeFilter:['class','data-r3-phase','data-nexa-clinical-phase']})
 document.addEventListener('click',e=>{if(e.target.closest('#nexaNewCaseBtn'))setTimeout(applyDefaults,100)},true)
 window.nexaCommercial41=Object.freeze({formatCopy,cs})
 schedule()
}


// ───────── Casca Commercial 4.1 ─────────
// Apresentação aprovada (menu, topo, início, atendimento, revisão) sobre os controles reais do aplicativo.
// Nenhum controle clínico é recriado: gravação, Radar, transcrição, histórico e cópia continuam sendo os botões nativos.
const pageTitles={home:'Início',mic:'Atendimento',history:'Histórico',library:'Biblioteca clínica',site:'Locais de trabalho',prefs:'Preferências',help:'Suporte',review:'Atendimento',exames:'Preferências',condutas:'Preferências',combo:'Preferências',diagnosticos:'Preferências',comecar:'Primeiros passos'}
const navOrder=['home','mic','history','library','site','prefs','help']
const navIcon={home:'home',mic:'mic',history:'history',library:'library',site:'site',prefs:'prefs',help:'help'}
const ownPages=['library','site','prefs','help','exames','condutas','combo','diagnosticos','comecar']
let page='',shellReady=false
const homeOpen=()=>document.body.classList.contains('doctor-home-open')
const phase=()=>document.body.dataset.r3Phase||''
const privileged=()=>!!(window.currentProf?.is_admin||window.currentProf?.is_reviewer)
const mobile=()=>matchMedia('(max-width:820px)').matches
function busy(){
 try{if(window.nexaRadarTransport?.recording?.())return true}catch{}
 if(reviewing())return true
 const p=phase();return !!p&&p!=='pre'
}
function where(){
 if(page)return page
 if(homeOpen())return 'home'
 if(document.body.dataset.nexaStage==='history')return 'history'
 return 'mic'
}
function firstName(){const n=String(window.currentProf?.name||'').trim().replace(/^(dr\.?a?|dra\.?)\s+/i,'');return n.split(/\s+/)[0]||'Doutor(a)'}
function drawer(on){document.documentElement.classList.toggle('ce41-drawer',!!on);const r=sheets.get('Side');if(r){r.getElementById('nav').classList.toggle('show',!!on);r.getElementById('scrim').classList.toggle('show',!!on)}}
function showPage(k){
 if(!ownPages.includes(k))return navigate(k)
 if(k!=='condutas')rascunho=null
 if(k!=='combo')comboRasc=null
 page=k;closeBox();drawer(false);shell();scrollTo(0,0)
 const host=sheets.get('Page')?.host;if(host)host.scrollTop=0
}
function navigate(k){
 drawer(false)
 if(k==='logout'){byId('nfLogout')?.click();return}
 if(k==='admin'){if(privileged())byId('nfAuditor')?.click();return}
 if(k==='theme'){byId('nfThemeToggle')?.click();return}
 if(ownPages.includes(k))return showPage(k)
 page=''
 if(k==='home'){byId('nexaHomeNav')?.click();if(!homeOpen())document.body.classList.add('doctor-home-open')}
 else if(k==='history'){const native=document.querySelector('#nfSide [data-go="history"]');if(native)native.click();else window.nexaNavigateClinicalStage18131?.('history')}
 else if(k==='mic'){
   if(homeOpen()&&!busy())byId('nexaNewCaseBtn')?.click()
   else window.nexaNavigateClinicalStage18131?.('radar')
 }
 shell();if(withinVisit())render()   // textos editados em Preferências já valem ao voltar
 scrollTo(0,0)
}
const tools={protocols:'nfProtocols',calc:'nfCalc',models:'nfModels',radio:'nfRadio',ecg:'nfEcg',settings:'nfSettings'}
function openTool(k){const id=tools[k];if(!id)return;page='';shell();byId(id)?.click()}
function setFlowMode(k){if(flow()&&['continuous','soap'].includes(k)){flow().setMode(k);shell()}}
const sections=[['nexaFlowHistory','História e antecedentes'],['nexaFlowExam','Exame físico'],['nexaFlowAssessment','Avaliação'],['nexaFlowPlan','Condutas e documentos']]
function jump(k){const el=byId(sections[+k]?.[0]);if(el)el.scrollIntoView({behavior:'smooth',block:'start'})}
async function waitForState(confirmed,stillCurrent,timeout=20000){
 const until=Date.now()+timeout
 while(stillCurrent()&&Date.now()<until){
  if(confirmed())return true
  await new Promise(r=>setTimeout(r,150))
 }
 return false
}
// A tela pode crescer ou rolar no instante do toque e o botão sai de baixo do dedo: o navegador entrega o clique a outro elemento.
// Toque que começou no botão e não arrastou vale para esse botão. Um clique só: o desviado é cancelado.
const firmes='[data-ce41-bar],#nfTopProcess,#nfProcess,#nfTopEnd,#nfFinish'
let tocado=null
window.addEventListener('pointerdown',e=>{const el=e.isPrimary&&e.button===0&&e.target.closest?.(firmes);tocado=el?{el,x:e.clientX,y:e.clientY,t:e.timeStamp}:null},true)
window.addEventListener('pointercancel',()=>{tocado=null},true)
window.addEventListener('click',e=>{
 const t=tocado;if(!t||!e.isTrusted)return
 tocado=null
 if(e.detail===0||t.el.contains(e.target)||e.timeStamp-t.t>1000||Math.hypot(e.clientX-t.x,e.clientY-t.y)>10)return
 e.preventDefault();e.stopImmediatePropagation()
 if(t.el.isConnected&&!t.el.disabled&&t.el.getClientRects().length)t.el.click()
},true)
let concluding=false
async function conclude(){
 if(concluding||!validScope()||!reviewing())return
 concluding=true
 const who=account(),id=visit(),gen=revision
 const sameVisit=()=>validScope()&&account()===who&&visit()===id&&revision===gen
 const reset=byId('resetBtn'),outbox=window.nexaAuditOutbox18919
 let cleared=false
 const onReset=()=>{if(account()===who)cleared=true}
 try{
  const save=byId('updateHistoryBtn'),state=byId('saveState')
  if(!save||save.disabled||!state||!reset||!outbox?.beforeReset)
   return toast('Salvamento ou conclusão indisponível. Confira o atendimento e tente novamente.')
  if(state.textContent!=='salvando…')save.click()
  // Rede lenta não prende o médico: o reset nativo grava e confere a cópia local antes de limpar, e avisa se o servidor não confirmou.
  if(state.textContent==='salvando…')await waitForState(()=>state.textContent!=='salvando…',sameVisit)
  if(!sameVisit())return
  window.addEventListener('nexa:consultation-reset',onReset)
  // A mesma proteção do clique nativo permite aguardar também cancelamento e falhas.
  const warning=setTimeout(()=>{if(!cleared&&sameVisit())toast('Encerramento ainda em andamento. Aguarde a confirmação e mantenha a página aberta.')},60000)
  try{await outbox.beforeReset(reset)}finally{clearTimeout(warning)}
  if(!cleared){if(sameVisit())toast('Conclusão não confirmada. Confira o atendimento atual.');return}
  const sameAccount=()=>validScope()&&account()===who&&revision===gen+1
  if(await waitForState(()=>!reviewing()&&phase()==='pre',sameAccount)&&sameAccount())navigate('home')
  else if(sameAccount())toast('Atendimento concluído. Abra Início pelo menu.')
 }catch{if(sameVisit())toast('Conclusão não confirmada. Mantenha o atendimento aberto.')}
 finally{window.removeEventListener('nexa:consultation-reset',onReset);concluding=false}
}
const radarOn=()=>{try{return gate()?.capability('radar')?!!(defaults().radar??gate().isOn()):false}catch{return false}}
function sidebar(){
 const w=where(),on=w==='review'?'mic':['exames','condutas','combo','diagnosticos'].includes(w)?'prefs':w
 const items=navOrder.map(k=>b('nav:'+k,pageTitles[k],k===on?'on':'',navIcon[k])).join('')
 const admin=privileged()?b('nav:admin','Auditoria e administração','','eye'):''
 const name=window.currentProf?.name||''
 return `<aside class=side>${brand}${items}${admin}<div class=bottom><div class="row item"><span class=avatar>${esc((name[0]||'N').toUpperCase())}</span><div><b>${esc(name)}</b><small>Médico</small></div></div>${b('nav:logout','Sair','','out')}</div></aside>`
}
function helpPage(){
 const faq=[['Como começar?','Em Início, toque em Novo atendimento. Informe o paciente sobre a gravação e o uso de IA, marque o consentimento, escolha Contínuo ou SOAP Rápido e inicie a gravação.'],['Como encerrar?','Toque em Encerrar e depois em Transcrever e estruturar. Revise cada campo antes de copiar ou concluir.'],['O microfone não funciona','Permita o microfone para este site nas configurações do navegador e confira a entrada de áudio do dispositivo.'],['Onde está meu atendimento?','Histórico reúne as consultas salvas nesta conta. Uma consulta interrompida pode ser recuperada ao abrir o NEXA novamente.'],['Por que não vejo o Radar?','O Radar depende da liberação da sua conta e da escolha feita para o local ou para a consulta. Ele é apenas consultivo e nunca escreve no prontuário.'],['Como copiar?','Use Copiar ao lado de cada campo, a cópia por seção ou a barra inferior da revisão. A Cópia personalizada escolhe os campos.']]
 return heading('Suporte','Ajuda rápida para o uso diário.')+`<div class="box stack">${faq.map(([t,f])=>`<details><summary>${esc(t)}</summary><p>${esc(f)}</p></details>`).join('')}</div>`
}
function toolsBox(){
 const list=[['protocols','Protocolos','Biblioteca de protocolos clínicos','library'],['calc','Calculadoras','Escores de protocolos','pulse'],['models','Meu estilo','Modelos e preferências de escrita','prefs']]
 return `<div class=between><h2>Ferramentas clínicas</h2></div><div class="grid">${list.map(([k,t,s,i])=>`<button class=tile data-a="tool:${k}"><div class="between full"><span class=ico>${icon(i)}</span>${icon('arrow')}</div><b>${esc(t)}</b><small>${esc(s)}</small></button>`).join('')}</div>`
}
function pageHtml(k){
 if(k==='site')return sites()
 if(k==='prefs')return prefsPage()
 if(k==='help')return helpPage()
 if(k==='exames')return examesPage()
 if(k==='condutas')return condutasPage()
 if(k==='combo')return comboPage()
 if(k==='diagnosticos')return diagnosticosPage()
 if(k==='comecar')return comecarPage()
 return libraryPage()+toolsBox()
}
function homeDecor(){
 const home=byId('nexaDoctorHome');if(!home)return
 let greet=byId('ce41Greet')
 if(!greet){greet=document.createElement('div');greet.id='ce41Greet';home.prepend(greet)}
 const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'full'}).format(new Date())
 const g=`<h1>Olá, ${esc(firstName())}.</h1><p>${esc(date)}</p>`
 if(greet.innerHTML!==g)greet.innerHTML=g
 const hero=home.querySelector('.nexa-home-hero');if(!hero)return
 let copy=byId('ce41HeroCopy')
 if(!copy){copy=document.createElement('div');copy.id='ce41HeroCopy';hero.insertBefore(copy,byId('nexaNewCaseBtn'))}
 const going=busy()
 const sub=going?'Há uma consulta aberta. Retome para revisar ou concluir.':esc(defaults().mode)+(gate()?.capability('radar')?'　·　Radar '+(radarOn()?'ligado':'desligado'):'')
 const h=`<span class=ce41-tag>${esc(siteName())}</span><h2>${going?'Atendimento em andamento':'Seu próximo atendimento'}</h2><p>${sub}</p>`
 if(copy.innerHTML!==h)copy.innerHTML=h
 const btn=byId('nexaNewCaseBtn'),label=going?'Retomar atendimento':'Novo atendimento'
 if(btn&&btn.dataset.ce41!==label){btn.dataset.ce41=label;btn.innerHTML=`${icon(going?'arrow':'add')}<span>${label}</span>`}
 let conv=byId('ce41Convite')
 if(convidar()){if(!conv){conv=document.createElement('div');conv.id='ce41Convite';conv.innerHTML='<div><b>Deixe o NEXA com a sua cara</b><p>Ajuste seus exames físicos e condutas antes de começar.</p></div><button type=button>Personalizar</button>';conv.querySelector('button').onclick=()=>showPage('comecar');hero.after(conv)}}
 else conv?.remove()
 let note=byId('ce41HeroNote')
 if(!note){note=document.createElement('small');note.id='ce41HeroNote';note.textContent='Gravação somente com o consentimento do paciente';btn?.after(note)}
 const recent=byId('nexaRecentCases')?.closest('.nexa-home-card')
 if(recent&&!byId('ce41RecentHead')){
   const head=document.createElement('div');head.id='ce41RecentHead'
   head.innerHTML=`<h3>Atendimentos recentes</h3><button type=button>${icon('history')}<span>Ver histórico</span></button>`
   head.querySelector('button').onclick=()=>navigate('history')
   recent.querySelector('h3')?.replaceWith(head)
 }
}
// Um único gesto: encerra a gravação e chama o mesmo botão nativo de transcrição (uma chamada, como antes).
let ending=false
async function endAndProcess(){
 if(ending||!validScope()||!window.nexaRadarTransport?.recording?.())return;ending=true
 const who=account(),id=visit(),gen=revision
 const sameVisit=()=>validScope()&&account()===who&&visit()===id&&revision===gen
 try{
  byId('nfTopEnd')?.click()
  // O botão nativo só habilita após o áudio ficar disponível, inclusive no fallback em memória.
  const ready=()=>{const pb=byId('processBtn');return !!pb&&!pb.disabled&&!window.nexaRadarTransport?.recording?.()}
  if(await waitForState(ready,sameVisit)&&sameVisit()&&ready())byId('processBtn').click()
  else if(sameVisit()&&document.body.dataset.nexaProcessing!=='1')toast('Áudio ainda não disponível para transcrição. Mantenha a página aberta e confira o estado da gravação.')
 }catch{if(sameVisit())toast('Não foi possível iniciar a transcrição. Mantenha a página aberta e confira a gravação.')
 }finally{ending=false}
}
function liveDecor(){
 const live=byId('nexaFlowLive'),body=live?.querySelector('.nexa-flow-body');if(!body)return
 let box=byId('ce41Live')
 if(!box){
   box=document.createElement('div');box.id='ce41Live'
   box.innerHTML=`<div id=ce41PreTitle><h1>Novo atendimento</h1><p>Informe o paciente sobre a gravação e o uso de IA e inicie.</p><button type=button id=ce41SemIA>Paciente não autorizou: atender sem IA</button></div><div class=ce41-between><span class=ce41-chip id=ce41LivePill></span><div class=ce41-seg id=ce41Seg></div></div><div class=ce41-recbox><div class=ce41-between><div class=ce41-row><span class=ce41-ico>${icon('mic')}</span><div><b id=ce41RecState></b><small id=ce41RecSub></small></div><span id=ce41TimerSlot></span></div><div class="ce41-row" id=ce41Actions></div></div><div class=ce41-between><small id=ce41RecHint></small><div class=ce41-row id=ce41Minor></div></div></div>`
   body.prepend(box)
   box.addEventListener('click',e=>{if(e.target.closest('#ce41SemIA')){void ponte()?.atenderSemIA?.().then(ok=>{if(!ok)toast('Encerre a gravação antes.')});return}const t=e.target.closest('[data-ce41-mode]');if(t)setFlowMode(t.dataset.ce41Mode)})
 }
 // Os botões nativos do topo passam a morar na caixa de gravação (mesmos elementos, mesmos manipuladores).
 const timer=document.querySelector('#nfTop .nf-timer')||document.querySelector('#ce41TimerSlot .nf-timer')
 if(timer&&timer.parentElement!==byId('ce41TimerSlot'))byId('ce41TimerSlot').append(timer)
 if(!byId('ce41EndProcess')){const e=document.createElement('button');e.type='button';e.id='ce41EndProcess';e.innerHTML='<span>Encerrar e transcrever</span>';e.onclick=endAndProcess;byId('ce41Actions').append(e)}
 for(const id of ['nfTopPause','ce41EndProcess','nfTopProcess'])if(byId(id)&&byId(id).parentElement!==byId('ce41Actions'))byId('ce41Actions').append(byId(id))
 for(const id of reviewing()?['nfTopEnd']:['nfTopEnd','nfTopClear'])if(byId(id)&&byId(id).parentElement!==byId('ce41Minor'))byId('ce41Minor').append(byId(id))
 const endLabel='Encerrar sem transcrever';if(byId('nfTopEnd')&&byId('nfTopEnd').textContent!==endLabel)byId('nfTopEnd').textContent=endLabel
 const procLabel='Transcrever e estruturar';if(byId('nfTopProcess')&&byId('nfTopProcess').textContent!==procLabel)byId('nfTopProcess').textContent=procLabel
 const rec=(()=>{try{return !!window.nexaRadarTransport?.recording?.()}catch{return false}})()
 const paused=/Retomar/.test(byId('nfTopPause')?.textContent||'')
 const p=phase()
 const state=p==='pre'?'Pronto para iniciar':paused?'Pausado':rec?'Microfone ativo':p==='post'||p==='done'?'Gravação encerrada':'Atendimento'
 const subText=p==='pre'?'Confirme o consentimento e inicie a gravação':rec||paused?'Gravação autorizada pelo paciente':'Transcreva para estruturar a documentação'
 const set=(id,v)=>{const el=byId(id);if(el&&el.textContent!==v)el.textContent=v}
 set('ce41LivePill',siteName()+' · Consulta');set('ce41RecState',state);set('ce41RecSub',subText)
 set('ce41RecHint',gate()?.capability('radar')?'Radar consultivo · não escreve no prontuário':'Transcrição ao encerrar a gravação')
 const mode=flow()?.mode==='soap'?'soap':'continuous'
 const seg=`<button type=button data-ce41-mode=continuous class="${mode==='continuous'?'on':''}">Contínuo</button><button type=button data-ce41-mode=soap class="${mode==='soap'?'on':''}">SOAP Rápido</button>`
 if(byId('ce41Seg').innerHTML!==seg)byId('ce41Seg').innerHTML=seg
 document.body.dataset.ce41Rec=rec?'on':paused?'paused':'off'
}
// Copia uma parte do SOAP sem rolar a tela. O ✓ some se aquela parte mudar depois.
const PARTES={S:()=>flow().composeS(),O:()=>join([d.f[6]&&'SINAIS VITAIS: '+d.f[6],d.f[7]]),A:()=>d.f[8],cid:()=>dx().map(x=>x.cid).filter(Boolean).join(', '),P:()=>{const t=flow().composeP();return /\n\n(EXAMES|PRESCRIÇÃO):/.test(t)?t:join([d.f[9],fraseIA()])}}
const fraseIA=()=>ponte()?.fraseIA?.()||''
async function copiaParte(k){
 if(!withinVisit())return stale()
 syncFields();const id=d,t=formatCopy(PARTES[k]()||'')
 if(!t.trim())return toast('Nada preenchido nesta parte.')
 if(placeholders(t).length)return toast('Confira os parâmetros em aberto antes de copiar.')
 try{await navigator.clipboard.writeText(t);if(d===id){(d.copiado??={})[k]=t;marcaCopias();toast('Copiado')}}catch{if(d===id)toast('Cópia não confirmada. Selecione o texto manualmente.')}
}
function marcaCopias(){
 const bar=byId('ce41Bar');if(!bar||!d)return
 bar.querySelector('.ce41-soap').hidden=flow()?.mode!=='soap'
 for(const k of Object.keys(PARTES)){const el=bar.querySelector(`[data-ce41-bar="${k}"]`),ok=!!d.copiado?.[k]&&d.copiado[k]===formatCopy(PARTES[k]()||'');if(el.classList.contains('feito')!==ok)el.classList.toggle('feito',ok)}
}
function reviewDecor(){
 const head=byId('nexaReviewHeader');if(!head)return
 let mine=byId('ce41ReviewHead')
 if(!mine){
   mine=document.createElement('div');mine.id='ce41ReviewHead'
   mine.innerHTML=`<div class=ce41-between><div><h1>Revisão do atendimento</h1><p id=ce41ReviewSub></p></div><div class=ce41-row><span id=ce41ReviewTools></span><div class=ce41-seg id=ce41ReviewSeg></div></div></div><nav class=ce41-tabs>${sections.map(([,t],i)=>`<button type=button data-ce41-tab="${i}">${esc(t)}</button>`).join('')}</nav>`
   head.after(mine)
   mine.addEventListener('click',e=>{const t=e.target.closest('[data-ce41-tab]');if(t)jump(t.dataset.ce41Tab);const m=e.target.closest('[data-ce41-mode]');if(m)setFlowMode(m.dataset.ce41Mode)})
 }
 const timer=byId('nfTimer')?.textContent||''
 const sub=[siteName(),flow()?.mode==='soap'?'SOAP Rápido':'Contínuo',timer&&timer!=='00:00'?timer:''].filter(Boolean).join(' · ')
 if(byId('ce41ReviewSub').textContent!==sub)byId('ce41ReviewSub').textContent=sub
 const mode=flow()?.mode==='soap'?'soap':'continuous'
 const seg=`<button type=button data-ce41-mode=continuous class="${mode==='continuous'?'on':''}">Contínuo</button><button type=button data-ce41-mode=soap class="${mode==='soap'?'on':''}">SOAP Rápido</button>`
 if(byId('ce41ReviewSeg').innerHTML!==seg)byId('ce41ReviewSeg').innerHTML=seg
 const clear=byId('nfTopClear');if(clear&&clear.parentElement!==byId('ce41ReviewTools'))byId('ce41ReviewTools')?.append(clear)
 const final=byId('nexaFlowFinal')
 if(final&&!byId('ce41Bar')){
   const bar=document.createElement('div');bar.id='ce41Bar'
   bar.innerHTML=`<span class=ce41-soap><small>Copiar</small>${[['S','S'],['O','O'],['A','A'],['cid','CID'],['P','P']].map(([k,t])=>`<button type=button data-ce41-bar="${k}" title="${({S:'Subjetivo',O:'Sinais vitais e exame físico',A:'Hipóteses, sem CID',cid:'Todos os CIDs',P:'Condutas'})[k]}">${t}</button>`).join('')}</span><button type=button data-ce41-bar=copy>${icon('copy')}<span>Copiar tudo</span></button><button type=button data-ce41-bar=custom>Personalizar cópia</button><button type=button class=primary data-ce41-bar=conclude>${icon('check')}<span>Concluir atendimento</span></button>`
   bar.addEventListener('click',e=>{const t=e.target.closest('[data-ce41-bar]');if(!t)return;const k=t.dataset.ce41Bar
     if(k==='copy')byId('nexaFlowCopyAll')?.click()
     else if(k==='custom')action('customCopy')
     else if(PARTES[k])copiaParte(k)
     else conclude()})
   byId('nexaUnifiedFlow')?.after(bar)
 }
 marcaCopias()
 // A biblioteca antiga continua disponível, abaixo do texto: não fica mais entre os botões e o plano.
 const pick=document.querySelector('#conductBlock .conduct-picker'),txt=byId('conductRecordText');if(pick&&txt&&txt.compareDocumentPosition(pick)&Node.DOCUMENT_POSITION_PRECEDING)txt.after(pick)
 const cidBox=document.querySelector('#nexaFlowAssessment .nexa-assessment-assist'),adv=document.querySelector('#nexaFlowAssessment .nexa-legacy-exam-body');if(cidBox&&adv&&cidBox.parentElement!==adv)adv.prepend(cidBox)
}
function shell(){
 if(!shellReady||!validScope())return
 const w=where()
 document.body.dataset.ce41Page=w
 const side=sheets.get('Side');if(side){const html=sidebar();if(side.querySelector('#nav')?.dataset.html!==html){side.querySelector('#nav').innerHTML=html;side.querySelector('#nav').dataset.html=html}}
 const ms=byId('ce41MobileSite');if(ms){const t=siteName()+'  ▾';if(ms.textContent!==t)ms.textContent=t}
 const title=byId('ce41Title');if(title){const t=pageTitles[w]||'Atendimento';if(title.textContent!==t)title.textContent=t}
 const pg=sheets.get('Page')
 if(pg){pg.host.hidden=!page;if(page){const html=`<main><div class=stack>${pageHtml(page)}</div></main>`;if(pg.getElementById('pg').dataset.html!==html){pg.getElementById('pg').innerHTML=html;pg.getElementById('pg').dataset.html=html}}}
 for(const root of [side,pg])if(root)root.host.classList.toggle('dark',isDark())
 homeDecor();liveDecor();if(reviewing())reviewDecor();historyDecor()
}
function historyDecor(){
 const view=document.querySelector('#nexaStageHost .nexa-stage-view[data-stage="history"]');if(!view||byId('ce41HistHead'))return
 const head=document.createElement('div');head.id='ce41HistHead'
 head.innerHTML='<h1>Histórico</h1><p>Consultas salvas nesta conta e rascunhos recuperáveis.</p>'
 view.prepend(head)
}
function shellBoot(){
 mount('Side',document.body,'<style>@media(min-width:821px){.side{display:flex!important}#scrim{display:none!important}}@media(max-width:820px){.side{display:none}#nav.show .side{display:flex;box-shadow:none}}#scrim{display:none;position:fixed;inset:0;background:#08182177;z-index:4}#scrim.show{display:block}</style><div id=nav></div><div id=scrim data-a="drawer"></div>')
 mount('Page',document.body,'<div id=pg></div>')
 sheets.get('Page').host.hidden=true
 const top=byId('nfTop')
 if(top&&!byId('ce41Title')){const t=document.createElement('b');t.id='ce41Title';top.prepend(t);const m=document.createElement('button');m.type='button';m.id='ce41Menu';m.setAttribute('aria-label','Abrir navegação');m.innerHTML=icon('menu');m.onclick=()=>drawer(true);top.prepend(m)}
 const mh=document.querySelector('#nexaMobileHeader .nm-head-main')
 if(mh&&!byId('ce41MobileSite')){const sb=document.createElement('button');sb.type='button';sb.id='ce41MobileSite';sb.onclick=()=>action('switch');mh.insertBefore(sb,byId('nmTheme'))}
 // O menu do celular passa a abrir a navegação aprovada.
 byId('nmMenu')?.addEventListener('click',e=>{if(!validScope())return;e.preventDefault();e.stopImmediatePropagation();drawer(true)},true)
 document.addEventListener('click',e=>{
   if(e.target.closest?.('#nexaNewCaseBtn,#nexaHomeNav,[data-go],#nexaMobileBottomNav button,.nexa-recent-item'))page=''
 },true)
 window.addEventListener('nexa:consultation-reset',()=>{page=''})
 document.addEventListener('change',e=>{if(e.target?.closest?.('.field[data-key] textarea,#conductRecordText'))normalizeNative()},true)
 document.addEventListener('click',e=>{if(e.target?.closest?.('.field-copy-btn,[data-copy],#nexaFlowCopyAll,#copyFieldHdaBtn,[id^=copyField]'))normalizeNative()},true)
 shellReady=true
 setInterval(()=>{if(validScope()&&(busy()||homeOpen()))shell()},500)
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
