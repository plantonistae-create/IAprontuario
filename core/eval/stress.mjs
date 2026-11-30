// S8.0 out-of-template STRESS PROBE: 36 hand-written utterances in phrasing NOT produced by the synthetic generator (reported speech, unknown lexicon items, other negation verbs,
// third-party kinship not in the lexicon, other units). Written by the same author as the v2 rules => NOT independent; used once, as a generalization canary: the v2 score here is
// reported as measured and was NOT tuned afterwards. Gold = expected key sets per section (only listed sections are scored). SYNTHETIC, not clinical.
export const STRESS_CASES = [
  ['paciente', 'Eu tomo losartana cinquenta miligramas todo dia.', { medicacoes: ['losartana|50|mg'] }],
  ['paciente', 'Uso metformina de 850 mg duas vezes ao dia.', { medicacoes: ['metformina|850|mg'] }],
  ['paciente', 'Tomo AAS 100 mg.', { medicacoes: ['aas|100|mg'] }],
  ['paciente', 'Tomo dois comprimidos de dipirona de 500 mg quando tenho dor.', { medicacoes: ['dipirona|500|mg'] }],
  ['paciente', 'Tomava enalapril, mas parei no mês passado.', { nao_usa: ['enalapril'], medicacoes: [] }],
  ['paciente', 'Nunca tomei varfarina.', { nao_usa: ['varfarina'], medicacoes: [] }],
  ['paciente', 'Jamais usei insulina.', { nao_usa: ['insulina'], medicacoes: [] }],
  ['acompanhante', 'Ela disse que toma sertralina 50 mg.', { medicacoes: ['sertralina|50|mg'] }],
  ['paciente', 'Minha mãe disse que eu tomo atenolol.', { medicacoes: [] }],
  ['paciente', 'O médico mandou suspender o diclofenaco.', { nao_usa: ['diclofenaco'], medicacoes: [] }],
  ['paciente', 'Tenho alergia a penicilina e a dipirona.', { alergias: ['penicilina|presente', 'dipirona|presente'] }],
  ['paciente', 'Sou alérgico a frutos do mar.', { alergias: ['frutos do mar|presente'] }],
  ['paciente', 'Não sou alérgica a nada.', { alergias: ['qualquer|negada'] }],
  ['paciente', 'Meu pai é diabético e hipertenso.', { antecedentes: [] }],
  ['paciente', 'Sou hipertenso e diabético.', { antecedentes: ['hipertensao', 'diabetes'] }],
  ['paciente', 'Tenho pressão alta e nunca tive diabetes.', { antecedentes: ['hipertensao'] }],
  ['acompanhante', 'Ele tem asma desde criança.', { antecedentes: ['asma'] }],
  ['paciente', 'Fui diagnosticado com hipotireoidismo.', { antecedentes: ['hipotireoidismo'] }],
  ['medico', 'Vou prescrever amoxicilina 500 mg de oito em oito horas.', { prescricao: ['amoxicilina|500|mg'] }],
  ['medico', 'Receito dois comprimidos de ibuprofeno 600 mg.', { prescricao: ['ibuprofeno|600|mg'] }],
  ['medico', 'Vou aumentar a losartana para 100 mg.', { prescricao: ['losartana|100|mg'] }],
  ['paciente', 'Tomo Losartana Potássica 50 mg.', { medicacoes: ['losartana|50|mg'] }],
  ['paciente', 'Tomo remédio pra pressão, mas não lembro o nome.', { medicacoes: [] }],
  ['paciente', 'Tomo vitamina D 2000 UI.', { medicacoes: ['vitamina d|2000|ui'] }],
  ['paciente', 'Uso omeprazol 20 mg em jejum e losartana 50 mg à noite.', { medicacoes: ['omeprazol|20|mg', 'losartana|50|mg'] }],
  ['paciente', 'Tomo insulina 10 unidades de manhã.', { medicacoes: ['insulina|10|ui'] }],
  ['paciente', 'Eu não sou alérgico, mas minha irmã é alérgica a látex.', { alergias: ['qualquer|negada'] }],
  ['paciente', 'Já tomei amoxicilina, mas faz anos que não uso.', { nao_usa: ['amoxicilina'], medicacoes: [] }],
  ['paciente', 'Tomo clonazepam meio comprimido à noite.', { medicacoes: ['clonazepam|0,5|comprimido'] }],
  ['paciente', 'Tomo captopril 25 mg, não, espera, 12,5 mg.', { medicacoes: ['captopril|12,5|mg'] }],
  ['paciente', 'Acho que tomo furosemida, mas não tenho certeza.', { medicacoes: [] }],
  ['acompanhante', 'A mãe dele toma losartana.', { medicacoes: [] }],
  ['paciente', 'Tomo losartana 50 mg e hidroclorotiazida 25 mg.', { medicacoes: ['losartana|50|mg', 'hidroclorotiazida|25|mg'] }],
  ['medico', 'Peço hemograma e glicemia.', { exames_solicitados: ['hemograma', 'glicemia'] }],
  ['medico', 'Pressão 12 por 8.', { exame_fisico: ['pa 120/80'] }],
  ['paciente', 'Tenho dor de cabeça há três dias.', { hda: ['cefaleia ha 3 dias'] }],
].map(([speaker, text, expect], i) => ({ id: `stress-${String(i + 1).padStart(2, '0')}`, turns: [{ speaker, text }], expect }));

const medKey = (m) => `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`;
const KEYS = { medicacoes: (o) => (o.medicacoes ?? []).map(medKey), prescricao: (o) => (o.prescricao ?? []).map(medKey), nao_usa: (o) => (o.nao_usa ?? []).map((x) => x.nome), alergias: (o) => (o.alergias ?? []).map((a) => `${a.substancia}|${a.status}`),
  antecedentes: (o) => (o.antecedentes ?? []).map((a) => a.texto), exames_solicitados: (o) => (o.exames_solicitados ?? []).map((e) => e.nome), exame_fisico: (o) => (o.exame_fisico ?? []).map((e) => `${e.sinal} ${e.valor}`), hda: (o) => (o.hda?.hda ? [o.hda.hda] : []) };
/** @returns {{tp:number, fp:number, fn:number, precision:number|null, recall:number|null, f1:number|null, failures:string[]}} micro over all scored sections */
export function scoreStress(system) {
  let tp = 0, fp = 0, fn = 0; const failures = [];
  for (const c of STRESS_CASES) {
    const out = system(c.turns);
    for (const [sec, exp] of Object.entries(c.expect)) {
      const got = new Set(KEYS[sec](out)), want = new Set(exp);
      for (const k of want) { if (got.has(k)) tp++; else { fn++; failures.push(`${c.id}:${sec}:MISSING:${k}`); } }
      for (const k of got) if (!want.has(k)) { fp++; failures.push(`${c.id}:${sec}:EXTRA:${k}`); }
    }
  }
  const p = tp + fp ? tp / (tp + fp) : null, r = tp + fn ? tp / (tp + fn) : null;
  return { cases: STRESS_CASES.length, tp, fp, fn, precision: p, recall: r, f1: p !== null && r !== null && p + r > 0 ? (2 * p * r) / (p + r) : 0, failures };
}
