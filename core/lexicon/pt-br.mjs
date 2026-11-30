// Small ORIGINAL pt-BR lexicon (accent-stripped, lowercase). Used by PII allowlist, rule-based baselines and critical-token eval.
// Generic drug names only; this is NOT a clinical vocabulary and makes no clinical claim.
export const DRUGS = ['dipirona', 'paracetamol', 'ibuprofeno', 'amoxicilina', 'azitromicina', 'losartana', 'enalapril', 'captopril', 'anlodipino', 'hidroclorotiazida', 'metformina', 'glibenclamida', 'insulina', 'sinvastatina', 'atorvastatina', 'omeprazol', 'pantoprazol', 'salbutamol', 'prednisona', 'dexametasona', 'levotiroxina', 'furosemida', 'atenolol', 'propranolol', 'clonazepam', 'sertralina', 'fluoxetina', 'loratadina', 'cetirizina', 'diclofenaco', 'nimesulida', 'cefalexina', 'ciprofloxacino', 'varfarina', 'rivaroxabana', 'espironolactona', 'carvedilol', 'metoclopramida', 'ondansetrona', 'penicilina', 'aas'];
export const UNITS = ['mg', 'g', 'mcg', 'ml', 'ui', 'comprimido', 'comprimidos', 'gota', 'gotas', 'capsula', 'capsulas', 'bpm', '%'];
export const EXAMS = ['hemograma', 'glicemia', 'raio', 'radiografia', 'ecocardiograma', 'eletrocardiograma', 'ecg', 'tomografia', 'ressonancia', 'ultrassom', 'ultrassonografia', 'colesterol', 'creatinina', 'tsh', 'endoscopia', 'espirometria', 'urina'];
export const NEGATIONS = ['nao', 'nega', 'nego', 'negou', 'sem', 'nunca', 'nenhum', 'nenhuma', 'ausencia'];
export const ALLERGY_WORDS = ['alergia', 'alergias', 'alergico', 'alergica', 'anafilaxia', 'urticaria'];
// Non-drug capitalized terms that must not be read as personal names by the PII heuristic.
export const NAME_ALLOWLIST_EXTRA = ['raio', 'sus', 'ubs', 'upa', 'covid', 'hiv', 'bom', 'boa', 'dia', 'tarde', 'noite', 'obrigado', 'obrigada', 'sim', 'claro', 'certo', 'vou', 'peco', 'entao', 'tudo', 'brasil'];
export const CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
export const THIRD_PARTY = ['minha mae', 'meu pai', 'meu marido', 'minha esposa', 'meu filho', 'minha filha', 'meu irmao', 'minha irma', 'minha avo', 'meu avo', 'vizinho', 'vizinha', 'meu tio', 'minha tia'];
export const FREQUENCIES = ['uma vez ao dia', 'duas vezes ao dia', 'tres vezes ao dia', 'de 8 em 8 horas', 'de 12 em 12 horas', 'a noite', 'pela manha'];
export const DRUG_SET = new Set(DRUGS), UNIT_SET = new Set(UNITS), EXAM_SET = new Set(EXAMS), NEG_SET = new Set(NEGATIONS), ALLERGY_SET = new Set(ALLERGY_WORDS);
