import { ASSESSMENT_RECORD_VERSION, validateAssessmentRecord } from '../schemas/assessment-record.mjs';
import { pseudonymFor } from './export.mjs';
import consulta from '../../nexa-modo-consulta.js';
import { canonicalize } from '../lib/util.mjs';

const actions = new Map([
  ['complaint_symptoms_prefilled', 'complaint_symptoms'],
  ['spoken_assessment_recognized', 'speech_recognized'],
  ['physician_diagnoses_changed', 'physician_manual'],
]);
const fail = code => { throw new Error(code); };
const same = (a, b) => canonicalize(a) === canonicalize(b);
const codes = items => items.map(x => x.cid || '');
const exactKeys = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(k => keys.includes(k));

function normalizeItems(items) {
  if (!Array.isArray(items)) fail('ASSESSMENT_ITEMS_REQUIRED');
  return items.map(item => {
    if (!exactKeys(item, ['nome', 'cid']) || typeof item.nome !== 'string' || typeof item.cid !== 'string') fail('ASSESSMENT_ITEM_INVALID');
    const interrogado = item.nome.endsWith('?');
    return { nome: interrogado ? item.nome.slice(0, -1) : item.nome, cid: item.cid || null, interrogado };
  });
}

function assertRecord(record) {
  if (!validateAssessmentRecord(record).ok) fail('ASSESSMENT_RECORD_INVALID');
}

/** Accepts processing_meta (or the bridge's meta snapshot). A prior Core record is
 * required when the app has overwritten item names/uncertainty. Never infer them from CIDs.
 * The caller must preserve the previous validated record for the same encounter. */
export function buildAssessmentRecord({ meta, professionalId, consultId, salt, previous = null }) {
  if (typeof professionalId !== 'string' || !professionalId || typeof consultId !== 'string' || !consultId) fail('ASSESSMENT_SCOPE_REQUIRED');
  const pseudonym = pseudonymFor({ professional_id: professionalId, consult_id: consultId }, salt);
  const processing = meta?.lastProcessedMeta ?? meta;
  const review = meta?.hypothesisReview ?? processing?.hypothesisReview;
  const events = processing?.assessment_reviews;
  if (!Array.isArray(events) || !exactKeys(review, ['status', 'ai', 'final', 'cid', 'source', 'cid_automatico', 'diagnosticos']) || !Array.isArray(review.diagnosticos)) fail('ASSESSMENT_META_REQUIRED');
  if (previous) {
    assertRecord(previous);
    if (previous.pseudonym !== pseudonym || previous.history.length > events.length) fail('ASSESSMENT_HISTORY_MISMATCH');
  }
  const current = normalizeItems(review.diagnosticos);
  const history = [];
  for (const [i, event] of events.entries()) {
    const origem = actions.get(event?.action);
    const speech = origem === 'speech_recognized', manual = origem === 'physician_manual';
    const keys = ['at', 'actor_user_id', 'action', 'source', 'previous_cids', 'resulting_cids', 'confirmed', 'itens'];
    if (speech) keys.push('speaker_labelled');
    if (!origem || !exactKeys(event, keys) || event.actor_user_id !== professionalId || !Array.isArray(event.previous_cids) || !Array.isArray(event.resulting_cids)) fail('ASSESSMENT_EVENT_INVALID');
    if (!same(event.previous_cids, history.length ? codes(history.at(-1).itens) : [])) fail('ASSESSMENT_HISTORY_MISMATCH');
    if (manual ? event.source !== 'commercial41' || (event.confirmed !== undefined && event.confirmed !== false) : event.source !== consulta.VERSAO || event.confirmed !== false) fail('ASSESSMENT_PROVENANCE_INVALID');
    let attributed = null;
    if (speech) {
      const labels = event.speaker_labelled;
      if (!Array.isArray(labels) || labels.length !== event.resulting_cids.length || !labels.every(x => typeof x === 'boolean')) fail('ASSESSMENT_SPEAKER_INVALID');
      attributed = labels.every(x => x === true) ? true : labels.every(x => x === false) ? false : null;
    }
    const saved = previous?.history[i];
    const own = event.itens === undefined ? null : normalizeItems(event.itens);   // app from 2026-12-28 on keeps names and doubt in each event
    if (!saved && !own && i !== events.length - 1) fail('ASSESSMENT_HISTORY_UNAVAILABLE');
    const entry = {
      seq: i + 1, at: event.at, origem, itens: own ?? (saved ? saved.itens : current), confirmado: false,
      fala_atribuida_ao_medico: attributed, versao_reconhecedor: manual ? null : event.source, revisa: i || null,
    };
    if (!same(event.resulting_cids, codes(entry.itens)) || (saved && !same(saved, entry))) fail('ASSESSMENT_HISTORY_MISMATCH');
    history.push(entry);
  }
  if (!same(history.at(-1)?.itens ?? [], current)) fail('ASSESSMENT_HISTORY_MISMATCH');
  const last = history.at(-1);
  const automatic = last?.origem === 'speech_recognized' ? 'fala' : last?.origem === 'complaint_symptoms' ? 'sintoma' : '';
  if ((review.cid_automatico ?? '') !== automatic || (automatic && (review.status !== 'pending' || review.source !== last.origem))) fail('ASSESSMENT_REVIEW_INVALID');
  const record = {
    schema_version: ASSESSMENT_RECORD_VERSION, pseudonym, history: structuredClone(history),
    eligibility: { evaluation: false, evaluation_grant_id: null, training: false, training_grant_id: null },
  };
  assertRecord(record);
  return record;
}
