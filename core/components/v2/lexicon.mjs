// S8.0 phase-3 ORIGINAL pt-BR lexicon for the v2 rule-based/statistical baselines. Accent-stripped, lowercase. NOT a clinical vocabulary; makes no clinical claim.
// CAVEAT (circularity): the brand list and the spoken symptom/exam variants were written while reading the synthetic generator's catalog (train data author = baseline author),
// so scores measured on synthetic validation/test over-estimate generalization to real speech. Brand names are public trade names used as spoken vocabulary only.
import { DRUGS } from '../../lexicon/pt-br.mjs';

export const GENERICS = new Set(DRUGS);
export const BRANDS = {
  cozaar: 'losartana', aradois: 'losartana', glifage: 'metformina', glucoformin: 'metformina', norvasc: 'anlodipino', zocor: 'sinvastatina', losec: 'omeprazol',
  'puran t4': 'levotiroxina', synthroid: 'levotiroxina', atenol: 'atenolol', ablok: 'atenolol', clorana: 'hidroclorotiazida', renitec: 'enalapril', lipitor: 'atorvastatina',
  zoloft: 'sertralina', assert: 'sertralina', prozac: 'fluoxetina', daforin: 'fluoxetina', rivotril: 'clonazepam', claritin: 'loratadina', aerolin: 'salbutamol',
  lasix: 'furosemida', inderal: 'propranolol', marevan: 'varfarina', aldactone: 'espironolactona', pantozol: 'pantoprazol', novalgina: 'dipirona', anador: 'dipirona',
  tylenol: 'paracetamol', alivium: 'ibuprofeno', advil: 'ibuprofeno', amoxil: 'amoxicilina', zitromax: 'azitromicina', meticorten: 'prednisona', zyrtec: 'cetirizina',
  zofran: 'ondansetrona', voltaren: 'diclofenaco', keflex: 'cefalexina', decadron: 'dexametasona', plasil: 'metoclopramida', xarelto: 'rivaroxabana',
};
// every spoken name -> generic
export const NAME_TO_GENERIC = new Map([...GENERICS].map((g) => [g, g]).concat(Object.entries(BRANDS)));
export const MAX_NAME_TOKENS = 2;
export const OTHER_ALLERGENS = ['camarao', 'poeira', 'latex', 'iodo', 'amendoim', 'sulfa', 'penicilina', 'aas'];
export const ALLERGEN_TO_CANON = new Map([...NAME_TO_GENERIC, ...OTHER_ALLERGENS.map((a) => [a, a])]);

export const FAMILY_RE = /\b(minha mae|mainha|painho|meu pai|meu marido|minha esposa|meu esposo|meu filho|minha filha|meu irmao|minha irma|minha avo|meu avo|vizinho|vizinha|meu tio|minha tia|na familia|meu primo|minha prima|(?:a|o) (?:mae|pai|irmao|irma|filho|filha|esposa|marido|avo) (?:dele|dela))\b/;
export const HEDGE_RE = /\b(acho que|nao tenho certeza|nao lembro bem|talvez|nao sei dizer|pode ser que|sera que)\b/;
export const PRESCRIBE_RE = /\b(vou prescrever|vou passar|vamos comecar com|quero que tome|fica com|receito|prescrevo|vou receitar|vou iniciar|inicio|vou indicar)\b/;
export const CHART_RE = /\b(consta|esta anotado|cadastro|na ficha|no cartao)\b/;
export const NEG_MED_RE = /\b(?:nao (?:uso|tomo|estou tomando|tomei|faco uso)|nunca (?:tomei|usei|tomo|uso)|jamais|parei|deixei de|suspendi|suspender|suspenderam|eu nao)\b/;
export const REQUEST_RE = /\b(peco|vou pedir|solicito|vamos fazer|vou solicitar|quero um|vamos pedir)\b/;
export const NEG_WORD_RE = /\b(nao|nunca|nego|nenhum|nenhuma|nada|sem)\b/;

// ---- numbers (pt-BR words -> value) ----
const UNITS_W = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const TENS_W = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const HUND_W = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
export const isNumWord = (t) => t === 'meio' || t in UNITS_W || t in TENS_W || t in HUND_W || t === 'mil';
/** Greedy compound number at tokens[i] (digits or words). Returns {value:string, len} or null. "dois e meio" -> "2,5". */
export function parseNumberAt(tokens, i) {
  const t = tokens[i]; if (t === undefined) return null;
  if (/^\d+(?:,\d+)?$/.test(t)) return { value: t, len: 1 };
  if (t === 'mil') return { value: '1000', len: 1 };
  if (t === 'meio') return { value: '0,5', len: 1 };
  if (!(t in UNITS_W || t in TENS_W || t in HUND_W)) return null;
  let v = 0, j = i, state = 0; // state: 0 start, 1 after hundreds, 2 after tens
  if (t in HUND_W) { v += HUND_W[t]; j++; state = 1; if (tokens[j] === 'e' && (tokens[j + 1] in TENS_W || tokens[j + 1] in UNITS_W)) j++; else return finish(); }
  if (tokens[j] in TENS_W) { v += TENS_W[tokens[j]]; j++; state = 2; if (tokens[j] === 'e' && tokens[j + 1] in UNITS_W && UNITS_W[tokens[j + 1]] < 10 && UNITS_W[tokens[j + 1]] > 0) { v += UNITS_W[tokens[j + 1]]; j += 2; } return finish(); }
  if (tokens[j] in UNITS_W) { v += UNITS_W[tokens[j]]; j++; return finish(); }
  return state ? finish() : null;
  function finish() {
    if (tokens[j] === 'e' && tokens[j + 1] === 'meio') return { value: `${v},5`, len: j + 2 - i };
    return { value: String(v), len: j - i };
  }
}
/** Replace spoken-number runs with digits in a token array (keeps other tokens). */
export function numbersToDigits(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    if (!/^\d/.test(tokens[i]) && isNumWord(tokens[i])) { const n = parseNumberAt(tokens, i); if (n) { out.push(n.value); i += n.len; continue; } }
    out.push(tokens[i]); i++;
  }
  return out;
}

// ---- units / frequency / route ----
export const UNIT_CANON = { mg: 'mg', miligrama: 'mg', miligramas: 'mg', mcg: 'mcg', micrograma: 'mcg', microgramas: 'mcg', g: 'g', grama: 'g', gramas: 'g', ml: 'ml', mililitro: 'ml', mililitros: 'ml', ui: 'ui' };
export const FREQ_PATTERNS = [
  ['duas vezes ao dia', ['duas vezes ao dia', '2x ao dia', 'de manha e de noite', 'duas vezes por dia', 'dois vezes ao dia']],
  ['tres vezes ao dia', ['tres vezes ao dia', '3x ao dia', 'tres vezes por dia']],
  ['uma vez ao dia', ['uma vez ao dia', '1x ao dia', 'todo dia', 'uma vez por dia', 'uma por dia', 'um vez ao dia']],
  ['a noite', ['a noite', 'antes de dormir', 'de noite']],
  ['pela manha', ['pela manha', 'de manha cedo', 'em jejum', 'de manha']],
];
export const ROUTES = [['oral', ['via oral', 'por via oral', 'oral', 'engolir']], ['sublingual', ['sublingual', 'embaixo da lingua']], ['intravenosa', ['via intravenosa', 'na veia', 'endovenoso', 'endovenosa', 'iv']], ['intramuscular', ['intramuscular', 'na bunda', 'im']], ['topica', ['via topica', 'pomada', 'passar na pele']], ['inalatoria', ['inalatoria', 'bombinha', 'nebulizacao', 'inalar']]];
const hasWord = (norm, phrase) => new RegExp(`(?:^| )${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(norm);
export function parseRoute(norm) { for (const [canon, vars] of ROUTES) for (const v of vars) if (v.length > 2 && hasWord(norm, v)) return canon; return null; }
export function parseFrequency(norm) {
  const tokens = numbersToDigits(norm.split(' ')).join(' ');
  const m = tokens.match(/(?:de|a cada) (\d+)(?: em \1)? horas?/); if (m) return `de ${m[1]} em ${m[1]} horas`;
  for (const [canon, vars] of FREQ_PATTERNS) for (const v of vars) if (hasWord(tokens, numbersToDigits(v.split(' ')).join(' '))) return canon;
  const x = tokens.match(/(\d)(?:x| vezes) (?:ao|por) dia/); if (x) return ({ 1: 'uma vez ao dia', 2: 'duas vezes ao dia', 3: 'tres vezes ao dia' })[x[1]] ?? null;
  return null;
}

// ---- symptoms (canon -> spoken variants, normalized) ----
export const SYMPTOMS = {
  cefaleia: ['dor de cabeca', 'uma dor de cabeca forte', 'cefaleia', 'a cabeca doendo'], tosse: ['tosse seca', 'tosse com catarro', 'tosse'], 'dor lombar': ['dor nas costas', 'dor na lombar', 'dor lombar'],
  'dor abdominal': ['dor na barriga', 'dor de barriga', 'dor abdominal'], tontura: ['a cabeca rodando', 'tontura'], 'falta de ar': ['falta de ar', 'cansaco pra respirar', 'canseira'],
  'dor de garganta': ['dor de garganta', 'a garganta inflamada'], 'dor no joelho': ['dor no joelho', 'o joelho doendo'], cansaco: ['muito cansaco', 'um cansaco sem explicacao', 'cansaco'],
  enjoo: ['enjoo', 'nausea', 'vontade de vomitar'], palpitacao: ['palpitacao', 'o coracao disparado', 'uma batedeira no peito'], 'dor no peito': ['dor no peito', 'um aperto no peito'],
  'inchaco nas pernas': ['inchaco nas pernas', 'as pernas inchadas'], febre: ['febre alta', 'febre a noite', 'febre'], coriza: ['coriza', 'o nariz entupido'], coceira: ['coceira pelo corpo', 'coceira'],
  'mancha na pele': ['uma mancha na pele', 'uma mancha vermelha'], 'dor no ombro': ['dor no ombro', 'o ombro travado'], 'dor pelvica': ['dor na parte de baixo da barriga', 'colica forte'],
  'atraso menstrual': ['atraso na menstruacao', 'a menstruacao atrasada'], insonia: ['dificuldade pra dormir', 'noites sem sono', 'insonia'], ansiedade: ['muita ansiedade', 'ansiedade', 'um nervosismo'],
  tristeza: ['tristeza', 'um desanimo'], 'sede excessiva': ['muita sede', 'sede demais'], 'perda de peso': ['perda de peso', 'emagrecimento sem querer'], esquecimento: ['esquecendo as coisas', 'esquecimento'],
  'chiado no peito': ['chiado no peito', 'um chiado'], diarreia: ['diarreia', 'o intestino solto'], azia: ['azia', 'queimacao no estomago'], formigamento: ['formigamento nas maos', 'dormencia nas maos'],
};
export const SYMPTOM_INDEX = Object.entries(SYMPTOMS).flatMap(([canon, vs]) => vs.map((v) => [v, canon])).sort((a, b) => b[0].length - a[0].length);

export const ANTECEDENT_AFFIRM = { hipertensao: ['pressao alta', 'hipertens'], diabetes: ['diabet'], asma: ['asma'], gastrite: ['gastrite'], hipotireoidismo: ['hipotireoidismo'], enxaqueca: ['enxaqueca'], depressao: ['depressao'], dislipidemia: ['colesterol alto'], artrose: ['artrose'] };
export const ANTECEDENT_ANY = { ...ANTECEDENT_AFFIRM, hipotireoidismo: ['hipotireoidismo', 'tireoide'], dislipidemia: ['colesterol alto', 'colesterol'], diabetes: ['diabet', 'acucar alto'] };

export const EXAM_VARIANTS = {
  hemograma: ['hemograma completo', 'hemograma', 'sangue completo'], glicemia: ['glicemia de jejum', 'glicemia', 'exame de acucar'], 'raio x de torax': ['raio x de torax', 'raio x do torax', 'radiografia de torax', 'raio x'],
  ecocardiograma: ['ecocardiograma', 'eco do coracao'], eletrocardiograma: ['eletrocardiograma', 'um eletro', 'ecg'], 'ultrassom de abdome': ['ultrassom de abdome', 'ultrassonografia da barriga'],
  'colesterol total': ['colesterol total', 'perfil de colesterol'], creatinina: ['creatinina', 'funcao dos rins'], tsh: ['tsh', 'exame da tireoide'], espirometria: ['espirometria', 'prova de funcao pulmonar'], urina: ['exame de urina', 'urina tipo 1', 'urina'],
};
export const EXAM_INDEX = Object.entries(EXAM_VARIANTS).flatMap(([canon, vs]) => vs.map((v) => [v, canon])).sort((a, b) => b[0].length - a[0].length);
export const BACKCHANNELS = new Set(['hum', 'certo', 'aham', 'sei', 'isso', 'entendi', 'ok', 'anotado']);

// ---- reported speech ("ela disse que ...") ----
export const REPORTED_RE = /\b(ela|ele|minha mae|meu pai|meu marido|minha esposa|o medico|a medica|o doutor|a doutora|a enfermeira|o enfermeiro|a vizinha|o vizinho) (?:me )?(disse|falou|contou|mandou|pediu|avisou) (?:que )?/;
/** @returns {{who:string, verb:string, content:string}|null} reported-speech frame over normalized text (content = what was reported). */
export function detectReportedSpeech(norm) {
  const m = REPORTED_RE.exec(norm); if (!m) return null;
  return { who: m[1], verb: m[2], content: norm.slice(m.index + m[0].length).trim() };
}
