/* NEXA Radar 3.3 — local, structured, versioned library of clinical pathways ("roteiros") by complaint.
 * Hybrid architecture: this library is the PRIORITY source of questions (origin 'library'); remote AI is only complementary
 * (interpretation, ambiguity, unforeseen situations) and can never add a question outside an activated pathway (see engine: aiItems).
 * Pure data + pure functions: no network, no DOM, no clinical conclusions. Questions are prompts for the physician, never findings.
 * Pathways whose `engine` is 'reused' keep the already validated engine pack (respiratory, GI, headache, back, joint, trauma, limb);
 * the library describes them (activation, alerts, exam reminders, references) and a test pins that the engine really emits them.
 * Pathways with `engine:'library'` (neck, myalgia, contusion) are materialised into engine concepts/packs from this file.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NexaRadarPathways=api})(globalThis,()=>{
 'use strict';
 const LIBRARY_ID='nexa.radar.pathways', LIBRARY_VERSION='1.0.0';
 const MAX_PRIORITY_VISIBLE=3;   // visual limit of simultaneous priority questions (enforced by the UI; pinned by tests)
 const RESPONSE_TYPES=['binary','mixed','descriptive','numeric','pain','exam'];
 // ---- concepts introduced by the library (engine registers them) --------------------------------------------------------------
 // pattern: source of a RegExp applied to accent-stripped lowercase text. section: documentation destination of the (consultive) item.
 const concepts=[
  {id:'neck',label:'Cervicalgia',pattern:'cervicalgia|dor (?:cervical|no pescoco|na nuca)|torcicolo|dor na cervical',section:'hda',type:'boolean'},
  {id:'myalgia',label:'Mialgia',pattern:'mialgia\\w*|dor muscular|dores? (?:musculares|no corpo todo)|dor nos musculos',section:'hda',type:'boolean'},
  {id:'contusion',label:'Contusão',pattern:'contus\\w+|pancada|(?:levou|sofreu) (?:uma )?batida|hematoma|equimose|roxo no local',section:'hda',type:'boolean'},
  {id:'neckRadicular',label:'Irradiação para membro superior / parestesia',pattern:'(?:cervical|pescoco|nuca).{0,60}(?:formigamento|dormencia|irradi\\w*).{0,30}(?:braco|mao|dedos)|(?:formigamento|dormencia).{0,30}(?:braco|mao|dedos)',section:'hda',type:'boolean'},
  {id:'neckSystemic',label:'Sinais sistêmicos ou história oncológica',pattern:'perda de peso|historia de cancer|neoplasia|uso de drogas injetaveis|imunossupre\\w*',section:'hda',type:'boolean'},
  {id:'darkUrine',label:'Urina escura / colúrica',pattern:'urina (?:escura|cor de coca|cor de cha|colurica)|colurea',section:'hda',type:'boolean'},
  {id:'muscleWeakness',label:'Fraqueza muscular',pattern:'fraqueza (?:muscular|nas pernas|nos bracos|generalizada)|nao consegue levantar',section:'hda',type:'boolean'},
  {id:'myotoxic',label:'Uso de estatina ou outro agente miotóxico',pattern:'estatina|sinvastatina|atorvastatina|rosuvastatina|fibrato|colchicina|esforco intenso|exercicio intenso|corrida|treino',section:'medicacoes',type:'text'},
  {id:'compartment',label:'Dor desproporcional ou tensão local',pattern:'dor desproporcional|tensao (?:local|no membro)|membro tenso|dor ao movimentar passivamente',section:'hda',type:'boolean'},
  {id:'neckRom',label:'Amplitude de movimento cervical',pattern:'amplitude (?:de movimento )?cervical.{0,30}(?:livre|limitad\\w*|reduzid\\w*|preservad\\w*)|rotacao cervical.{0,25}(?:livre|limitad\\w*)',section:'exame_fisico',type:'text'},
  {id:'neckNeuro',label:'Força, reflexos e sensibilidade de membros superiores',pattern:'(?:forca|reflexos?|sensibilidade).{0,25}(?:membros? superiores?|bracos?).{0,25}(?:preservad\\w*|normal|alterad\\w*|simetric\\w*)|spurling',section:'exame_fisico',type:'text'},
  {id:'muscleExam',label:'Força e palpação muscular',pattern:'(?:forca|palpacao) muscular.{0,25}(?:preservad\\w*|normal|alterad\\w*|dolorosa|indolor)|sem fraqueza ao exame',section:'exame_fisico',type:'text'},
  {id:'contusionExam',label:'Inspeção local: hematoma, equimose e edema',pattern:'(?:hematoma|equimose|edema).{0,40}(?:local|regiao|presente|ausente|visivel)|inspecao local',section:'exame_fisico',type:'text'}
 ];
 // ---- pathways -----------------------------------------------------------------------------------------------------------------
 // questions: id = engine concept id. priority: critical|high|moderate|low. type: response type (RESPONSE_TYPES). dependsOn: the question is only
 // relevant when the listed concept is NOT already known absent. ask/reason: library wording (used for library-materialised concepts).
 const q=(id,priority,type,reason,extra={})=>({id,priority,type,reason,...extra});
 const pathways=[
  {id:'pw.cefaleia',version:'1.0.0',title:'Cefaleia',engine:'reused',contextId:'headache',painful:true,
   activation:{concepts:['headache'],hypothesisCodes:['R51','G43','G44'],text:'cefaleia|dor de cabeca|enxaqueca'},
   questions:[q('sudden','critical','binary','Início súbito com pico imediato muda a investigação.'),q('focal','critical','mixed','Déficit focal exige avaliar causa secundária.'),q('fever','high','binary','Febre associada é contextual, sobretudo com meningismo.'),q('meningism','high','exam','Sinais meníngeos.'),q('trauma','high','binary','Trauma recente.'),q('headachePattern','high','mixed','Mudança de padrão.'),q('intensity','moderate','pain','Intensidade padronizada.'),q('onset','high','descriptive','Início e duração.')],
   examReminders:['meningism','focal'],redFlags:['sudden','focal','meningism','headachePattern'],
   references:[{id:'ref.ichd3',cite:'Headache Classification Committee of the IHS. ICHD-3. Cephalalgia 2018;38(1):1-211.'},{id:'ref.snnoop10',cite:'Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144.'}]},
  {id:'pw.lombalgia',version:'1.0.0',title:'Lombalgia',engine:'reused',contextId:'back',painful:true,
   activation:{concepts:['back'],hypothesisCodes:['M54.5','M54.4'],text:'lombalgia|dor lombar|dor nas costas'},
   questions:[q('saddle','critical','binary','Anestesia em sela.'),q('retention','critical','binary','Retenção urinária ou alteração esfincteriana.'),q('weakness','critical','binary','Fraqueza progressiva.'),q('fever','high','binary','Febre com lombalgia.'),q('trauma','high','binary','Trauma.'),q('backRedSystemic','high','mixed','Fatores de risco específicos.'),q('intensity','moderate','pain','Intensidade padronizada.')],
   examReminders:['neurovascular'],redFlags:['saddle','retention','weakness'],
   references:[{id:'ref.acp2017',cite:'Qaseem A et al. Noninvasive treatments for acute, subacute, and chronic low back pain: ACP guideline. Ann Intern Med 2017;166(7):514-530.'},{id:'ref.nice59',cite:'NICE NG59. Low back pain and sciatica in over 16s. 2016 (updated).'}]},
  {id:'pw.cervicalgia',version:'1.0.0',title:'Cervicalgia',engine:'library',contextId:'neck',painful:true,
   activation:{concepts:['neck'],hypothesisCodes:['M54.2'],text:'cervicalgia|dor cervical|torcicolo|dor no pescoco'},
   questions:[
    q('trauma','critical','binary','Trauma recente muda a avaliação da coluna cervical.',{dependsOn:null}),
    q('focal','critical','mixed','Déficit neurológico focal exige reavaliação.'),
    q('weakness','critical','binary','Fraqueza progressiva sugere comprometimento neurológico.'),
    q('fever','high','binary','Febre com dor cervical/rigidez exige considerar causa infecciosa.'),
    q('meningism','high','exam','Rigidez de nuca / sinais meníngeos.'),
    q('neckRadicular','high','mixed','Irradiação para membro superior sugere componente radicular.'),
    q('neckSystemic','moderate','mixed','Perda de peso, neoplasia ou imunossupressão alteram o risco.'),
    q('intensity','moderate','pain','Intensidade padronizada.'),
    q('onset','moderate','descriptive','Início e duração.'),
    q('neckRom','moderate','exam','Lembrete: amplitude de movimento cervical.'),
    q('neckNeuro','moderate','exam','Lembrete: força, reflexos e sensibilidade de membros superiores.')],
   ask:{neckRadicular:'Há irradiação para o braço, formigamento ou dormência?',neckSystemic:'Há perda de peso, história oncológica ou imunossupressão?',neckRom:'Amplitude de movimento cervical.',neckNeuro:'Força, reflexos e sensibilidade dos membros superiores.'},
   examReminders:['neckRom','neckNeuro','meningism'],redFlags:['trauma','focal','weakness','meningism','neckSystemic'],
   references:[{id:'ref.jospt2017',cite:'Blanpied PR et al. Neck pain: revision 2017. J Orthop Sports Phys Ther 2017;47(7):A1-A83.'}]},
  {id:'pw.artralgia',version:'1.0.0',title:'Artralgia',engine:'reused',contextId:'jointPain',painful:true,
   activation:{concepts:['jointPain'],hypothesisCodes:['M25'],text:'artralgia|dor articular|dor no joelho|dor no ombro'},
   questions:[q('fever','high','binary','Febre com articulação dolorosa.'),q('jointHot','high','binary','Calor ou hiperemia articular.'),q('jointRange','high','mixed','Limitação de mobilidade.'),q('weightBearing','high','mixed','Apoio e marcha.'),q('jointEffusion','high','exam','Derrame articular.'),q('trauma','high','binary','Trauma.'),q('intensity','moderate','pain','Intensidade padronizada.')],
   examReminders:['jointHot','jointRange','jointEffusion'],redFlags:['fever','jointHot'],
   references:[{id:'ref.margaretten2007',cite:'Margaretten ME et al. Does this adult patient have septic arthritis? JAMA 2007;297(13):1478-1488.'}]},
  {id:'pw.mialgia',version:'1.0.0',title:'Mialgia',engine:'library',contextId:'myalgia',painful:true,
   activation:{concepts:['myalgia'],hypothesisCodes:['M79.1'],text:'mialgia|dor muscular|dores musculares'},
   questions:[
    q('darkUrine','critical','binary','Urina escura associada a dor muscular exige considerar rabdomiólise.'),
    q('muscleWeakness','critical','binary','Fraqueza muscular altera a gravidade.'),
    q('fever','high','binary','Febre contextualiza causa infecciosa/inflamatória.'),
    q('myotoxic','high','mixed','Estatinas, fibratos, colchicina ou esforço intenso são contexto relevante.'),
    q('intensity','moderate','pain','Intensidade padronizada.'),
    q('onset','moderate','descriptive','Início e duração.'),
    q('muscleExam','moderate','exam','Lembrete: força e palpação muscular.')],
   ask:{darkUrine:'A urina está escura ou cor de chá?',muscleWeakness:'Há fraqueza muscular?',myotoxic:'Usa estatina, fibrato, colchicina ou fez esforço físico intenso recente?',muscleExam:'Força e palpação muscular.'},
   examReminders:['muscleExam'],redFlags:['darkUrine','muscleWeakness'],
   references:[{id:'ref.zutt2014',cite:'Zutt R et al. Rhabdomyolysis: review of the literature. Neuromuscul Disord 2014;24(8):651-659.'}]},
  {id:'pw.entorse',version:'1.0.0',title:'Entorse',engine:'reused',contextId:'trauma',painful:true,
   activation:{concepts:['trauma'],text:'entorse|torceu|torcao|inversao|eversao'},
   questions:[q('mechanism','high','descriptive','Mecanismo.'),q('weightThen','high','mixed','Apoio logo após o trauma.'),q('fourSteps','high','mixed','Quatro passos.'),q('malleoli','high','exam','Palpação dos maléolos.'),q('midfoot','high','exam','Navicular e base do 5º metatarso.'),q('neurovascular','high','exam','Avaliação neurovascular distal.'),q('intensity','moderate','pain','Intensidade padronizada.')],
   examReminders:['malleoli','midfoot','neurovascular'],redFlags:['deformity','neurovascular'],
   references:[{id:'ref.ottawa1993',cite:'Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132.'},{id:'ref.bachmann2003',cite:'Bachmann LM et al. Accuracy of Ottawa ankle rules to exclude fractures. BMJ 2003;326:417.'}]},
  {id:'pw.contusao',version:'1.0.0',title:'Contusão',engine:'library',contextId:'contusion',painful:true,
   activation:{concepts:['contusion'],hypothesisCodes:['S20','S30','S40','S50','S60','S70','S80','S90'],text:'contusao|pancada|hematoma|equimose'},
   questions:[
    q('mechanism','high','descriptive','Mecanismo e energia do trauma.'),
    q('compartment','critical','binary','Dor desproporcional ou tensão local sugere avaliar síndrome compartimental.'),
    q('anticoagulant','high','binary','Anticoagulante aumenta risco de hematoma expansivo.'),
    q('wound','high','binary','Ferida aberta ou exposição.'),
    q('neurovascular','high','exam','Avaliação neurovascular distal.'),
    q('weightBearing','moderate','mixed','Limitação funcional.'),
    q('intensity','moderate','pain','Intensidade padronizada.'),
    q('contusionExam','moderate','exam','Lembrete: inspeção local.')],
   ask:{compartment:'A dor é desproporcional ou há tensão local no membro?',contusionExam:'Inspeção local: hematoma, equimose e edema.'},
   examReminders:['contusionExam','neurovascular'],redFlags:['compartment','anticoagulant'],
   references:[{id:'ref.keudell2015',cite:'von Keudell AG et al. Diagnosis and treatment of acute extremity compartment syndrome. Lancet 2015;386(10000):1299-1310.'}]},
  {id:'pw.trauma-extremidades',version:'1.0.0',title:'Trauma de extremidades',engine:'reused',contextId:'trauma',painful:true,
   activation:{concepts:['trauma','limb'],text:'(?:trauma|queda|pancada).{0,60}(?:braco|perna|joelho|tornozelo|pe|mao|punho|cotovelo|ombro|membro)'},
   questions:[q('mechanism','high','descriptive','Mecanismo.'),q('neurovascular','high','exam','Neurovascular distal.'),q('deformity','high','exam','Deformidade.'),q('wound','high','binary','Ferida aberta.'),q('anticoagulant','high','binary','Anticoagulante.'),q('jointRange','moderate','mixed','Amplitude.'),q('weightBearing','moderate','mixed','Apoio.'),q('pulses','high','exam','Pulsos.'),q('perfusion','high','exam','Perfusão.'),q('intensity','moderate','pain','Intensidade padronizada.')],
   examReminders:['neurovascular','deformity','pulses','perfusion'],redFlags:['deformity','neurovascular'],
   references:[{id:'ref.atls10',cite:'American College of Surgeons. ATLS Student Course Manual, 10th ed. 2018.'},{id:'ref.ottawaknee',cite:'Stiell IG et al. Decision rules for the use of radiography in acute knee injuries. JAMA 1996;275(8):611-615.'}]},
  // existing contexts, reused as they are
  {id:'pw.respiratorio',version:'1.0.0',title:'Contexto respiratório',engine:'reused',contextId:'respiratory',painful:false,
   activation:{concepts:['respiratory'],hypothesisCodes:['J00','J20','J40','J45','J18'],text:'tosse|falta de ar|chiado'},
   questions:[q('dyspnea','critical','binary','Dispneia.'),q('spo2','critical','numeric','Saturação.'),q('effort','high','exam','Esforço respiratório.'),q('rr','high','numeric','Frequência respiratória.'),q('fever','high','binary','Febre.'),q('auscultation','high','exam','Ausculta.')],
   examReminders:['auscultation','effort'],redFlags:['dyspnea','spo2','effort'],
   references:[{id:'ref.news2',cite:'Royal College of Physicians. National Early Warning Score (NEWS) 2. 2017.'}]},
  {id:'pw.gastrointestinal',version:'1.0.0',title:'Contexto gastrointestinal',engine:'reused',contextId:'diarrhea',painful:false,
   activation:{concepts:['diarrhea'],hypothesisCodes:['A09'],text:'diarreia|gastroenterite'},
   questions:[q('stoolBlood','high','binary','Sangue nas fezes.'),q('hydration','high','exam','Hidratação.'),q('oralTolerance','high','mixed','Via oral.'),q('urineOutput','high','mixed','Diurese.'),q('fever','high','binary','Febre.'),q('giVomiting','high','mixed','Vômitos.')],
   examReminders:['hydration'],redFlags:['stoolBlood','severeAbdominalPain'],
   references:[{id:'ref.idsa2001',cite:'Guerrant RL et al. Practice guidelines for the management of infectious diarrhea. Clin Infect Dis 2001;32(3):331-351.'}]}
 ];
 const order={neck:['trauma','focal','weakness','fever','meningism','neckRadicular','neckSystemic','onset','intensity'],
              myalgia:['darkUrine','muscleWeakness','fever','myotoxic','onset','intensity'],
              contusion:['compartment','mechanism','anticoagulant','wound','neurovascular','weightBearing','intensity']};
 // ---- derived tables consumed by the engine -----------------------------------------------------------------------------------
 const libPathways=pathways.filter(p=>p.engine==='library');
 const ask={},reasonById={};
 for(const p of pathways)for(const [k,v] of Object.entries(p.ask||{}))ask[k]=v;
 const libPacks=libPathways.map(p=>{const by=pr=>p.questions.filter(x=>x.priority===pr).map(x=>x.id);
  for(const x of p.questions)reasonById[p.contextId+':'+x.id]=x.reason;
  return {id:p.contextId,critical:by('critical'),high:by('high'),moderate:by('moderate').concat(by('low')),pathway:p.id,pathwayVersion:p.version}});
 const paintCtx=new Set(pathways.filter(p=>p.painful).map(p=>p.contextId));
 const hypothesisHints={};for(const p of libPathways){const codes=(p.activation.hypothesisCodes||[]).map(c=>c.toLowerCase().replace('.','[.]?'));hypothesisHints[p.contextId]=new RegExp('\\b(?:'+codes.join('|')+')\\b|'+p.activation.text,'')}
 // ---- pain intensity: qualitative and numeric are SEPARATE facts (never converted into each other) ----------------------------
 const PAIN_LEVELS=[{id:'fraca',label:'FRACA'},{id:'moderada',label:'MODERADA'},{id:'forte',label:'FORTE'}];
 const nrm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
 /** Reads what was literally said. Two independent outputs; null when nothing was said. No conversion either way. */
 function painFromText(text=''){
  const t=nrm(text),out={qualitative:null,numeric:null};
  const num=t.match(/\b(\d{1,2})\s*(?:\/|de|em)\s*10\b|(?:nota|escala|intensidade)[^.\d]{0,25}\b(\d{1,2})\b/);
  const n=num?Number(num[1]??num[2]):null;
  if(n!==null&&n>=0&&n<=10)out.numeric={value:n,evidence:num[0].trim()};
  const ql=t.match(/\bdor\s+(?:\w+\s+){0,2}?(leve|fraca|moderada|forte|intensa|insuportavel)\b|\b(?:de|com)\s+intensidade\s+(leve|fraca|moderada|forte|intensa)\b/);
  const w=ql&&(ql[1]||ql[2]);
  if(w)out.qualitative={value:/^(?:leve|fraca)$/.test(w)?'fraca':w==='moderada'?'moderada':'forte',evidence:ql[0].trim()};
  return out;
 }
 /** Normalises a manual pain entry. Each part is optional and kept apart; the numeric 0 means "no pain" and is never inferred. */
 function painRecord({qualitative,numeric,complement}={},{origin='physician_manual',at=new Date().toISOString()}={}){
  const rec={};
  if(qualitative!==undefined&&qualitative!==null&&qualitative!==''){
   const v=nrm(qualitative);if(!PAIN_LEVELS.some(l=>l.id===v))throw new Error('Intensidade qualitativa inválida.');
   rec.qualitative={value:v,origin,at};
  }
  if(numeric!==undefined&&numeric!==null&&numeric!==''){
   const n=Number(numeric);if(!Number.isInteger(n)||n<0||n>10)throw new Error('A escala numérica vai de 0 a 10.');
   rec.numeric={value:n,origin,at};
  }
  if(complement&&String(complement).trim())rec.complement={text:String(complement).trim().slice(0,500),origin,at};
  if(!rec.qualitative&&!rec.numeric&&!rec.complement)throw new Error('Informe a intensidade (fraca, moderada, forte ou 0 a 10).');
  return rec;
 }
 // ---- library integrity --------------------------------------------------------------------------------------------------------
 function validate(engineConcepts){
  const errs=[],seen=new Set();
  for(const p of pathways){
   if(!/^pw\.[a-z0-9-]+$/.test(p.id))errs.push(p.id+': id');
   if(seen.has(p.id))errs.push(p.id+': duplicate id');seen.add(p.id);
   if(!/^\d+\.\d+\.\d+$/.test(p.version))errs.push(p.id+': version');
   if(!p.references?.length)errs.push(p.id+': references');
   if(!p.redFlags?.length)errs.push(p.id+': redFlags');
   if(!p.examReminders?.length)errs.push(p.id+': examReminders');
   if(!p.activation?.concepts?.length&&!p.activation?.text)errs.push(p.id+': activation');
   const ids=new Set();
   for(const x of p.questions){
    if(ids.has(x.id))errs.push(p.id+': redundant question '+x.id);ids.add(x.id);
    if(!RESPONSE_TYPES.includes(x.type))errs.push(p.id+': type '+x.id);
    if(!['critical','high','moderate','low'].includes(x.priority))errs.push(p.id+': priority '+x.id);
    if(engineConcepts&&!engineConcepts[x.id])errs.push(p.id+': unknown concept '+x.id);
   }
   for(const e of p.examReminders)if(engineConcepts&&!engineConcepts[e])errs.push(p.id+': exam concept '+e);
  }
  return errs;
 }
 const byContext=id=>pathways.filter(p=>p.contextId===id);
 /** Activation by text/hypothesis for display and records (the engine decides questions; this only names the pathways). */
 function match({text='',hypothesis='',activeContexts=[]}={}){
  const t=nrm(text),h=nrm(hypothesis);
  return pathways.filter(p=>activeContexts.includes(p.contextId)&&(p.activation.concepts.some(c=>activeContexts.includes(c))||new RegExp(p.activation.text).test(t)||(p.activation.hypothesisCodes||[]).some(c=>h.includes(c.toLowerCase().replace('.','')))))
   .filter(p=>p.id!=='pw.entorse'||/entorse|torceu|torcao|inversao|eversao/.test(t))
   .filter(p=>p.id!=='pw.trauma-extremidades'||new RegExp(p.activation.text).test(t));
 }
 const ref=p=>({pathway:p.id,version:p.version});
 return Object.freeze({LIBRARY_ID,LIBRARY_VERSION,MAX_PRIORITY_VISIBLE,RESPONSE_TYPES,PAIN_LEVELS,pathways,concepts,ask,order,packs:libPacks,reason:reasonById,paintCtx,hypothesisHints,
  painFromText,painRecord,validate,match,byContext,ref});
});
