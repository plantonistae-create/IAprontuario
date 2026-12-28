// Guided Radar → NEXA Core record. Pure. Same consult id as core/radar/record.mjs, so both records of a visit can be joined; travels on the chain kind 'radar'.
import { digestOf, sha256 } from '../lib/util.mjs';
import { validateRadarGuidedRecord, RADAR_GUIDED_VERSION } from '../schemas/radar-record.mjs';
import { pseudonymFor, REAL_EXPORT_ENABLED } from './export.mjs';
import guiado from '../../nexa-radar-guiado-core.js';

const KIND = { perfil: 'profile', vital: 'vital', hipotese: 'hypothesis', pergunta: 'question_presented', resposta: 'answer', pulada: 'skipped', aviso: 'notice' };
const CODED = new Set(['Sim', 'Não', 'Não se aplica']);
const measured = (s) => /^\d{1,3}([.,]\d+)?(\s?(°C|\/10|%))?$/.test(s);
// The VALUE itself must be coded, a number or a recognised time expression, whatever the question type; anything else is free text and is withheld without authorisation.
const structured = (x) => {
  if (x.tipo !== 'resposta') return true;
  const q = guiado.BANCO[x.ref];
  return CODED.has(x.valor) || (!!q && ((q.tipo === 'num' && /^\d{1,3}([.,]\d+)?$/.test(x.valor)) || (q.tipo === 'tempo' && guiado.ehTempo(x.valor)) || (q.dor && /^(10|\d)\/10$/.test(x.valor)) || (q.ops || []).some((o) => o[0] === x.valor)));
};

/** Single minimisation rule for every path that shows or exports a guided entry. */
export function minimizeGuidedValue({ tipo, ref, valor, extra }, authorized = false) {
  const hideValue = !authorized && valor != null && !structured({ tipo, ref, valor }), hideDetail = !authorized && !!extra && !measured(extra);
  return { value: hideValue ? null : valor ?? null, detail: hideDetail ? null : extra || null, text_withheld: hideValue || hideDetail };
}

export function buildGuidedRecord({ snapshot, meta = {} }) {
  const g = snapshot?.guided;
  if (typeof snapshot?.owner !== 'string' || !snapshot.owner) throw new Error('PROFESSIONAL_REQUIRED');
  if (typeof snapshot.encounter !== 'string' || !snapshot.encounter) throw new Error('ENCOUNTER_REQUIRED');
  if (g?.formato !== guiado.FORMATO || !Array.isArray(g.registro)) throw new Error('GUIDED_FORMAT_UNKNOWN');
  const now = meta.now || new Date().toISOString(), authorized = meta.freeTextAuthorized === true;
  const entries = g.registro.map((x) => {
    const retracted = x.valor === null, m = minimizeGuidedValue(x, authorized), kind = KIND[x.tipo];
    return { seq: x.seq, at: x.at, kind, ref: x.ref, value: m.value, detail: m.detail, vital_class: x.classe || null, origin: x.origem, needs_confirmation: x.confirmar === true,
      validated_by_physician: x.origem === 'physician_manual' && !retracted && ['profile', 'vital', 'answer', 'hypothesis'].includes(kind), retracted, text_withheld: m.text_withheld, revises: x.revisa };
  });
  const record = {
    schema_version: RADAR_GUIDED_VERSION, record_id: meta.recordId || 'rg-' + sha256('radar-guided|' + snapshot.encounter + '|' + now).slice(0, 24),
    consult_id: meta.consultId || 'c-' + sha256('radar-consult|' + snapshot.encounter).slice(0, 32), professional_id: snapshot.owner, synthetic: meta.synthetic === true, consultive_only: true, writes_to_record: false,
    free_text_authorized: authorized, library_id: 'nexa.radar.roteiros', library_version: g.roteiros, entries, log_digest: digestOf(entries), snapshot_at: now,
    eligibility: { evaluation: false, evaluation_grant_id: null, training: false, training_grant_id: null },
  };
  const v = validateRadarGuidedRecord(record);
  if (!v.ok) throw new Error('GUIDED_RECORD_INVALID: ' + JSON.stringify(v.errors).slice(0, 400));
  return record;
}
export function verifyGuidedRecord(record) {
  const v = validateRadarGuidedRecord(record), reasons = v.ok ? [] : ['SCHEMA'];
  if (record?.log_digest !== digestOf(record?.entries ?? null)) reasons.push('LOG_DIGEST');
  return { ok: !reasons.length, reasons };
}
// Export accepts only library references and structured values, even when the stored record authorised text.
const profileValues = {
  sexo: guiado.SEXOS.map(([id]) => id), faixa: guiado.FAIXAS.map(([id]) => id),
  idade: Object.values(guiado.IDADES).flat().map(([id]) => id), gestante: ['sim', 'nao'], co2: ['sim', 'nao'],
};
const notices = new Set([
  'Febre em menor de 3 meses: grupo de alto risco',
  'Febre ou hipotermia com PA baixa, saturação baixa ou sonolência: pensar em sepse',
  'Febre com FC alta para a idade: maior risco de infecção grave',
  'Febre com FR alta para a idade: maior risco de infecção grave',
  'PA muito alta com sintoma de órgão-alvo: pensar em emergência hipertensiva',
  'Gestante com PA a partir de 140x90: pensar em pré-eclâmpsia',
  'Pele ou mucosa com falta de ar, desmaio ou PA baixa: critério de anafilaxia',
  'Sangue, muco ou pus nas fezes com febre: rever critério de antibiótico e exame',
  'Febre após quimioterapia: pensar em neutropenia febril',
  'Febre com rigidez: pensar em síndrome neuroléptica maligna ou meningite',
]);
function exportableEntry(e) {
  if (e.detail !== null && (e.kind !== 'answer' || !measured(e.detail))) return false;
  const valueIs = (values) => e.value === null || values.includes(e.value);
  const question = Object.hasOwn(guiado.BANCO, e.ref) || guiado.ESSENCIAIS.some((q) => q.id === e.ref);
  switch (e.kind) {
    case 'profile': return Object.hasOwn(profileValues, e.ref) && valueIs(profileValues[e.ref]);
    case 'vital': return guiado.VITAIS.some(([id]) => id === e.ref) && (e.value === null || guiado.lerVital(e.ref, e.value)?.texto === e.value);
    case 'hypothesis': return Object.hasOwn(guiado.PROTOCOLOS, e.ref) && valueIs(['ativa']);
    case 'answer': return question && (e.value === null || structured({ tipo: 'resposta', ref: e.ref, valor: e.value }));
    case 'question_presented': return question && valueIs(['apresentada']);
    case 'skipped': return question && valueIs(['pulada']);
    case 'notice': return valueIs(['exibido']) && (notices.has(e.ref) || /^Glicemia \d{1,3}(\.\d+)?(?:: hipoglicemia| com sintoma: pensar em cetoacidose ou estado hiperosmolar)$/.test(e.ref));
    default: return false;
  }
}
/** Class A (care) and B (audit trail) apart, pseudonymised; C and D are never presumed. Real records are refused while real export is off. */
export function splitGuidedClasses(record, { salt }) {
  if (record.synthetic !== true && !REAL_EXPORT_ENABLED) throw new Error('REAL_EXPORT_DISABLED');
  const v = verifyGuidedRecord(record); if (!v.ok) throw new Error('RECORD_UNVERIFIED: ' + v.reasons.join(','));
  if (!record.entries.every(exportableEntry)) throw new Error('GUIDED_EXPORT_UNSTRUCTURED');
  const pseudonym = pseudonymFor(record, salt), last = new Map(); for (const e of record.entries) last.set(e.kind + '|' + e.ref, e);
  return {
    A: { pseudonym, library_version: record.library_version, current: [...last.values()].filter((e) => !e.retracted) },
    B: { pseudonym, entries: record.entries, log_digest: record.log_digest },
    C: { pseudonym, eligible: false, reason: 'NOT_AUTHORIZED_FOR_EVALUATION' }, D: { pseudonym, eligible: false, reason: 'TRAINING_DISABLED' },
  };
}
