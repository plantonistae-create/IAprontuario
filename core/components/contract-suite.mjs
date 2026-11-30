// Adapter contract suite: any adapter (fake, rule-based, API, future Core model) must pass this for its component.
import { COMPONENTS, assertComponent, validateOutput } from './contracts.mjs';
import { adapterProblems } from './registry.mjs';
import { deepClone, deepFreeze, canonicalize } from '../lib/util.mjs';
import { loadSampleTurns } from './samples.mjs';

/** Standard valid inputs per component. */
export function contractCases(component) {
  assertComponent(component);
  const turns = loadSampleTurns(), text = turns.map((t) => t.text).join(' ');
  const sections = { queixa_principal: 'tosse', hda: 'tosse ha 3 dias', antecedentes: 'asma', medicacoes: 'losartana 50 mg', alergias: 'dipirona (presente)', exame_fisico: 'pa 130/80', conduta: 'hemograma' };
  const per = {
    transcription: [{ audio_ref: 'synthetic://a1', language: 'pt-BR', synthetic_reference_text: text }, { audio_ref: 'synthetic://a2', language: 'pt-BR', synthetic_reference_text: 'Sem queixas.', profile: 'noisy_noncritical' }],
    diarization: [{ text }, { text: 'Tudo bem?' }],
    documentacao: [{ sections }], quality_evaluation: [{ reference: text, hypothesis: text }, { reference: 'tomo losartana 50 mg', hypothesis: '' }],
  };
  return (per[component] ?? [{ turns }, { turns: [{ speaker: 'paciente', text: 'Bom dia.' }] }]).map((input, i) => ({ name: `${component}#${i}`, input }));
}
const BAD_INPUT = { transcription: { audio_ref: 1 }, diarization: {}, documentacao: { sections: {} }, quality_evaluation: { reference: '' } };

/** @returns {Promise<{ok:boolean, failures:string[]}>} */
export async function checkAdapterContract(adapter) {
  const failures = [], component = adapter?.component;
  const meta = adapterProblems(adapter); if (meta.length) return { ok: false, failures: meta.map((m) => `META:${m}`) };
  for (const c of contractCases(component)) {
    const frozen = deepFreeze(deepClone(c.input));
    try {
      const a = await adapter.run(frozen, {}), b = await adapter.run(deepFreeze(deepClone(c.input)), {});
      const v = validateOutput(component, a); if (!v.ok) failures.push(`${c.name}:OUTPUT_INVALID:${v.errors.map((e) => e.path + ':' + e.code).join(',')}`);
      if (canonicalize(a) !== canonicalize(b)) failures.push(`${c.name}:NOT_DETERMINISTIC`);
      if (a && typeof a === 'object' && ('provenance' in a)) failures.push(`${c.name}:ADAPTER_EMITTED_PROVENANCE`);
      if (canonicalize(frozen) !== canonicalize(c.input)) failures.push(`${c.name}:INPUT_MUTATED`);
    } catch (e) { failures.push(`${c.name}:THREW:${e?.code ?? e?.message}`); }
  }
  let rejected = false;
  try { await adapter.run(deepFreeze(deepClone(BAD_INPUT[component] ?? { turns: [] })), {}); } catch { rejected = true; }
  if (!rejected) failures.push('INVALID_INPUT_ACCEPTED');
  return { ok: failures.length === 0, failures };
}
export { COMPONENTS };
