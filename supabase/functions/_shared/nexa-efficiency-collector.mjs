import { usageMetric } from './nexa-ai-usage.mjs';
import { estimateUsage } from './nexa-efficiency-pricing.mjs';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const modelName = /^[a-z0-9._-]{1,80}$/i;
const providerReference = /^[a-z0-9._:+\/=\-]{1,180}$/i;
const features = new Set(['realtime.transcription', 'final.transcription', 'realtime.radar',
  'clinical.documentation', 'clinical.assistance', 'complementary', 'other']);
const providers = new Set(['openai', 'gemini', 'nexa-core']);
const attemptKinds = new Set(['initial', 'retry', 'reprocess', 'unknown']);
const noop = () => {};
const encoder = new TextEncoder();

function outputUuid(bytes) {
  const uuid = new Uint8Array(bytes).slice(0, 16);
  uuid[6] = (uuid[6] & 0x0f) | 0x80; // UUIDv8, deterministic application scope
  uuid[8] = (uuid[8] & 0x3f) | 0x80;
  const hex = Array.from(uuid, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const validDuration = (seconds) => typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400;
const counter = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000 ? value : null;

async function opaqueEncounter(actor, encounter, secret) {
  if (typeof encounter !== 'string' || !UUID.test(encounter) || typeof secret !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(secret)) return null;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret.toLowerCase()), {
    name: 'HMAC', hash: 'SHA-256',
  }, false, ['sign']);
  const message = encoder.encode('nexa-finance-encounter-v1:'+actor.toLowerCase()+':'+encounter.toLowerCase());
  return outputUuid(await crypto.subtle.sign('HMAC', key, message));
}

/**
 * @typedef {object} MeteredCall
 * @property {string} feature
 * @property {string} model Configured model, if the provider does not echo it.
 * @property {unknown} [actualModel]
 * @property {string} [provider]
 * @property {Response} [upstream] Actual provider response, never an application response.
 * @property {unknown} [providerId]
 * @property {any} [usage]
 * @property {unknown} [seconds]
 * @property {unknown} [serviceTier]
 * @property {string} [attemptKind]
 */

/**
 * Preserve a provider transport rejection while recording its unconfirmed billing status.
 * @template T
 * @param {Promise<T>} promise
 * @param {(observed: MeteredCall) => void} record
 * @param {MeteredCall} observed
 * @returns {Promise<T>}
 */
export function observeTransport(promise, record, observed) {
  return promise.catch(error => {
    record(observed);
    throw error;
  });
}

/** @param {MeteredCall} source */
function sanitizedMetrics(source) {
  const { feature, model, upstream, usage, provider = 'openai', actualModel,
    providerId, serviceTier, attemptKind, seconds } = source;
  if (!features.has(feature) || !providers.has(provider) || typeof model !== 'string' || !modelName.test(model)) return null;
  const selectedModel = typeof actualModel === 'string' && modelName.test(actualModel) ? actualModel : model;
  const normalizedUsage = provider === 'gemini' ? {
    input_tokens: usage?.promptTokenCount,
    output_tokens: usage?.candidatesTokenCount,
    input_tokens_details: { cached_tokens: usage?.cachedContentTokenCount },
  } : usage;
  const recognized = usageMetric(feature === 'complementary' || feature === 'other' ? 'final.transcription' : feature,
    selectedModel, normalizedUsage);
  const input = counter(recognized?.input_tokens);
  const output = counter(recognized?.output_tokens);
  const cached = counter(recognized?.cached_tokens);
  const duration = validDuration(recognized?.audio_seconds) ? recognized.audio_seconds :
    validDuration(seconds) ? seconds : null;
  const metric = {
    occurred_at: new Date().toISOString(),
    provider, model: selectedModel, feature,
    audio_ms: duration === null ? null : Math.round(duration * 1000),
    input_tokens: input, output_tokens: output, cached_tokens: input !== null && cached !== null && cached <= input ? cached : null,
    billable_requests: null,
    attempt_kind: attemptKinds.has(attemptKind) ? attemptKind : 'unknown',
    usage_source: input !== null || output !== null || duration !== null ? 'provider' : 'unreported',
    status: upstream ? upstream.ok ? 'success' : 'error' : 'unknown',
  };
  // No assertion about billing for an SDP handshake or an upstream request without usage.
  metric.billable_requests = upstream?.ok && metric.usage_source === 'provider' ? 1 : null;
  return {
    requestReference: [upstream?.headers.get('x-request-id'), providerId]
      .find(value => typeof value === 'string' && providerReference.test(value)) ?? null,
    metric: { ...metric, ...estimateUsage(metric, {
      audioInputTokens: counter(usage?.input_token_details?.audio_tokens),
      textInputTokens: counter(usage?.input_token_details?.text_tokens),
      serviceTier: typeof serviceTier === 'string' ? serviceTier : null,
    }) },
  };
}

/** @param {string} provider @param {string|null} requestReference */
async function eventId(provider, requestReference) {
  if (!requestReference) return crypto.randomUUID();
  return outputUuid(await crypto.subtle.digest('SHA-256', encoder.encode('nexa-finance-provider-v1:'+provider+':'+requestReference)));
}

function serviceKey(env) {
  try {
    const secret = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
    if (typeof secret === 'string' && secret) return secret;
  } catch { /* Existing legacy configuration remains supported. */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

async function appendEvent(client, actorId, entry) {
  const write = () => client.rpc('nexa_efficiency_append', { p_actor: actorId, p_event: entry })
    .abortSignal(AbortSignal.timeout(2000));
  const first = await write();
  if (!first.error || ![0, 408, 502, 503, 504].includes(first.status)) return first;
  // If an ACK was lost, the exact same id and fields are safe to repeat.
  return write();
}

/**
 * Call only after auth.getUser() and the handler's existing authorization.
 * encounterId is supplied only from a same-user grant verified by assistanceGate.
 * @param {{actorId:string, encounterId?:string|Promise<string|undefined>, env:(name:string)=>string|undefined,
 * createClient:(...args:any[])=>any, waitUntil?:(operation:Promise<void>)=>void, warn?:(code:string)=>void}} options
 * @returns {(observed: MeteredCall) => void}
 */
export function efficiencyRecorder({ actorId, encounterId, createClient, env,
  waitUntil = globalThis.EdgeRuntime?.waitUntil?.bind(globalThis.EdgeRuntime), warn = console.warn } = {}) {
  const warned = () => { try { warn('nexa_efficiency_write_unavailable'); } catch {} };
  try {
    if (env('NEXA_EFFICIENCY_COLLECT') !== '1' || typeof actorId !== 'string' || !UUID.test(actorId)) return noop;
    const endpoint = env('SUPABASE_URL');
    const service = serviceKey(env);
    const secret = env('NEXA_EFFICIENCY_HMAC_KEY');
    if (!endpoint || !service || typeof waitUntil !== 'function') { warned(); return noop; }
    let opaque, client;
    return (observed) => {
      try {
        const fields = sanitizedMetrics(observed);
        if (!fields) return;
        const { requestReference, metric } = fields;
        const work = async () => {
          opaque ??= Promise.resolve(encounterId).then(scope => opaqueEncounter(actorId, scope, secret));
          const [encounter, id] = await Promise.all([opaque, eventId(metric.provider, requestReference)]);
          const entry = { ...metric, event_id: id, encounter_id: encounter };
          client ??= createClient(endpoint, service, { auth: { persistSession: false, autoRefreshToken: false } });
          const reply = await appendEvent(client, actorId, entry);
          if (reply.error) warned();
        };
        waitUntil(work().catch(warned));
      } catch { warned(); }
    };
  } catch { warned(); return noop; }
}
