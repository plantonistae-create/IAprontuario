// Catalogs for the S7.9 diverse synthetic generator. ORIGINAL, fictitious content. Brand names are public trade names used only as spoken-variant vocabulary
// (written lowercase: an ASR-style transcript, and it keeps the name-PII heuristic from firing on trade names). NOT a clinical vocabulary.
export const SPECIALTIES = ['clinica_geral', 'cardiologia', 'pediatria', 'ginecologia', 'ortopedia', 'psiquiatria', 'endocrinologia', 'dermatologia', 'pneumologia', 'geriatria', 'neurologia', 'gastroenterologia'];

// canon = gold label term (accent-stripped); spoken = patient wording variants; spec = specialties where it appears
export const COMPLAINTS = [
  { canon: 'cefaleia', spoken: ['dor de cabeça', 'uma dor de cabeça forte', 'cefaleia', 'a cabeça doendo'], spec: ['clinica_geral', 'neurologia'] },
  { canon: 'tosse', spoken: ['tosse', 'tosse seca', 'tosse com catarro'], spec: ['clinica_geral', 'pneumologia', 'pediatria'] },
  { canon: 'dor lombar', spoken: ['dor nas costas', 'dor na lombar', 'dor lombar'], spec: ['clinica_geral', 'ortopedia'] },
  { canon: 'dor abdominal', spoken: ['dor na barriga', 'dor de barriga', 'dor abdominal'], spec: ['clinica_geral', 'gastroenterologia', 'pediatria'] },
  { canon: 'tontura', spoken: ['tontura', 'uma tontura', 'a cabeça rodando'], spec: ['clinica_geral', 'neurologia', 'cardiologia', 'geriatria'] },
  { canon: 'falta de ar', spoken: ['falta de ar', 'cansaço pra respirar', 'canseira'], spec: ['pneumologia', 'cardiologia', 'clinica_geral'] },
  { canon: 'dor de garganta', spoken: ['dor de garganta', 'a garganta inflamada'], spec: ['clinica_geral', 'pediatria'] },
  { canon: 'dor no joelho', spoken: ['dor no joelho', 'o joelho doendo'], spec: ['ortopedia', 'geriatria'] },
  { canon: 'cansaco', spoken: ['cansaço', 'muito cansaço', 'um cansaço sem explicação'], spec: ['clinica_geral', 'endocrinologia', 'cardiologia', 'geriatria'] },
  { canon: 'enjoo', spoken: ['enjoo', 'náusea', 'vontade de vomitar'], spec: ['clinica_geral', 'gastroenterologia', 'ginecologia'] },
  { canon: 'palpitacao', spoken: ['palpitação', 'o coração disparado', 'uma batedeira no peito'], spec: ['cardiologia'] },
  { canon: 'dor no peito', spoken: ['dor no peito', 'um aperto no peito'], spec: ['cardiologia'] },
  { canon: 'inchaco nas pernas', spoken: ['inchaço nas pernas', 'as pernas inchadas'], spec: ['cardiologia', 'geriatria'] },
  { canon: 'febre', spoken: ['febre', 'febre alta', 'febre à noite'], spec: ['pediatria', 'clinica_geral'] },
  { canon: 'coriza', spoken: ['coriza', 'o nariz entupido'], spec: ['pediatria', 'pneumologia'] },
  { canon: 'coceira', spoken: ['coceira', 'coceira pelo corpo'], spec: ['dermatologia'] },
  { canon: 'mancha na pele', spoken: ['uma mancha na pele', 'uma mancha vermelha'], spec: ['dermatologia'] },
  { canon: 'dor no ombro', spoken: ['dor no ombro', 'o ombro travado'], spec: ['ortopedia'] },
  { canon: 'dor pelvica', spoken: ['dor na parte de baixo da barriga', 'cólica forte'], spec: ['ginecologia'] },
  { canon: 'atraso menstrual', spoken: ['atraso na menstruação', 'a menstruação atrasada'], spec: ['ginecologia'] },
  { canon: 'insonia', spoken: ['insônia', 'dificuldade pra dormir', 'noites sem sono'], spec: ['psiquiatria'] },
  { canon: 'ansiedade', spoken: ['ansiedade', 'muita ansiedade', 'um nervosismo'], spec: ['psiquiatria'] },
  { canon: 'tristeza', spoken: ['tristeza', 'um desânimo'], spec: ['psiquiatria'] },
  { canon: 'sede excessiva', spoken: ['muita sede', 'sede demais'], spec: ['endocrinologia'] },
  { canon: 'perda de peso', spoken: ['perda de peso', 'emagrecimento sem querer'], spec: ['endocrinologia', 'geriatria'] },
  { canon: 'esquecimento', spoken: ['esquecimento', 'esquecendo as coisas'], spec: ['geriatria', 'neurologia'] },
  { canon: 'chiado no peito', spoken: ['chiado no peito', 'um chiado'], spec: ['pneumologia', 'pediatria'] },
  { canon: 'diarreia', spoken: ['diarreia', 'o intestino solto'], spec: ['pediatria', 'gastroenterologia'] },
  { canon: 'azia', spoken: ['azia', 'queimação no estômago'], spec: ['gastroenterologia'] },
  { canon: 'formigamento', spoken: ['formigamento nas mãos', 'dormência nas mãos'], spec: ['neurologia', 'endocrinologia'] },
];

// g = generic (gold name), brands = spoken trade names (lowercase), doses = plausible single doses (numbers as strings), u = unit
export const MEDS = [
  { g: 'losartana', brands: ['cozaar', 'aradois'], doses: ['25', '50', '100'], u: 'mg', spec: ['cardiologia', 'clinica_geral', 'geriatria'] },
  { g: 'metformina', brands: ['glifage', 'glucoformin'], doses: ['500', '850', '1000'], u: 'mg', spec: ['endocrinologia', 'clinica_geral', 'geriatria'] },
  { g: 'anlodipino', brands: ['norvasc'], doses: ['2,5', '5', '10'], u: 'mg', spec: ['cardiologia', 'geriatria', 'clinica_geral'] },
  { g: 'sinvastatina', brands: ['zocor'], doses: ['10', '20', '40'], u: 'mg', spec: ['cardiologia', 'endocrinologia'] },
  { g: 'omeprazol', brands: ['losec'], doses: ['20', '40'], u: 'mg', spec: ['gastroenterologia', 'clinica_geral', 'geriatria'] },
  { g: 'levotiroxina', brands: ['puran t4', 'synthroid'], doses: ['25', '50', '75', '100'], u: 'mcg', spec: ['endocrinologia', 'ginecologia', 'geriatria'] },
  { g: 'atenolol', brands: ['atenol', 'ablok'], doses: ['25', '50', '100'], u: 'mg', spec: ['cardiologia', 'clinica_geral'] },
  { g: 'hidroclorotiazida', brands: ['clorana'], doses: ['12,5', '25'], u: 'mg', spec: ['cardiologia', 'geriatria'] },
  { g: 'enalapril', brands: ['renitec'], doses: ['5', '10', '20'], u: 'mg', spec: ['cardiologia', 'geriatria'] },
  { g: 'atorvastatina', brands: ['lipitor'], doses: ['10', '20', '40', '80'], u: 'mg', spec: ['cardiologia', 'endocrinologia'] },
  { g: 'sertralina', brands: ['zoloft', 'assert'], doses: ['25', '50', '100'], u: 'mg', spec: ['psiquiatria'] },
  { g: 'fluoxetina', brands: ['prozac', 'daforin'], doses: ['20', '40'], u: 'mg', spec: ['psiquiatria'] },
  { g: 'clonazepam', brands: ['rivotril'], doses: ['0,5', '2'], u: 'mg', spec: ['psiquiatria', 'neurologia'] },
  { g: 'loratadina', brands: ['claritin'], doses: ['10'], u: 'mg', spec: ['dermatologia', 'pediatria', 'clinica_geral'] },
  { g: 'salbutamol', brands: ['aerolin'], doses: ['100'], u: 'mcg', spec: ['pneumologia', 'pediatria'] },
  { g: 'furosemida', brands: ['lasix'], doses: ['20', '40'], u: 'mg', spec: ['cardiologia', 'geriatria'] },
  { g: 'propranolol', brands: ['inderal'], doses: ['10', '40'], u: 'mg', spec: ['neurologia', 'cardiologia'] },
  { g: 'varfarina', brands: ['marevan'], doses: ['2,5', '5'], u: 'mg', spec: ['cardiologia', 'geriatria'] },
  { g: 'espironolactona', brands: ['aldactone'], doses: ['25', '50', '100'], u: 'mg', spec: ['cardiologia'] },
  { g: 'pantoprazol', brands: ['pantozol'], doses: ['20', '40'], u: 'mg', spec: ['gastroenterologia'] },
];
// prescribable by the physician in the encounter (unit mg unless noted)
export const RX = [
  { g: 'dipirona', brands: ['novalgina', 'anador'], doses: ['500', '1000'], u: 'mg', f: ['de 8 em 8 horas', 'de 6 em 6 horas'] },
  { g: 'paracetamol', brands: ['tylenol'], doses: ['500', '750'], u: 'mg', f: ['de 8 em 8 horas', 'de 6 em 6 horas'] },
  { g: 'ibuprofeno', brands: ['alivium', 'advil'], doses: ['400', '600'], u: 'mg', f: ['de 8 em 8 horas', 'de 12 em 12 horas'] },
  { g: 'amoxicilina', brands: ['amoxil'], doses: ['500', '875'], u: 'mg', f: ['de 8 em 8 horas', 'de 12 em 12 horas'] },
  { g: 'azitromicina', brands: ['zitromax'], doses: ['500'], u: 'mg', f: ['uma vez ao dia'] },
  { g: 'prednisona', brands: ['meticorten'], doses: ['5', '20', '40'], u: 'mg', f: ['pela manha', 'uma vez ao dia'] },
  { g: 'cetirizina', brands: ['zyrtec'], doses: ['10'], u: 'mg', f: ['a noite', 'uma vez ao dia'] },
  { g: 'ondansetrona', brands: ['zofran'], doses: ['4', '8'], u: 'mg', f: ['de 12 em 12 horas', 'de 8 em 8 horas'] },
  { g: 'diclofenaco', brands: ['voltaren'], doses: ['50'], u: 'mg', f: ['de 8 em 8 horas', 'de 12 em 12 horas'] },
  { g: 'cefalexina', brands: ['keflex'], doses: ['500'], u: 'mg', f: ['de 6 em 6 horas', 'de 8 em 8 horas'] },
  { g: 'dexametasona', brands: ['decadron'], doses: ['4'], u: 'mg', f: ['uma vez ao dia'] },
  { g: 'metoclopramida', brands: ['plasil'], doses: ['10'], u: 'mg', f: ['de 8 em 8 horas'] },
];
export const FREQ_SPOKEN = {
  'uma vez ao dia': ['uma vez ao dia', '1x ao dia', 'todo dia', 'uma vez por dia', 'uma por dia'],
  'duas vezes ao dia': ['duas vezes ao dia', '2x ao dia', 'de manhã e de noite', 'duas vezes por dia'],
  'tres vezes ao dia': ['três vezes ao dia', '3x ao dia', 'três vezes por dia'],
  'de 6 em 6 horas': ['de 6 em 6 horas', 'de seis em seis horas', 'a cada 6 horas'],
  'de 8 em 8 horas': ['de 8 em 8 horas', 'de oito em oito horas', 'a cada oito horas'],
  'de 12 em 12 horas': ['de 12 em 12 horas', 'de doze em doze horas', 'a cada 12 horas'],
  'a noite': ['à noite', 'antes de dormir', 'de noite'],
  'pela manha': ['pela manhã', 'de manhã cedo', 'em jejum, de manhã'],
};
export const ALLERGENS_DRUG = [{ g: 'dipirona', brands: ['novalgina'] }, { g: 'penicilina', brands: [] }, { g: 'ibuprofeno', brands: ['alivium'] }, { g: 'amoxicilina', brands: ['amoxil'] }, { g: 'diclofenaco', brands: ['voltaren'] }, { g: 'cefalexina', brands: ['keflex'] }, { g: 'sulfa', brands: [] }, { g: 'aas', brands: [] }];
export const ALLERGENS_OTHER = ['camarao', 'poeira', 'latex', 'dipirona', 'iodo', 'amendoim'];
export const ANTECEDENTES = [
  { canon: 'hipertensao', pos: ['Tenho pressão alta há {n} anos.', 'Sou hipertenso, faz uns {n} anos.', 'Pressão alta, já tem {n} anos.'], third: ['Ela tem pressão alta há {n} anos.', 'Ele é hipertenso faz {n} anos.'], neg: ['Pressão alta, não.', 'Nunca tive pressão alta.', 'Não tenho hipertensão.'] },
  { canon: 'diabetes', pos: ['Tenho diabetes há {n} anos.', 'Sou diabético, uns {n} anos.', 'Descobri o diabetes faz {n} anos.'], third: ['Ela é diabética há {n} anos.', 'Ele tem diabetes faz {n} anos.'], neg: ['Não tenho diabetes.', 'Diabetes, não.', 'Nunca tive açúcar alto.'] },
  { canon: 'asma', pos: ['Tenho asma desde criança.', 'Sou asmático, desde pequeno.'], third: ['Ele tem asma desde pequeno.'], neg: ['Asma, não.', 'Nunca tive asma.'] },
  { canon: 'gastrite', pos: ['Tenho gastrite há {n} anos.', 'Já faz {n} anos que tenho gastrite.'], third: ['Ela tem gastrite faz {n} anos.'], neg: ['Não tenho gastrite.', 'Gastrite, nunca tive.'] },
  { canon: 'hipotireoidismo', pos: ['Tenho hipotireoidismo há {n} anos.', 'Problema de tireoide, hipotireoidismo, faz {n} anos.'], third: ['Ela trata hipotireoidismo faz {n} anos.'], neg: ['Tireoide, não tenho nada.'] },
  { canon: 'enxaqueca', pos: ['Tenho enxaqueca há {n} anos.', 'Sofro de enxaqueca faz {n} anos.'], third: ['Ela sofre de enxaqueca faz {n} anos.'], neg: ['Enxaqueca, não.'] },
  { canon: 'depressao', pos: ['Tenho depressão, faz {n} anos.', 'Trato depressão há {n} anos.'], third: ['Ela trata depressão faz {n} anos.'], neg: ['Depressão, não.', 'Nunca tive depressão.'] },
  { canon: 'dislipidemia', pos: ['Tenho colesterol alto há {n} anos.', 'Colesterol alto, faz {n} anos.'], third: ['Ele tem colesterol alto faz {n} anos.'], neg: ['Colesterol, não tenho problema.'] },
  { canon: 'artrose', pos: ['Tenho artrose há {n} anos.', 'Artrose no joelho, faz {n} anos.'], third: ['Ela tem artrose faz {n} anos.'], neg: ['Artrose, não.'] },
];
export const FAMILY_NOISE = ['Meu pai teve infarto aos sessenta anos.', 'Minha avó tinha pressão alta.', 'Na família tem câncer, pelo lado da minha mãe.', 'Meu irmão tem diabetes.', 'Meu tio teve derrame.'];
export const EXAMS = [
  { canon: 'hemograma', spoken: ['hemograma', 'hemograma completo', 'um sangue completo'] },
  { canon: 'glicemia', spoken: ['glicemia de jejum', 'glicemia', 'um exame de açúcar'] },
  { canon: 'raio x de torax', spoken: ['um raio x de tórax', 'raio-x do tórax', 'radiografia de tórax'] },
  { canon: 'ecocardiograma', spoken: ['ecocardiograma', 'um eco do coração'] },
  { canon: 'eletrocardiograma', spoken: ['eletrocardiograma', 'um eletro', 'ECG'] },
  { canon: 'ultrassom de abdome', spoken: ['ultrassom de abdome', 'uma ultrassonografia da barriga'] },
  { canon: 'colesterol total', spoken: ['colesterol total', 'perfil de colesterol'] },
  { canon: 'creatinina', spoken: ['creatinina', 'função dos rins'] },
  { canon: 'tsh', spoken: ['TSH', 'exame da tireoide'] },
  { canon: 'espirometria', spoken: ['espirometria', 'prova de função pulmonar'] },
  { canon: 'urina', spoken: ['exame de urina', 'urina tipo 1'] },
];
export const SPEC_EXAMS = { cardiologia: ['eletrocardiograma', 'ecocardiograma', 'colesterol total'], pneumologia: ['raio x de torax', 'espirometria'], endocrinologia: ['glicemia', 'tsh', 'hemograma'], gastroenterologia: ['ultrassom de abdome', 'hemograma'], ginecologia: ['ultrassom de abdome', 'hemograma'], geriatria: ['hemograma', 'creatinina', 'glicemia'], pediatria: ['hemograma', 'urina'], ortopedia: ['raio x de torax'], dermatologia: ['hemograma'], psiquiatria: ['tsh'], neurologia: ['hemograma'], clinica_geral: ['hemograma', 'glicemia', 'creatinina', 'urina'] };
export const SPEC_ANTE = { cardiologia: ['hipertensao', 'dislipidemia', 'diabetes'], endocrinologia: ['diabetes', 'hipotireoidismo', 'dislipidemia'], psiquiatria: ['depressao', 'enxaqueca'], geriatria: ['hipertensao', 'diabetes', 'artrose', 'dislipidemia'], pneumologia: ['asma', 'hipertensao'], pediatria: ['asma'], neurologia: ['enxaqueca', 'hipertensao'], gastroenterologia: ['gastrite', 'hipertensao'], ortopedia: ['artrose', 'hipertensao'], ginecologia: ['hipotireoidismo', 'enxaqueca'], dermatologia: ['asma'], clinica_geral: ['hipertensao', 'diabetes', 'asma', 'gastrite', 'hipotireoidismo', 'enxaqueca'] };
export const DIALECTS = ['sudeste', 'nordeste', 'sul', 'norte'];
export const FILLERS = ['é...', 'hm,', 'tipo,', 'né,', 'então,', 'assim,', 'ah,', 'deixa eu ver,'];
export const BACKCHANNEL = ['Hum.', 'Certo.', 'Aham.', 'Sei.', 'Isso.', 'Entendi.'];
export const SMALLTALK_DOC = ['Pode sentar, fique à vontade.', 'Vamos com calma.', 'Já vamos resolver isso.'];
export const NOISE_SENTENCES = ['Ontem eu fiquei mais ou menos às oito horas na fila.', 'Dormi umas cinco horas esta noite.', 'Faz uns dez dias que não faço caminhada.', 'Moro a três quarteirões daqui.', 'Trabalho doze horas por dia, quase sem folga.'];
