// Deterministic FAKE adapters (test doubles) for every component. They make no clinical claim.
// transcription/diarization fakes simulate behaviour from a synthetic reference text; naive medicacoes/alergias fakes deliberately ignore context (useful as shadow candidates).
import { assertInput } from '../contracts.mjs';
import * as X from '../extractors.mjs';
import { sha256, normalizeText } from '../../lib/util.mjs';
import { DRUGS, DRUG_SET, NEG_SET, UNIT_SET, EXAM_SET, ALLERGY_SET } from '../../lexicon/pt-br.mjs';
import { wer, cer } from '../../eval/metrics.mjs';

const META = { provider: 'nexa-fake', model_version: '1.0.0', pipeline_version: 's78-v1', kind: 'fake' };
const mk = (component, run, extra = {}) => ({ id: `fake.${component}`, component, ...META, model: `fake-${component}`, description: `deterministic test double for ${component}`, run: (input, ctx) => { assertInput(component, input); return run(input, ctx); }, ...extra });
const unit = (h, i, n) => parseInt(sha256(`${h}|${i}|${n}`).slice(0, 8), 16) / 0xffffffff;
const core = (w) => normalizeText(w);
const isCritical = (w) => { const t = core(w); return DRUG_SET.has(t) || NEG_SET.has(t) || UNIT_SET.has(t) || EXAM_SET.has(t) || ALLERGY_SET.has(t) || /\d/.test(t); };

function fakeAsr({ synthetic_reference_text: ref, profile = 'perfect' }) {
  if (typeof ref !== 'string') throw Object.assign(new Error('fake ASR needs synthetic_reference_text'), { code: 'INVALID_INPUT' });
  const toks = ref.split(/\s+/).filter(Boolean), out = [];
  toks.forEach((w, i) => {
    if (profile === 'perfect') return out.push(w);
    const u = unit(ref, i, 'a');
    if (!isCritical(w)) { if (u < 0.06) return; return out.push(w); }
    if (profile === 'noisy_critical') {
      const t = core(w);
      if (DRUG_SET.has(t) && u < 0.35) return out.push(DRUGS[(DRUGS.indexOf(t) + 1) % DRUGS.length]);
      if (NEG_SET.has(t) && u < 0.5) return;
    }
    out.push(w);
  });
  let t = 0; const segments = [], sents = out.join(' ').split(/(?<=[.!?])\s+/).filter(Boolean);
  for (const s of sents) { const d = s.split(' ').length * 400; segments.push({ start_ms: t, end_ms: t + d, text: s }); t += d; }
  return { text: out.join(' '), segments };
}
function fakeDiar({ text }) {
  const turns = [];
  for (const s of text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)) {
    const speaker = s.endsWith('?') || /^(bom dia|boa tarde|vou prescrever|peço|pressão)/i.test(s) ? 'medico' : 'paciente';
    if (turns.at(-1)?.speaker === speaker) turns.at(-1).text += ' ' + s; else turns.push({ speaker, text: s });
  }
  return { turns };
}
const list = (items, f) => items.map(f).join('; ');
const medStr = (m) => [m.nome, m.dose, m.unidade].filter(Boolean).join(' ') + (m.frequencia ? `, ${m.frequencia}` : '');
function fakeStructuring({ turns }) {
  const h = X.extractHda(turns), meds = X.extractMedicacoes(turns).items, pres = X.extractPrescricao(turns), ex = X.extractExamesSolicitados(turns);
  return { sections: { queixa_principal: h.queixa_principal, hda: h.hda, antecedentes: list(X.extractAntecedentes(turns), (a) => a.texto), medicacoes: list(meds, medStr),
    alergias: list(X.extractAlergias(turns), (a) => `${a.substancia} (${a.status})`), exame_fisico: list(X.extractExameFisico(turns), (e) => `${e.sinal} ${e.valor}`), conduta: [...pres.map(medStr), ...ex.map((e) => e.nome)].join('; ') } };
}
function fakeDoc({ sections: s }) {
  return { document: ['[SINTETICO - NAO CLINICO]', `QUEIXA PRINCIPAL: ${s.queixa_principal}`, `HDA: ${s.hda}`, `ANTECEDENTES: ${s.antecedentes}`, `MEDICACOES EM USO: ${s.medicacoes}`, `ALERGIAS: ${s.alergias}`, `EXAME FISICO: ${s.exame_fisico}`, `CONDUTA: ${s.conduta}`].join('\n') };
}
// Naive on purpose: every drug token with its dose, no negation / third-party handling. Allergy fake ignores polarity.
function naiveMeds({ turns }) {
  const items = [], seen = new Set();
  for (const s of X.sentences(turns)) {
    if (s.question) continue;
    const w = s.norm.split(' ');
    w.forEach((t, i) => { if (!DRUG_SET.has(t) || seen.has(t)) return; seen.add(t); const d = w.slice(i + 1, i + 3); items.push({ nome: t, dose: /^\d/.test(d[0] ?? '') ? d[0] : null, unidade: /^\d/.test(d[0] ?? '') && UNIT_SET.has(d[1]) ? d[1] : null, frequencia: null, support: s.text }); });
  }
  return { items, negados: [] };
}
function naiveAllergies({ turns }) {
  const items = [];
  for (const s of X.sentences(turns)) if (!s.question && /alerg/.test(s.norm)) { const drug = s.norm.split(' ').find((t) => DRUG_SET.has(t)); items.push({ substancia: drug ?? 'qualquer', status: 'presente', support: s.text }); }
  return { items };
}

export function createFakeAdapters() {
  return [
    mk('transcription', fakeAsr), mk('diarization', fakeDiar), mk('consultation_structuring', fakeStructuring),
    mk('hda', ({ turns }) => X.extractHda(turns)), mk('antecedentes', ({ turns }) => ({ items: X.extractAntecedentes(turns) })),
    mk('medicacoes', naiveMeds, { description: 'NAIVE fake: ignores negation and third-party mentions' }), mk('alergias', naiveAllergies, { description: 'NAIVE fake: ignores polarity' }),
    mk('exame_fisico', ({ turns }) => ({ items: X.extractExameFisico(turns) })), mk('radar_clinico', ({ turns }) => ({ alerts: X.extractAlerts(turns) })),
    mk('documentacao', fakeDoc),
    mk('quality_evaluation', ({ reference, hypothesis }) => ({ wer: wer(reference, hypothesis).rate, cer: cer(reference, hypothesis).rate }), { id: 'metric.quality_evaluation', provider: 'nexa-eval', model: 'wer-cer-levenshtein', kind: 'deterministic_metric', description: 'exact deterministic metric' }),
  ];
}
