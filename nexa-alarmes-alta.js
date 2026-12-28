/* Sinais de alarme para a orientação de alta, por queixa (as 48 do Radar) e por CID.
 * Só sugestão: o médico vê, tira, acrescenta e confirma antes de entrar no plano (decisão do proprietário, 27/12/2026).
 * Base: os itens de alarme das fichas aprovadas do Radar (nexa-radar-roteiros.js, com as fontes de cada uma), em linguagem de orientação,
 * revistos em 27/12/2026 com os documentos de FONTES.
 * Os grupos por CID fora das 48 queixas ainda dependem da revisão do proprietário. */
(root=>{
'use strict'
const VERSAO='alarmes-alta/1.1'
const S={
avc:'fraqueza ou dormência de um lado do corpo|boca torta|fala enrolada|perda da visão|dor de cabeça súbita e intensa|convulsão|desmaio',
toracica:'dor no peito que volta ou piora|dor que vai para o braço ou a mandíbula|falta de ar|suor frio ou enjoo|desmaio|palpitação',
alergia:'falta de ar ou chiado|inchaço na boca ou na garganta|rouquidão ou dificuldade para engolir|vômitos ou dor abdominal|tontura ou desmaio|volta dos sintomas nos próximos 3 dias',
convulsao:'nova convulsão|crise com mais de 5 minutos|confusão ou sonolência que não passa|falta de ar após a crise|febre|dor de cabeça intensa|fraqueza de um lado do corpo',
dispneia:'piora da falta de ar|falta de ar em repouso|dor no peito|lábios arroxeados|tosse com sangue|desmaio|inchaço em uma perna',
tce:'vômitos repetidos|dor de cabeça que piora ou não melhora com remédio|sonolência excessiva ou dificuldade para acordar|confusão ou comportamento estranho|convulsão|fraqueza ou fala enrolada|visão dupla|sangue ou líquido claro pelo nariz ou ouvido',
cefaleia:'dor de cabeça súbita ou a pior da vida|febre com rigidez no pescoço ou manchas na pele|alteração da visão|fraqueza ou fala enrolada|dificuldade para andar|confusão ou sonolência|vômitos que não param|convulsão',
febreinf:'recusa de líquidos ou do peito|piora da febre ou do estado geral|respiração rápida ou com esforço|sonolência excessiva ou irritabilidade que não passa|pouca urina|manchas na pele|convulsão|vômitos que não param|sangue nas fezes',
dengue:'dor abdominal intensa e contínua|vômitos que não param|tontura ao levantar ou desmaio|qualquer sangramento|sonolência ou irritabilidade|pouca urina|falta de ar',
gripal:'falta de ar ou respiração rápida|dor no peito|febre por mais de 3 dias ou que volta|confusão ou sonolência|dificuldade para beber líquidos|pouca urina|lábios arroxeados',
geca:'sangue nas fezes|vômitos repetidos|piora da diarreia|muita sede ou boca seca|recusa de líquidos ou alimentos|pouca urina|sonolência ou confusão|febre persistente|dor abdominal forte',
dorabd:'dor que piora ou se fixa em um ponto|febre|vômitos que não param|parada de fezes e gases|barriga endurecida ou inchada|vômito com sangue ou fezes pretas|dificuldade para urinar|desmaio',
lombar:'fraqueza ou dormência nas duas pernas|dormência na região genital ou anal|dificuldade para urinar|perda do controle da urina ou das fezes|perda da sensibilidade sexual|febre|dor que piora mesmo em repouso',
colica:'febre ou calafrios|dor que não melhora com a medicação|vômitos que não param|parada ou grande redução da urina',
itu:'febre ou calafrios|dor nas costas ou no flanco|vômitos|sangue na urina|dificuldade para urinar|confusão ou sonolência',
garganta:'dificuldade para respirar|ruído ao respirar|dificuldade para engolir líquidos ou saliva|dificuldade para abrir a boca|inchaço no pescoço|voz abafada|febre persistente',
ouvido:'inchaço ou vermelhidão atrás da orelha|secreção ou perda da audição|dor de cabeça intensa|rigidez no pescoço|boca torta|tontura intensa|febre persistente',
tontura:'desmaio|fraqueza ou fala enrolada|visão dupla|dificuldade para andar|dor de cabeça intensa|dor no peito ou palpitação|vômito com sangue ou fezes pretas',
pa:'dor no peito|falta de ar|dor de cabeça intensa|alteração da visão|fraqueza ou fala enrolada|confusão',
membro:'dor que aumenta mesmo com a medicação|dedos frios ou roxos ou dormentes|perda de força ou de movimento|inchaço progressivo|imobilização apertada|febre|falta de ar',
pele:'vermelhidão que aumenta|febre ou calafrios|dor muito forte|bolhas ou manchas roxas|saída de pus|coração acelerado ou respiração rápida|tontura ou confusão',
olho:'piora ou perda da visão|dor intensa no olho|dor de cabeça com vômitos|incômodo intenso com a luz|uma pupila maior que a outra|inchaço ao redor do olho|secreção com pus',
sangramento:'sangramento que encharca um absorvente por hora|tontura ou desmaio|dor pélvica intensa|febre|suspeita de gravidez',
mental:'pensamentos de morte ou de se machucar|agitação intensa|ouvir vozes ou ver coisas|dor no peito|falta de ar|desmaio',
malestar:'dor no peito|falta de ar|desmaio|confusão ou sonolência|fraqueza de um lado do corpo|vômito com sangue ou fezes pretas|febre',
palpita:'palpitação que não passa|dor no peito|falta de ar|tontura intensa|desmaio',
hemdig:'sangramento que não para ou com coágulos|vômito com sangue|fezes pretas|tontura ao levantar|desmaio|dor abdominal intensa',
ictericia:'febre ou calafrios|dor abdominal intensa|confusão ou sonolência|vômito com sangue ou fezes pretas|manchas roxas ou sangramento|aumento da barriga',
azia:'dor no peito|suor frio ou falta de ar|vômito com sangue ou fezes pretas|dificuldade para engolir|vômitos que não param|dor abdominal intensa',
vomitos:'vômitos que não param|sangue no vômito|dor abdominal intensa|dificuldade para beber líquidos|pouca urina|dor de cabeça intensa|confusão ou sonolência',
constip:'parada de fezes e gases|barriga inchada|dor abdominal intensa|vômitos|sangue nas fezes|febre',
glicemia:'sonolência ou confusão|vômitos|dor abdominal|respiração rápida ou falta de ar|muita sede e muita urina|tremor ou suor frio|desmaio|glicemia muito alta ou abaixo de 70 mg/dL',
corrimento:'dor pélvica intensa ou que piora|febre|vômitos|sangramento vaginal intenso|suspeita de gravidez|tontura ou desmaio',
ist:'febre|dor pélvica ou abdominal|dor ou inchaço no testículo|manchas pelo corpo|feridas que aumentam|alteração da visão',
testiculo:'dor súbita no testículo|dor que dura mais de 1 hora|inchaço ou vermelhidão que aumenta|vômitos|febre|caroço na virilha que endurece ou não volta',
articular:'febre ou calafrios|dor que piora ou impede o movimento|inchaço ou vermelhidão que aumenta|outra articulação inchada|dificuldade para apoiar',
cervical:'febre com rigidez no pescoço|fraqueza ou dormência nos braços ou pernas|dificuldade para andar|perda do controle da urina ou das fezes|dor de cabeça súbita e intensa|dor no peito',
epistaxe:'sangramento que não para após 15 minutos de compressão|muito sangue descendo pela garganta|tontura ou desmaio|falta de ar|manchas roxas ou outros sangramentos',
sinusite:'inchaço ou vermelhidão ao redor do olho|alteração da visão|dor de cabeça intensa|rigidez no pescoço|confusão ou sonolência|febre persistente',
lesaopele:'febre|lesões que se espalham rápido|bolhas|feridas na boca ou nos genitais|lesão perto do olho|dor intensa|saída de pus',
intox:'sonolência ou confusão|falta de ar|convulsão|vômitos que não param|dor no peito|agitação ou tremor intenso|pensamentos de se machucar',
peconhento:'dor ou inchaço que aumenta|vômitos|suor intenso ou muita saliva|agitação ou sonolência|falta de ar|coração acelerado|pálpebra caída ou visão dupla|urina escura|sangramento',
agitacao:'nova agitação ou agressividade|confusão|febre|corpo rígido|convulsão|pensamentos de morte ou de ferir alguém|recusa de água ou da medicação',
exposicao:'febre|manchas na pele|vômitos após a medicação|pele ou olhos amarelados|dor pélvica|pensamentos de se machucar|risco à própria segurança',
febread:'falta de ar|confusão ou sonolência|rigidez no pescoço|vômitos que não param|pouca urina|manchas na pele|pele ou olhos amarelados|febre persistente',
gestante:'sangramento|perda de líquido|contrações regulares|redução dos movimentos do bebê|dor de cabeça intensa|alteração da visão|dor abdominal forte|inchaço súbito no rosto ou nas mãos|falta de ar ou dor no peito|febre|convulsão ou desmaio',
queimadura:'febre|dor que aumenta|vermelhidão ao redor|pus ou mau cheiro|dedos frios ou roxos ou dormentes|falta de ar ou rouquidão',
dente:'inchaço no rosto ou no pescoço|febre|dificuldade para abrir a boca|dificuldade para engolir ou respirar|inchaço ou dor no olho|dor que não melhora com a medicação',
// Grupos usados só pelo CID (fora das 48 queixas)
_resp:'piora da falta de ar|falta de ar em repouso|chiado que não melhora com a medicação|dor no peito|febre persistente ou que volta|tosse com sangue|confusão ou sonolência|lábios arroxeados',
_ferida:'vermelhidão ou inchaço que aumenta|pus ou mau cheiro|febre|sangramento que não para com compressão|abertura dos pontos|dormência ou perda de movimento',
_retencao:'nova dificuldade para urinar|dor forte na parte baixa da barriga|febre ou calafrios|sangue na urina|sonda que para de drenar',
_trauma:'falta de ar|dor no peito ou na barriga que aumenta|tosse com sangue|desmaio ou tontura|sangue na urina ou no vômito|vômitos|palidez ou suor frio',
_hernia:'caroço que endurece ou não volta|dor intensa no local|vômitos|parada de fezes e gases|vermelhidão no local|febre',
_anemia:'desmaio|falta de ar|dor no peito|palpitação|sangramento|cansaço que piora rapidamente',
_viral:'febre persistente|falta de ar|sonolência ou confusão|rigidez no pescoço|dor de cabeça intensa|lesões de pele com pus ou vermelhidão que aumenta|dificuldade para beber líquidos',
_neuro:'fraqueza ou dormência de um lado do corpo|boca torta ou fala enrolada|dor de cabeça súbita e intensa|alteração da visão|confusão ou sonolência|convulsão|desmaio',
_puerperio:'sangramento intenso ou com mau cheiro|febre|dor forte na barriga ou na cicatriz|vermelhidão ou secreção na cicatriz|dor de cabeça forte|alteração da visão|falta de ar ou dor no peito|dor ou inchaço em uma perna|pensamentos de se machucar ou de machucar o bebê',
_trombose:'falta de ar|dor no peito|tosse com sangue|desmaio|inchaço ou dor que aumenta na perna|sangramento com a medicação'
}
// CID (sem ponto) → lista. A primeira regra que casa vale; do específico para o geral.
const CID=[
[/^A0/,'geca'],[/^A1[5-9]/,'_resp'],[/^A46/,'pele'],[/^A5|^A6[0-4]/,'ist'],[/^A9[0-9]/,'dengue'],[/^B0/,'_viral'],[/^B1[5-9]/,'ictericia'],[/^B2[0-4]/,'febread'],[/^B(3[4]|2[5-7])/,'_viral'],[/^B(3[5-9]|8[5-9])/,'lesaopele'],[/^B5[0-4]/,'febread'],[/^B8[0-3]/,'geca'],
[/^D[56]/,'_anemia'],[/^E1[0-6]/,'glicemia'],[/^E86/,'geca'],
[/^F1[0-9]/,'intox'],[/^F(0|2|30|31)/,'agitacao'],[/^F/,'mental'],
[/^G4[01]/,'convulsao'],[/^G4[34]/,'cefaleia'],[/^G4[56]/,'avc'],[/^G51/,'avc'],[/^G5[46]/,'membro'],
[/^H0|^H[1-4]|^H5/,'olho'],[/^H8[1-3]/,'tontura'],[/^H[6-9]/,'ouvido'],
[/^I1[0-6]/,'pa'],[/^I2[0-5]/,'toracica'],[/^I26/,'_trombose'],[/^I4[4-9]/,'palpita'],[/^I(50|11|42)/,'dispneia'],[/^I6/,'avc'],[/^I8[0-2]/,'_trombose'],[/^I84/,'hemdig'],[/^I95/,'tontura'],
[/^J01/,'sinusite'],[/^J0[23]|^J36/,'garganta'],[/^J(0|1[01]|30)/,'gripal'],[/^J(1[2-8]|2[0-2]|4[0-7])/,'_resp'],[/^J32/,'sinusite'],
[/^K0/,'dente'],[/^K1[0-4]/,'dente'],[/^K2|^K3[01]/,'azia'],[/^K3[5-8]/,'dorabd'],[/^K4[0-6]/,'_hernia'],[/^K5[0-2]/,'geca'],[/^K590/,'constip'],[/^K(5[5-9]|6[0-3]|65)/,'dorabd'],[/^K(64|625|92)/,'hemdig'],[/^K7/,'ictericia'],[/^K8/,'dorabd'],
[/^L0/,'pele'],[/^L50/,'alergia'],[/^L[1-9]/,'lesaopele'],
[/^M(5[13]|545|54[3-9]|4)/,'lombar'],[/^M5(0|42)/,'cervical'],[/^M[01]|^M2[0-5]/,'articular'],[/^M(6|7)/,'membro'],
[/^N1[0-2]/,'itu'],[/^N2[0-3]/,'colica'],[/^N3[0-9]/,'itu'],[/^N40|^R33/,'_retencao'],[/^N4[1-9]|^N5/,'testiculo'],[/^N7/,'corrimento'],[/^N8[0-9]|^N9/,'sangramento'],
[/^O(8[5-9]|9[0-2]|72)/,'_puerperio'],[/^Z39/,'_puerperio'],[/^O/,'gestante'],[/^P/,'febreinf'],
[/^R0[05]/,'palpita'],[/^R07[0]/,'garganta'],[/^R07/,'toracica'],[/^R06/,'dispneia'],[/^R04/,'epistaxe'],[/^R10/,'dorabd'],[/^R11/,'vomitos'],[/^R17/,'ictericia'],[/^R2[1-3]/,'lesaopele'],[/^R3[0-1]/,'itu'],[/^R4[0-1]/,'malestar'],[/^R42|^R55/,'tontura'],[/^R4[4-6]/,'agitacao'],[/^R50/,'febread'],[/^R51/,'cefaleia'],[/^R53/,'malestar'],[/^R56/,'convulsao'],[/^R73/,'glicemia'],
[/^S[0-9]1|^T01|^T141/,'_ferida'],[/^S0/,'tce'],[/^S1/,'cervical'],[/^S(2|3[0-79])/,'_trauma'],[/^S/,'membro'],[/^T15/,'olho'],[/^T(2|3[0-2])/,'queimadura'],[/^T63/,'peconhento'],[/^T(3[6-9]|4|5|6)/,'intox'],[/^T78/,'alergia'],
[/^W5[3-5]/,'_ferida'],[/^Z20/,'exposicao'],[/^Z3[2-6]/,'gestante'],
// Sem regra própria: vale o sistema do capítulo do CID.
[/^G/,'_neuro'],[/^I/,'toracica'],[/^J/,'_resp'],[/^K/,'dorabd'],[/^L/,'lesaopele'],[/^M/,'articular'],[/^N/,'itu']
]
CID.splice(CID.findIndex(x=>x[1]==='palpita'&&x[0].source.includes('R0')),1,[/^R00/,'palpita'],[/^R05/,'gripal'])
// Quando não há hipótese nem CID: o médico escolhe o sistema.
const SISTEMAS=[['Neurológico','_neuro'],['Respiratório','_resp'],['Cardíaco','toracica'],['Abdominal','dorabd'],['Urinário','itu'],['Garganta','garganta'],['Ouvido','ouvido'],['Olhos','olho'],['Ortopédico','membro'],['Coluna','lombar'],['Pele','pele'],['Ferida ou sutura','_ferida'],['Ginecológico','sangramento'],['Gestante','gestante'],['Pós-parto','_puerperio'],['Psíquico','mental'],['Febre sem foco','febread']]
const lista=k=>S[k]?S[k].split('|'):[]
const porCid=c=>{const t=String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return /^[A-Z]\d\d/.test(t)?(CID.find(([re])=>re.test(t))||[])[1]||null:null}
/** itens: [{id?,cid?}] na ordem de importância; perfil: {faixa,gestante}. Junta sem repetir. */
function sinais(itens,perfil={}){
 const chaves=[...new Set((itens||[]).map(x=>S[x.id]?x.id:porCid(x.cid)).map(k=>k==='febread'&&['lactente','crianca'].includes(perfil.faixa)?'febreinf':k).filter(Boolean))]
 if(!chaves.length)return[]
 const l=[...new Set(chaves.flatMap(lista))]
 if(['lactente','crianca'].includes(perfil.faixa)&&!chaves.includes('febreinf')){if(!l.some(x=>/sonol/.test(x)))l.push('sonolência excessiva');if(!l.some(x=>/líquidos/.test(x)))l.push('recusa de líquidos ou do peito')}
 if(perfil.gestante==='sim'&&!chaves.includes('gestante'))for(const x of ['sangramento vaginal','perda de líquido','redução dos movimentos do bebê'])if(!l.includes(x))l.push(x)
 return l
}
// Prazo de reavaliação quando a fonte traz um; o médico troca com um toque.
const PRAZO={dengue:'dengue',itu:'48h',pele:'72h',_resp:'72h',ouvido:'72h',corrimento:'72h',garganta:'7d',sinusite:'7d'}
const chavesDe=itens=>(itens||[]).map(x=>x.sistema||(S[x.id]?x.id:porCid(x.cid))).filter(Boolean)
const prazo=itens=>{const l=chavesDe(itens).map(k=>PRAZO[k]);return ['dengue','48h','72h','7d'].find(x=>l.includes(x))||null}
// Documentos consultados em 27/12/2026. Sem entrada: vale a ficha aprovada do Radar, sem orientação de alta localizada.
const N='https://www.nhs.uk/conditions/'
const FONTES={
 avc:['Ministério da Saúde: sinais de alerta do AVC','https://www.gov.br/saude/pt-br/assuntos/noticias/2022/outubro/dia-mundial-do-avc-ministerio-da-saude-alerta-para-os-tipos-sintomas-e-prevencao'],
 _neuro:['Ministério da Saúde: sinais de alerta do AVC','https://www.gov.br/saude/pt-br/assuntos/noticias/2022/outubro/dia-mundial-do-avc-ministerio-da-saude-alerta-para-os-tipos-sintomas-e-prevencao'],
dengue:['Ministério da Saúde: fluxograma do manejo clínico da dengue','https://www.gov.br/saude/pt-br/composicao/svsa/coes/arboviroses/publicacoes/fluxograma-do-manejo-clinico-da-dengue.pdf'],
gripal:['Ministério da Saúde: Guia de Influenza 2023','https://goias.gov.br/saude/wp-content/uploads/sites/34/2012/06/guia_tratamento-influenza-2023-d45.pdf'],
geca:['Ministério da Saúde: cartaz de manejo da diarreia','https://goias.gov.br/saude/wp-content/uploads/sites/34/2013/08/cartaz-do-manejo-de-paciente-com-diarreia-aguda-fb3.pdf'],
febreinf:['Ministério da Saúde: Manual AIDPI Criança 2017','https://sis.unileao.edu.br/uploads/3/BIBLIOTECA-DIGITAL/AIDPI_2017.pdf'],
gestante:['Ministério da Saúde: Caderneta Brasileira da Gestante','https://www.gov.br/saude/pt-br/composicao/saps/publicacoes/cadernetas-e-cartoes/caderneta-brasileira-da-gestante.pdf'],
peconhento:['Ministério da Saúde: protocolo de acidentes escorpiônicos 2026','https://www.gov.br/saude/pt-br/assuntos/pcdt/a/acidentes-escorpionicos'],
_puerperio:['Ministério da Saúde: Caderneta Brasileira da Gestante','https://www.gov.br/saude/pt-br/composicao/saps/publicacoes/cadernetas-e-cartoes/caderneta-brasileira-da-gestante.pdf'],
tce:['Cambridge University Hospitals: folheto de trauma de crânio','https://www.cuh.nhs.uk/patient-information/adult-head-injury/'],
alergia:['NICE: anafilaxia (reação em até 72 h) e NHS','https://nice.org.uk/guidance/CG134/chapter/recommendations'],
itu:['NICE NG109 e NHS: infecção urinária','https://www.nice.org.uk/guidance/ng109/chapter/Recommendations'],
cefaleia:['NHS: dor de cabeça',N+'headaches/'],lombar:['NHS: dor nas costas',N+'back-pain/'],toracica:['NHS: dor no peito',N+'chest-pain/'],palpita:['NHS: palpitações',N+'heart-palpitations/'],
_resp:['NHS: pneumonia e crise de asma',N+'pneumonia/'],dispneia:['NHS: pneumonia e crise de asma',N+'pneumonia/'],_trombose:['NHS: trombose venosa',N+'deep-vein-thrombosis-dvt/'],
dorabd:['NHS: dor abdominal',N+'stomach-ache/'],vomitos:['NHS: diarreia e vômitos',N+'diarrhoea-and-vomiting/'],colica:['NHS: cálculo renal',N+'kidney-stones/'],_hernia:['NHS: hérnia',N+'hernia/'],testiculo:['NHS: dor no testículo',N+'testicle-pain/'],azia:['NHS: indigestão',N+'indigestion/'],constip:['NHS: constipação',N+'constipation/'],hemdig:['NHS: sangramento retal e vômito com sangue',N+'rectal-bleeding/'],
pele:['NHS: celulite',N+'cellulitis/'],_ferida:['NHS: cortes',N+'cuts-and-grazes/'],garganta:['NHS: dor de garganta',N+'sore-throat/'],ouvido:['NHS: dor de ouvido',N+'earache/'],sinusite:['NHS: sinusite',N+'sinusitis-sinus-infection/'],epistaxe:['NHS: sangramento nasal',N+'nosebleed/'],dente:['NHS: abscesso dentário',N+'dental-abscess/'],
olho:['NHS: olho vermelho',N+'red-eye/'],convulsao:['NHS: convulsão',N+'what-to-do-if-someone-has-a-seizure-fit/'],glicemia:['NHS: cetoacidose e hipoglicemia',N+'diabetic-ketoacidosis/'],corrimento:['NHS: doença inflamatória pélvica',N+'pelvic-inflammatory-disease-pid/'],articular:['NHS: artrite séptica',N+'septic-arthritis/'],
membro:['NHS: fratura e entorse',N+'broken-arm-or-wrist/'],pa:['NHS: pressão alta',N+'high-blood-pressure/'],_trauma:['NHS: costela quebrada',N+'broken-or-bruised-ribs/'],tontura:['NHS: desmaio',N+'fainting/']
}
const fontesDe=itens=>{const l=[...new Set(chavesDe(itens))];return l.length&&l.every(k=>FONTES[k])?l.map(k=>FONTES[k]):[]}
const api={VERSAO,S,SISTEMAS,PRAZO,prazo,FONTES,porCid,sinais,lista,fontesDe}
root.NexaAlarmesAlta=api;if(typeof module==='object'&&module.exports)module.exports=api
})(typeof window!=='undefined'?window:globalThis)
