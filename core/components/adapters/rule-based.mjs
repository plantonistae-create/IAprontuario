// RULE-BASED BASELINES (kind: rule_based_baseline). Regex/lexicon heuristics over SYNTHETIC pt-BR text; tuned to the fixture phrasing.
// NOT clinical software. NOT validated. They exist to give the benchmark harness a deterministic non-trivial baseline.
import { assertInput } from '../contracts.mjs';
import { extractMedicacoes, extractAlergias } from '../extractors.mjs';

const META = { provider: 'nexa-rule-based', model_version: '1.0.0', pipeline_version: 's78-v1', kind: 'rule_based_baseline' };
const mk = (component, run) => ({ id: `rule_based.${component}`, component, ...META, model: `rule_based_baseline-${component}`, description: 'rule_based_baseline: lexicon+regex heuristic over synthetic text, not clinical', run: (input) => { assertInput(component, input); return run(input); } });
export const createRuleBasedAdapters = () => [mk('medicacoes', ({ turns }) => extractMedicacoes(turns)), mk('alergias', ({ turns }) => ({ items: extractAlergias(turns) }))];
