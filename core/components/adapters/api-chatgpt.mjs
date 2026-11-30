// api_chatgpt adapter STUB. Defines only the interface and the request/response mapping. It contains NO network code and throws
// unless the caller INJECTS a client ({ complete(request) -> Promise<{content:string}> , model?:string }). The injected client is the only thing that could ever reach a provider.
import { assertInput, assertComponent, validateOutput } from '../contracts.mjs';
import { CoreError } from '../../lib/util.mjs';
import { detectPII } from '../../dataset/pii.mjs';

const SYSTEM = {
  transcription: 'Transcreva o audio em pt-BR.', diarization: 'Separe a fala por falante.', consultation_structuring: 'Estruture a consulta em secoes.', hda: 'Extraia a HDA.',
  antecedentes: 'Extraia antecedentes.', medicacoes: 'Extraia medicacoes em uso e as explicitamente negadas.', alergias: 'Extraia alergias com polaridade.', exame_fisico: 'Extraia sinais do exame fisico.',
  radar_clinico: 'Liste alertas de revisao.', documentacao: 'Redija a documentacao a partir das secoes.', quality_evaluation: 'Calcule WER e CER.',
};
const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

/** Pure mapping component input -> provider request. No I/O. Refuses inputs in which the PII heuristic fires (defence in depth). */
export function buildRequest(component, input, { model = 'unconfigured' } = {}) {
  assertComponent(component); assertInput(component, input);
  if (strings(input).some((s) => detectPII(s).length)) throw new CoreError('PII_BLOCKED_EXTERNAL', 'input appears to contain personal identifiers; refusing to build an external request');
  return { model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: `${SYSTEM[component]} Responda somente JSON conforme o contrato do componente ${component}.` }, { role: 'user', content: JSON.stringify(input) }] };
}
/** Pure mapping provider response -> component output; the output contract is enforced (invalid or extra fields rejected). */
export function parseResponse(component, response) {
  let out; try { out = JSON.parse(response?.content); } catch { throw new CoreError('API_RESPONSE_NOT_JSON'); }
  const v = validateOutput(component, out);
  if (!v.ok) throw new CoreError('API_RESPONSE_INVALID', v.errors.map((e) => e.path + ':' + e.code).join(','));
  return out;
}
/** @param {string} component @param {{client?:{complete:Function, model?:string}, model?:string, model_version?:string, pipeline_version?:string}} [opts] */
export function createApiChatgptAdapter(component, opts = {}) {
  assertComponent(component);
  const model = opts.client?.model ?? opts.model ?? 'unconfigured-stub';
  return {
    id: `api_chatgpt.${component}`, component, kind: 'api_chatgpt', provider: 'api_chatgpt', model, model_version: opts.model_version ?? 'unpinned', pipeline_version: opts.pipeline_version ?? 's78-v1',
    description: 'interface stub; requires an injected client; no network code in this repository module',
    async run(input) {
      if (!opts.client || typeof opts.client.complete !== 'function') throw new CoreError('API_CLIENT_NOT_INJECTED', 'api_chatgpt adapter needs an injected client');
      const req = buildRequest(component, input, { model });
      return parseResponse(component, await opts.client.complete(req));
    },
  };
}
export const createApiChatgptAdapters = (components, opts) => components.map((c) => createApiChatgptAdapter(c, opts));
