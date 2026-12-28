import { defineSchema, validate, ID } from './engine.mjs';

// NEXA Radar consult record (Radar 3.3). It travels as the payload of a `radar` entry of the existing Data/Audit capture chain (core/export/chain.mjs: CHAIN_KINDS
// already contains 'radar'); no parallel infrastructure. The Radar is CONSULTIVE: nothing here is a clinical finding and nothing is written to the medical record.
// Automatically recognised information is never validated clinical truth: `validated_by_physician` is true only for a manual physician answer.
export const RADAR_RECORD_VERSION = 'nexa-core-radar-consult-record-v1';
export const QUESTION_ORIGINS = ['library', 'engine_rule', 'ai'];
export const RESPONSE_ORIGINS = ['speech_recognized', 'physician_manual'];
export const DEFER_REASONS = ['skipped', 'does_not_know', 'not_applicable'];
export const CHANGE_KINDS = ['question_presented', 'response', 'response_revised', 'deferred', 'contradiction', 'correction', 'alert', 'alert_review', 'coverage', 'pain'];
const T = (max = 400, extra = {}) => ({ type: 'string', minLength: 1, maxLength: max, ...extra });
const TN = (max = 400) => ({ ...T(max), nullable: true });
const INT = { type: 'integer', min: 0 };
const PRIORITY = { type: 'enum', values: ['critical', 'high', 'moderate', 'low'] };

const PainPartSchema = (name, valueSpec) => defineSchema({ nested: true, name, version: `nexa-core-${name}-v1`, fields: { value: valueSpec, origin: { type: 'enum', values: RESPONSE_ORIGINS }, at: { type: 'iso' } } });
export const PainSchema = defineSchema({
  nested: true, name: 'radar-pain', version: 'nexa-core-radar-pain-v1',
  // qualitative and numeric are SEPARATE facts: neither is derived from the other.
  fields: {
    qualitative: { type: 'schema', schema: PainPartSchema('radar-pain-q', { type: 'enum', values: ['fraca', 'moderada', 'forte'] }), nullable: true },
    numeric: { type: 'schema', schema: PainPartSchema('radar-pain-n', { type: 'integer', min: 0, max: 10 }), nullable: true },
    complement: TN(500),
  },
});
const ContextSchema = defineSchema({ nested: true, name: 'radar-context', version: 'nexa-core-radar-context-v1', fields: { context: T(40), label: T(80) } });
const PathwaySchema = defineSchema({ nested: true, name: 'radar-pathway-ref', version: 'nexa-core-radar-pathway-ref-v1', fields: { id: T(60, { pattern: /^pw\.[a-z0-9-]+$/ }), version: T(16, { pattern: /^\d+\.\d+\.\d+$/ }) } });
const QuestionSchema = defineSchema({
  nested: true, name: 'radar-question', version: 'nexa-core-radar-question-v1',
  fields: { order: { type: 'integer', min: 1 }, item_id: T(80), concept: T(64), origin: { type: 'enum', values: QUESTION_ORIGINS }, pathway: { type: 'schema', schema: PathwaySchema, nullable: true }, priority: PRIORITY, presented_at: { type: 'iso' } },
});
const ResponseSchema = defineSchema({
  nested: true, name: 'radar-response', version: 'nexa-core-radar-response-v1',
  fields: {
    seq: { type: 'integer', min: 1 }, item_id: T(80), concept: T(64), origin: { type: 'enum', values: RESPONSE_ORIGINS }, validated_by_physician: { type: 'boolean' },
    value: T(400), action: { type: 'enum', values: ['answer', 'not_applicable', 'does_not_know', 'recognized'] }, at: { type: 'iso' },
    uncertainty: { type: 'enum', values: ['none', 'uncertain', 'unknown'] }, complement: TN(500),
    evidence_text: TN(400), pain: { type: 'schema', schema: PainSchema, nullable: true }, revisions: INT,
  },
  refine(o, err) { if (o.origin === 'speech_recognized' && o.validated_by_physician) err('validated_by_physician', 'AUTO_NOT_VALIDATED'); if (o.origin === 'physician_manual' && !o.validated_by_physician) err('validated_by_physician', 'MANUAL_IS_VALIDATED'); },
});
const DeferredSchema = defineSchema({ nested: true, name: 'radar-deferred', version: 'nexa-core-radar-deferred-v1', fields: { item_id: T(80), concept: T(64), reason: { type: 'enum', values: DEFER_REASONS }, at: { type: 'iso' } } });
const ContradictionSchema = defineSchema({ nested: true, name: 'radar-contradiction', version: 'nexa-core-radar-contradiction-v1', fields: { item_id: T(80), concept: T(64), detected_at: { type: 'iso' }, resolved: { type: 'boolean' } } });
const CorrectionSchema = defineSchema({ nested: true, name: 'radar-correction', version: 'nexa-core-radar-correction-v1', fields: { item_id: T(80), at: { type: 'iso' }, previous_digest: { type: 'sha256' }, new_digest: { type: 'sha256' }, reason: TN(240) } });
const AlertSchema = defineSchema({
  nested: true, name: 'radar-alert', version: 'nexa-core-radar-alert-v1',
  fields: { alert_id: T(80), concept: T(64), status: { type: 'enum', values: ['active', 'pending', 'reviewed'] }, first_seen: { type: 'iso' }, reviewed_at: { type: 'iso', nullable: true }, reason_digest: { type: 'sha256', nullable: true }, reason_text: TN(240) },
  refine(o, err) { if (o.status === 'reviewed' && !o.reviewed_at) err('reviewed_at', 'REVIEW_TIME_REQUIRED'); },
});
const ChangeSchema = defineSchema({
  nested: true, name: 'radar-change', version: 'nexa-core-radar-change-v1',
  fields: { seq: { type: 'integer', min: 1 }, at: { type: 'iso' }, kind: { type: 'enum', values: CHANGE_KINDS }, ref: T(100), before_digest: { type: 'sha256', nullable: true }, after_digest: { type: 'sha256' } },
});
const CoverageSchema = defineSchema({
  nested: true, name: 'radar-coverage', version: 'nexa-core-radar-coverage-v1',
  fields: { clarified: INT, total: INT, pending: INT, deferred: INT, unreviewed_alerts: INT, auto_recognized: INT, manual_answered: INT, at: { type: 'iso' }, note: { type: 'string', equals: 'Cobertura não é garantia de segurança clínica.' } },
});
const EligibilitySchema = defineSchema({
  nested: true, name: 'radar-eligibility', version: 'nexa-core-radar-eligibility-v1',
  // Never presumed: both default to false; true requires an explicit rights grant (core/schemas/rights-grant.mjs, task 'radar').
  fields: { evaluation: { type: 'boolean' }, evaluation_grant_id: { ...ID, nullable: true }, training: { type: 'boolean' }, training_grant_id: { ...ID, nullable: true } },
  refine(o, err) {
    if (o.evaluation && !o.evaluation_grant_id) err('evaluation_grant_id', 'ELIGIBILITY_REQUIRES_GRANT');
    if (o.training && !o.training_grant_id) err('training_grant_id', 'ELIGIBILITY_REQUIRES_GRANT');
    if (!o.evaluation && o.evaluation_grant_id) err('evaluation_grant_id', 'GRANT_WITHOUT_ELIGIBILITY');
    if (!o.training && o.training_grant_id) err('training_grant_id', 'GRANT_WITHOUT_ELIGIBILITY');
  },
});
const EngineSchema = defineSchema({
  nested: true, name: 'radar-engine', version: 'nexa-core-radar-engine-v1',
  fields: { engine_version: T(60), library_id: T(60), library_version: T(16), model_provider: TN(100), model: TN(100), model_version: TN(100), pipeline_version: T(100) },
  refine(o, err) { const m = [o.model_provider, o.model, o.model_version].filter((x) => x !== null).length; if (m !== 0 && m !== 3) err('model', 'MODEL_PROVENANCE_PARTIAL'); },
});

export const RadarConsultRecordSchema = defineSchema({
  name: 'radar-consult-record', version: RADAR_RECORD_VERSION,
  fields: {
    record_id: ID, consult_id: ID, professional_id: ID, // opaque consult id; professional id is the AUTHORIZED id supplied by the session (never invented). Protected: never exported raw.
    synthetic: { type: 'boolean' }, consultive_only: { type: 'boolean', equals: true }, writes_to_record: { type: 'boolean', equals: false },
    // care = class A. Everything below `audit` belongs to class B. `eligibility` is class C/D gatekeeping.
    evidence_text_authorized: { type: 'boolean' },
    engine: { type: 'schema', schema: EngineSchema },
    contexts: { type: 'array', items: { type: 'schema', schema: ContextSchema }, maxItems: 20 },
    pathways: { type: 'array', items: { type: 'schema', schema: PathwaySchema }, maxItems: 20 },
    questions: { type: 'array', items: { type: 'schema', schema: QuestionSchema }, maxItems: 150 },
    responses: { type: 'array', items: { type: 'schema', schema: ResponseSchema }, maxItems: 300 },
    deferred: { type: 'array', items: { type: 'schema', schema: DeferredSchema }, maxItems: 150 },
    contradictions: { type: 'array', items: { type: 'schema', schema: ContradictionSchema }, maxItems: 50 },
    corrections: { type: 'array', items: { type: 'schema', schema: CorrectionSchema }, maxItems: 100 },
    alerts: { type: 'array', items: { type: 'schema', schema: AlertSchema }, maxItems: 80 },
    coverage: { type: 'schema', schema: CoverageSchema },
    pain_recognized: { type: 'schema', schema: PainSchema, nullable: true },
    started_at: { type: 'iso', nullable: true }, snapshot_at: { type: 'iso' }, ended_at: { type: 'iso', nullable: true },
    change_log: { type: 'array', items: { type: 'schema', schema: ChangeSchema }, maxItems: 1000 },
    eligibility: { type: 'schema', schema: EligibilitySchema },
  },
  refine(o, err) {
    if (!o.evidence_text_authorized) o.responses.forEach((r, i) => { if (r.evidence_text !== null) err(`responses[${i}].evidence_text`, 'EVIDENCE_NOT_AUTHORIZED'); });
    if (!o.evidence_text_authorized) o.alerts.forEach((a, i) => { if (a.reason_text !== null) err(`alerts[${i}].reason_text`, 'EVIDENCE_NOT_AUTHORIZED'); });
    let prev = null;
    o.change_log.forEach((c, i) => { if (c.seq !== i + 1) err(`change_log[${i}].seq`, 'SEQ_GAP'); if (c.before_digest !== prev) err(`change_log[${i}].before_digest`, 'CHAIN_BROKEN'); prev = c.after_digest; });
  },
});
export const validateRadarRecord = (o) => validate(RadarConsultRecordSchema, o);

// ───── Guided Radar (nexa-radar-guiado.js, 2026-12-25): companion record of the same consult ─────
// Append-only log of profile, vitals, hypotheses, questions shown, answers and notices. A changed or undone value is a NEW entry (`revises` points to the earlier one).
// Heard answers are never validated truth. Free text stays out (`text_withheld`) unless explicitly authorised; the heard sentence is never part of this record.
export const RADAR_GUIDED_VERSION = 'nexa-core-radar-guided-record-v1';
export const GUIDED_KINDS = ['profile', 'vital', 'hypothesis', 'question_presented', 'answer', 'skipped', 'notice'];
const GuidedEntrySchema = defineSchema({
  nested: true, name: 'radar-guided-entry', version: 'nexa-core-radar-guided-entry-v1',
  fields: {
    seq: { type: 'integer', min: 1 }, at: { type: 'iso' }, kind: { type: 'enum', values: GUIDED_KINDS }, ref: T(160), value: TN(200), detail: TN(200),
    vital_class: { type: 'enum', values: ['normal', 'baixo', 'alto', 'limitrofe'], nullable: true }, origin: { type: 'enum', values: RESPONSE_ORIGINS },
    needs_confirmation: { type: 'boolean' }, validated_by_physician: { type: 'boolean' }, retracted: { type: 'boolean' }, text_withheld: { type: 'boolean' }, revises: { type: 'integer', min: 1, nullable: true },
  },
  refine(o, err) {
    if (o.validated_by_physician && (o.origin !== 'physician_manual' || !['profile', 'vital', 'answer', 'hypothesis'].includes(o.kind))) err('validated_by_physician', 'AUTO_NOT_VALIDATED');
    if (o.retracted && o.value !== null) err('value', 'RETRACTED_HAS_VALUE');
    if (!o.retracted && o.value === null && !o.text_withheld) err('value', 'VALUE_REQUIRED');
  },
});
export const RadarGuidedRecordSchema = defineSchema({
  name: 'radar-guided-record', version: RADAR_GUIDED_VERSION,
  fields: {
    record_id: ID, consult_id: ID, professional_id: ID, synthetic: { type: 'boolean' }, consultive_only: { type: 'boolean', equals: true }, writes_to_record: { type: 'boolean', equals: false },
    free_text_authorized: { type: 'boolean' }, library_id: { type: 'string', equals: 'nexa.radar.roteiros' }, library_version: T(16, { pattern: /^\d+\.\d+\.\d+$/ }),
    entries: { type: 'array', items: { type: 'schema', schema: GuidedEntrySchema }, maxItems: 1000 }, log_digest: { type: 'sha256' }, snapshot_at: { type: 'iso' }, eligibility: { type: 'schema', schema: EligibilitySchema },
  },
  refine(o, err) {
    const last = new Map();
    o.entries.forEach((e, i) => {
      const k = e.kind + '|' + e.ref, prev = last.get(k) ?? null;
      if (e.seq !== i + 1) err(`entries[${i}].seq`, 'SEQ_GAP');
      if (e.revises !== prev) err(`entries[${i}].revises`, 'REVISION_BROKEN');
      if (e.text_withheld && o.free_text_authorized) err(`entries[${i}].text_withheld`, 'WITHHELD_BUT_AUTHORIZED');
      last.set(k, e.seq);
    });
  },
});
export const validateRadarGuidedRecord = (o) => validate(RadarGuidedRecordSchema, o);

// Auditoria do ensaio local de documentação por fatos. Registro separado do
// Radar consultivo, aceito apenas para consultas inventadas de desenvolvimento.
// A cadeia clínica e a captura do Radar continuam com os contratos anteriores.
export const FACTS_AUDIT_VERSION = 'nexa-core-offline-facts-audit-v1';
const TextoFato = { type: 'string', maxLength: 20000 };
const RefFato = { type: 'integer', min: 1 };
const RefsFatos = { type: 'array', items: RefFato };
const ProvasFatos = { type: 'array', items: T(20000) };
const FatoOfflineSchema = defineSchema({ nested: true, name: 'offline-fact', version: 'nexa-core-offline-fact-v1', fields: {
  id: RefFato, tipo: { type: 'enum', values: ['sintoma', 'doenca', 'passado', 'remedio', 'alergia', 'familia', 'idade', 'sexo'] },
  valor: { type: 'enum', values: ['sim', 'nao'] }, fato: T(20000), origem: { type: 'enum', values: ['modelo', 'regra'] },
  pedaco: T(200), linha: RefFato, trecho: T(20000), pergunta: TN(20000), provas: { ...ProvasFatos, minItems: 1 },
  confirmado_pelo_medico: { type: 'boolean', equals: false },
} });
const FraseOfflineSchema = defineSchema({ nested: true, name: 'offline-fact-sentence', version: 'nexa-core-offline-fact-sentence-v1', fields: {
  campo: { type: 'enum', values: ['queixa_principal', 'hda', 'comorbidades', 'antecedentes', 'medicacoes', 'alergias', 'meta_sexo', 'meta_idade_anos'] },
  texto: TextoFato, fatos: RefsFatos, provas: ProvasFatos,
} });
const DescarteOfflineSchema = defineSchema({ nested: true, name: 'offline-fact-rejection', version: 'nexa-core-offline-fact-rejection-v1', fields: {
  pedaco: T(200), linha: T(20000), motivo: T(500),
} });
const AvisoOfflineSchema = defineSchema({ nested: true, name: 'offline-fact-notice', version: 'nexa-core-offline-fact-notice-v1', fields: {
  motivo: T(20000), pedaco: { ...T(200), required: false }, linha: { ...RefFato, required: false },
  trecho: { ...T(20000), required: false }, fatos: { ...RefsFatos, required: false }, provas: { ...ProvasFatos, required: false },
} });
export const FactsOfflineAuditSchema = defineSchema({ name: 'offline-facts-audit', version: FACTS_AUDIT_VERSION, fields: {
  sintetico: { type: 'boolean', equals: true }, classe: { type: 'string', equals: 'desenvolvimento' },
  elegivel_avaliacao: { type: 'boolean', equals: false }, elegivel_treino: { type: 'boolean', equals: false },
  confirmado_pelo_medico: { type: 'boolean', equals: false }, transcricao_sha256: { type: 'sha256' },
  fatos: { type: 'array', items: { type: 'schema', schema: FatoOfflineSchema } },
  frases_cruas: { type: 'array', items: { type: 'schema', schema: FraseOfflineSchema } },
  frases: { type: 'array', items: { type: 'schema', schema: FraseOfflineSchema } },
  descartes: { type: 'array', items: { type: 'schema', schema: DescarteOfflineSchema } },
  avisos: { type: 'array', items: { type: 'schema', schema: AvisoOfflineSchema } },
}, refine(o, err) {
  const fatos = new Map(o.fatos.map(f => [f.id, f]));
  if (fatos.size !== o.fatos.length) err('fatos', 'DUPLICATE_FACT');
  o.fatos.forEach((f, i) => { if (!f.provas.includes(f.trecho) || f.pergunta && !f.provas.includes(f.pergunta)) err(`fatos[${i}].provas`, 'MISSING_EVIDENCE'); });
  for (const campo of ['frases', 'frases_cruas', 'avisos']) o[campo].forEach((f, i) => {
    if ((f.fatos || []).some(id => !fatos.has(id))) err(`${campo}[${i}].fatos`, 'UNKNOWN_FACT');
    if (f.provas && campo !== 'avisos') {
      const provas = new Set((f.fatos || []).flatMap(id => fatos.get(id)?.provas || []));
      if (f.provas.some(p => !provas.has(p)) || [...provas].some(p => !f.provas.includes(p))) err(`${campo}[${i}].provas`, 'EVIDENCE_MISMATCH');
    }
  });
} });
export const validateFactsOfflineAudit = o => validate(FactsOfflineAuditSchema, o);

// Ensaio de separação de falantes, sem captura clínica ou impressões vocais.
export const SPEAKERS_OFFLINE_VERSION = 'nexa-core-offline-speakers-v1';
const SPEAKER_ROLE = { type: 'enum', values: ['MÉDICO', 'PACIENTE', 'ACOMPANHANTE', 'INCERTO'] };
const SpeakerOfflineLineSchema = defineSchema({ nested: true, name: 'offline-speaker-line', version: SPEAKERS_OFFLINE_VERSION, fields: {
  texto: T(20000), grupo: { type: 'integer', min: 0, max: 1, nullable: true },
  folga: { type: 'number', min: 0, max: 1 }, papel: SPEAKER_ROLE,
}, refine(o, err) {
  if (o.grupo === null && o.folga !== 0) err('folga', 'VOICE_UNCERTAIN');
} });
const papelAutomaticoValido = l => l.papel === 'INCERTO' || l.grupo !== null && l.folga >= .15;
const SpeakerOfflineMeasureSchema = defineSchema({ nested: true, name: 'offline-speaker-measure', version: SPEAKERS_OFFLINE_VERSION, fields: {
  acerto: INT, erro: INT, incerto: INT, palavras_referencia: INT, palavras_transcritas: INT, referencia_sem_par: INT, transcricao_sem_par: INT,
} });
const SpeakerOfflineBase = {
  sintetico: { type: 'boolean', equals: true }, classe: { type: 'string', equals: 'desenvolvimento' },
  elegivel_avaliacao: { type: 'boolean', equals: false }, elegivel_treino: { type: 'boolean', equals: false },
  linhas: { type: 'array', items: { type: 'schema', schema: SpeakerOfflineLineSchema } },
  aviso: { ...T(500), required: false },
};
export const SpeakersOfflineAuditSchema = defineSchema({ name: 'offline-speakers-audit', version: SPEAKERS_OFFLINE_VERSION, fields: {
  ...SpeakerOfflineBase,
  origem: { type: 'string', equals: 'inferencia_voz_texto' }, confirmado_pelo_medico: { type: 'boolean', equals: false },
  medida: { type: 'schema', schema: SpeakerOfflineMeasureSchema }, aviso_segmentos: { ...T(500), required: false },
}, refine(o, err) {
  o.linhas.forEach((l, i) => { if (!papelAutomaticoValido(l)) err(`linhas[${i}].papel`, 'VOICE_UNCERTAIN'); });
} });
export const validateSpeakersOfflineAudit = o => validate(SpeakersOfflineAuditSchema, o);

// Cada fotografia do ensaio ao vivo conserva as confirmações explícitas por
// trecho, em ordem de ação. O papel automático continua sem validação médica.
export const SPEAKERS_OFFLINE_LIVE_VERSION = 'nexa-core-offline-speakers-live-v1';
const SpeakerOfflineConfirmationSchema = defineSchema({ nested: true, name: 'offline-speaker-confirmation', version: SPEAKERS_OFFLINE_LIVE_VERSION, fields: {
  indice: INT, papel: { type: 'enum', values: ['MÉDICO', 'PACIENTE', 'ACOMPANHANTE'] }, at: { type: 'iso' },
} });
export const SpeakersOfflineLiveSchema = defineSchema({ name: 'offline-speakers-live', version: SPEAKERS_OFFLINE_LIVE_VERSION, fields: {
  ...SpeakerOfflineBase, confirmacoes: { type: 'array', items: { type: 'schema', schema: SpeakerOfflineConfirmationSchema } },
}, refine(o, err) {
  const confirmados = new Map(o.confirmacoes.map(c => [c.indice, c.papel]));
  for (const indice of confirmados.keys()) if (indice >= o.linhas.length) err('confirmacoes', 'UNKNOWN_SEGMENT');
  o.linhas.forEach((l, i) => {
    if (confirmados.has(i) ? l.papel !== confirmados.get(i) : !papelAutomaticoValido(l)) err(`linhas[${i}].papel`, 'VOICE_UNCERTAIN');
  });
} });
export const validateSpeakersOfflineLive = o => validate(SpeakersOfflineLiveSchema, o);

// Revisão de uma consulta inventada falada. Somente contagens, tempos e
// opções; nenhuma evidência textual, identidade ou autorização de treino.
export const VOICE_TEST_VERSION = 'nexa-core-offline-voice-test-v1';
export const OFFLINE_PIPELINE_VERSION = 'core-offline/1';
export const VOICE_TEST_FIELDS = ['queixa_principal', 'hda', 'comorbidades', 'antecedentes', 'medicacoes', 'alergias'];
export const VOICE_TEST_STAGES = ['transcricao', 'quem_falou', 'leitura', 'conferencia', 'montagem'];
const VoiceCountsSchema = defineSchema({ nested: true, name: 'voice-test-counts', version: VOICE_TEST_VERSION,
  fields: { certo: { ...INT, max: 1 }, faltou: { ...INT, max: 1 }, errado: { ...INT, max: 1 } },
  refine(o, err) { if (o.certo + o.faltou + o.errado !== 1) err('certo', 'ONE_RATING_REQUIRED'); },
});
export const VoiceTestSchema = defineSchema({ name: 'offline-voice-test', version: VOICE_TEST_VERSION, fields: {
  por_campo: { type: 'schema', schema: defineSchema({ nested: true, name: 'voice-test-fields', version: VOICE_TEST_VERSION,
    fields: Object.fromEntries(VOICE_TEST_FIELDS.map(k => [k, { type: 'schema', schema: VoiceCountsSchema }])) }) },
  tempos: { type: 'schema', schema: defineSchema({ nested: true, name: 'voice-test-times', version: VOICE_TEST_VERSION,
    fields: { audio: { type: 'number', min: 0, max: 480 }, ...Object.fromEntries(VOICE_TEST_STAGES.map(k => [k, { type: 'number', min: 0 }])) } }) },
  versao_pipeline: { type: 'string', equals: OFFLINE_PIPELINE_VERSION },
  versao_fatos: { type: 'string', equals: FACTS_AUDIT_VERSION },
  somente_texto: { type: 'boolean' }, whisper_gpu: { type: 'boolean' },
  sintetico: { type: 'boolean', equals: true },
  elegivel_avaliacao: { type: 'boolean', equals: false },
  elegivel_treino: { type: 'boolean', equals: false },
} });
export const validateVoiceTest = o => validate(VoiceTestSchema, o);
