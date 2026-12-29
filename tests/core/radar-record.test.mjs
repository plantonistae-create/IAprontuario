import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildRadarRecord, verifyRadarRecord, deriveChangeLog } from '../../core/radar/record.mjs';
import { splitDataClasses, buildRadarExportManifest, verifyRadarExportManifest, REAL_EXPORT_ENABLED, TRAINING_ENABLED, pseudonymFor } from '../../core/radar/export.mjs';
import { validateRadarRecord, RadarConsultRecordSchema } from '../../core/schemas/index.mjs';
import { CHAIN_KINDS } from '../../core/export/chain.mjs';
import { SALT } from './helpers.mjs';

const require = createRequire(import.meta.url);
globalThis.window = globalThis; const E = require('../../nexa-radar-engine'); globalThis.NexaRadarEngine = E; require('../../nexa-radar-controller');
const C = globalThis.NexaRadarController;
const OWNER = '2c1c3b2a-0000-4000-8000-000000000001';
const NOTE = { hda: 'Dor no pescoço.', exame_fisico: 'Sem alterações.' };
function session(transcript = 'Paciente: Estou com dor no pescoço há dois dias. Febre não.\nMédico: Tem alguma alergia?\nPaciente: Não.') {
  const fields = structuredClone(NOTE); let applied = 0;
  const api = C.create({ context: () => ({ fields, transcript }), publish() {}, apply() { applied++; }, analyze: () => new Promise(() => {}), persist() {} });
  api.setOwner(OWNER); api.recalculate({ force: true });
  return { api, fields, applied: () => applied };
}
const build = (api, meta = {}) => buildRadarRecord({ snapshot: api.snapshot(), state: api.state, meta: { synthetic: true, now: '2026-12-04T12:00:00.000Z', ...meta } });

test('the Radar record travels on the existing Data/Audit chain kind "radar" (no parallel infrastructure)', () => { assert.ok(CHAIN_KINDS.includes('radar')); });

test('builds a valid versioned record from a real controller session: questions with origin+pathway, manual vs recognised answers, pain kept separate', () => {
  const { api, fields, applied } = session();
  const pain = api.state.items.find((i) => i.concept === 'intensity'); api.respond(pain.id, 'Intensidade da dor: forte; Escala numérica: 7/10', 'answer', { pain: { qualitative: 'forte', numeric: 7 } });
  const fr = api.state.items.find((i) => i.concept === 'focal'); api.noteDeferred(fr.id);
  const r = build(api);
  assert.equal(validateRadarRecord(r).ok, true, JSON.stringify(validateRadarRecord(r).errors));
  assert.equal(r.consultive_only, true); assert.equal(r.writes_to_record, false); assert.equal(r.professional_id, OWNER);
  assert.notEqual(r.consult_id, api.snapshot().encounter, 'consult id is opaque, not the raw encounter id');
  assert.ok(r.pathways.some((p) => p.id === 'pw.cervicalgia' && p.version === '1.0.0')); assert.equal(r.engine.library_id, 'nexa.radar.pathways'); assert.equal(r.engine.engine_version, E.ENGINE_VERSION);
  assert.ok(r.questions.every((q, i) => q.order === i + 1 && q.presented_at) && r.questions.some((q) => q.origin === 'library' && q.pathway));
  const manual = r.responses.find((x) => x.concept === 'intensity');
  assert.equal(manual.origin, 'physician_manual'); assert.equal(manual.validated_by_physician, true);
  assert.equal(manual.pain.qualitative.value, 'forte'); assert.equal(manual.pain.numeric.value, 7); assert.equal(manual.pain.qualitative.origin, 'physician_manual'); assert.ok(manual.pain.numeric.at);
  const recognised = r.responses.filter((x) => x.origin === 'speech_recognized'); assert.ok(recognised.length >= 1, 'speech-recognised items present');
  assert.ok(recognised.every((x) => x.validated_by_physician === false), 'automatic ≠ validated');
  assert.ok(r.deferred.some((d) => d.item_id === fr.id));
  assert.equal(r.coverage.note, 'Cobertura não é garantia de segurança clínica.');
  assert.equal(applied(), 0); assert.deepEqual(fields, NOTE);
  assert.deepEqual(r.eligibility, { evaluation: false, evaluation_grant_id: null, training: false, training_grant_id: null }, 'eligibility is never presumed');
  assert.equal(verifyRadarRecord(r).ok, true);
});

test('transcript text and review justifications are included only when authorised (minimisation)', () => {
  const { api } = session();
  const off = build(api); assert.ok(off.responses.every((x) => x.evidence_text === null)); assert.equal(JSON.stringify(off).includes('Paciente: Não'), false);
  const on = build(api, { evidenceTextAuthorized: true }); assert.equal(on.evidence_text_authorized, true);
  // an unauthorised record carrying evidence text is refused by the schema
  const bad = structuredClone(on); bad.evidence_text_authorized = false;
  if (!bad.responses.some((x) => x.evidence_text !== null)) bad.responses[0].evidence_text = 'texto';
  assert.ok(validateRadarRecord(bad).errors.some((e) => e.code === 'EVIDENCE_NOT_AUTHORIZED'));
});

test('schema invariants: automatic answers cannot be physician-validated, eligibility needs a grant, no clinical write flag, strict fields', () => {
  const { api } = session(); const r = build(api);
  const a = structuredClone(r); const rec = a.responses.find((x) => x.origin === 'speech_recognized'); rec.validated_by_physician = true;
  assert.ok(validateRadarRecord(a).errors.some((e) => e.code === 'AUTO_NOT_VALIDATED'));
  const b = structuredClone(r); b.eligibility.training = true; assert.ok(validateRadarRecord(b).errors.some((e) => e.code === 'ELIGIBILITY_REQUIRES_GRANT'));
  const c = structuredClone(r); c.writes_to_record = true; assert.equal(validateRadarRecord(c).ok, false);
  const d = structuredClone(r); d.unexpected = 1; assert.ok(validateRadarRecord(d).errors.some((e) => e.code === 'UNKNOWN_FIELD'));
  const e = structuredClone(r); e.engine.model = 'm'; assert.ok(validateRadarRecord(e).errors.some((x) => x.code === 'MODEL_PROVENANCE_PARTIAL'));
  assert.equal(RadarConsultRecordSchema.version, 'nexa-core-radar-consult-record-v1');
});

test('change log is append-only and tamper-evident; a revised answer keeps its history', () => {
  const { api } = session(); const it = api.state.items.find((i) => i.concept === 'intensity');
  api.respond(it.id, 'Intensidade da dor: moderada', 'answer', { pain: { qualitative: 'moderada' } });
  const ledger = E.answer({ fields: NOTE, transcript: '' }, api.snapshot().ledger, it, 'Escala numérica: 4/10', 'answer', { write: false, pain: { numeric: 4 } }).ledger;
  const snap = { ...api.snapshot(), ledger }; const r = buildRadarRecord({ snapshot: snap, state: api.state, meta: { synthetic: true, now: '2026-12-04T12:00:00.000Z' } });
  const resp = r.responses.find((x) => x.concept === 'intensity'); assert.equal(resp.revisions, 1);
  assert.ok(r.change_log.some((c) => c.kind === 'response_revised'));
  assert.deepEqual(deriveChangeLog(r), r.change_log);
  const t = structuredClone(r); t.responses.find((x) => x.concept === 'intensity').pain.numeric.value = 9; assert.deepEqual(verifyRadarRecord(t).reasons, ['CHANGE_LOG_MISMATCH']);
  const u = structuredClone(r); u.change_log.pop(); assert.equal(verifyRadarRecord(u).ok, false);
});

test('Core data classes A/B/C/D are logically separate; C/D never presume eligibility; training is off; protected ids are pseudonymised', () => {
  const { api } = session(); const r = build(api); const { A, B, C: Cc, D } = splitDataClasses(r, { salt: SALT });
  assert.ok(A.questions && A.responses && !('alerts' in A) && !('change_log' in A));
  assert.ok(B.alerts && B.change_log && B.engine && !('responses' in B));
  assert.equal(Cc.eligible, false); assert.equal(Cc.reason, 'NOT_AUTHORIZED_FOR_EVALUATION'); assert.equal(D.eligible, false); assert.equal(D.reason, 'TRAINING_DISABLED');
  assert.equal(TRAINING_ENABLED, false);
  const flat = JSON.stringify({ A, B, Cc, D }); assert.equal(flat.includes(OWNER), false); assert.equal(flat.includes(r.consult_id), false);
  assert.equal(pseudonymFor(r, SALT), A.pseudonym); assert.throws(() => pseudonymFor(r, 'short'), /PSEUDONYM_SALT_REQUIRED/);
});

test('verifiable export manifest for synthetic records; real-data export stays disabled; tampering is detected', () => {
  assert.equal(REAL_EXPORT_ENABLED, false);
  const { api } = session(); const synth = build(api); const m = buildRadarExportManifest([synth], { salt: SALT, generatedAt: '2026-12-04T12:00:00.000Z' });
  assert.equal(m.real_export_enabled, false); assert.equal(m.training_enabled, false); assert.equal(m.record_count, 1); assert.match(m.banner, /SYNTHETIC/);
  assert.deepEqual(verifyRadarExportManifest(m, [synth], { salt: SALT }), { ok: true, reasons: [] });
  const real = { ...synth, synthetic: false }; assert.throws(() => buildRadarExportManifest([real], { salt: SALT }), /REAL_EXPORT_DISABLED/);
  const forged = structuredClone(synth); forged.responses[0].value += ' (alterado)'; assert.equal(verifyRadarExportManifest(m, [forged], { salt: SALT }).ok, false);
  assert.equal(verifyRadarExportManifest({ ...m, real_export_enabled: true }, [synth], { salt: SALT }).ok, false);
  assert.throws(() => buildRadarExportManifest([], { salt: SALT }), /EXPORT_EMPTY/);
});

test('a record needs an authorised professional and an encounter (never invented)', () => {
  const { api } = session(); const s = api.snapshot();
  assert.throws(() => buildRadarRecord({ snapshot: { ...s, owner: '' }, state: api.state }), /PROFESSIONAL_REQUIRED/);
  assert.throws(() => buildRadarRecord({ snapshot: { ...s, encounter: '' }, state: api.state }), /ENCOUNTER_REQUIRED/);
});

test('guided Radar: profile, vitals and answers with corrections become a verifiable append-only Core record; heard answers are never validated', async () => {
  const P = require('../../nexa-radar-guiado-core.js'), { buildGuidedRecord, verifyGuidedRecord, splitGuidedClasses } = await import('../../core/radar/guided.mjs');
  const e = P.novoEstado(), log = [], at = (n) => '2026-12-25T12:00:0' + n + '.000Z';
  e.perfil = { sexo: 'F', faixa: 'adulto', gestante: 'nao' }; e.vitais.sat = '92'; P.registrar(e, log, at(0), 'physician_manual');
  for (const f of P.frases('Paciente: Estou com diarreia desde ontem.\nMédico: Tem sangue, muco ou pus nas fezes?\nPaciente: Não.')) P.ouvir(e, f);
  P.registrar(e, log, at(1), 'speech_recognized');
  P.gravar(e, 'sangue', { v: 'Sim', origem: 'clique' }); P.gravar(e, 'medic', { v: 'Sim', extra: 'losartana da vizinha', origem: 'clique' }); P.registrar(e, log, at(2), 'physician_manual');
  P.desfazer(e, 'medic'); P.registrar(e, log, at(3), 'physician_manual');
  const snapshot = { owner: OWNER, encounter: 'enc-guided', guided: P.guardar(e, log) };
  const r = buildGuidedRecord({ snapshot, meta: { synthetic: true, now: at(4) } });
  assert.equal(verifyGuidedRecord(r).ok, true);
  const s = r.entries.filter((x) => x.kind === 'answer' && x.ref === 'sangue');
  assert.deepEqual(s.map((x) => [x.value, x.origin, x.validated_by_physician]), [['Não', 'speech_recognized', false], ['Sim', 'physician_manual', true]]); assert.equal(s[1].revises, s[0].seq, 'the heard answer survives');
  assert.deepEqual(r.entries.filter((x) => x.ref === 'medic').map((x) => [x.value, x.retracted, x.text_withheld]), [['Sim', false, true], [null, true, false]]);
  assert.ok(!JSON.stringify(r).includes('losartana') && !JSON.stringify(r).includes('Estou com'), 'no free text, no transcript');
  assert.equal(r.consult_id, buildRadarRecord({ snapshot: { ...session().api.snapshot(), encounter: 'enc-guided' }, state: {}, meta: { synthetic: true, now: at(4) } }).consult_id, 'joins with the main Radar record');
  const legacy = buildRadarRecord({ snapshot: { ...session().api.snapshot(), encounter: 'enc-guided' }, state: {}, meta: { synthetic: true, now: at(4) } });
  const mixed = buildRadarExportManifest([legacy, r], { salt: SALT });
  assert.equal(mixed.items[0].pseudonym, mixed.items[1].pseudonym);
  assert.equal(mixed.items[1].record_version, r.schema_version);
  assert.equal(verifyRadarExportManifest(mixed, [legacy, r], { salt: SALT }).ok, true);
  const { A, B, C: c, D } = splitGuidedClasses(r, { salt: SALT }); assert.ok(!JSON.stringify([A, B, c, D]).includes(OWNER)); assert.deepEqual([c.eligible, D.eligible], [false, false]);
  assert.throws(() => splitGuidedClasses({ ...r, synthetic: false }, { salt: SALT }), /REAL_EXPORT_DISABLED/);
  const bad = structuredClone(r); bad.entries[0].value = 'M'; assert.equal(verifyGuidedRecord(bad).ok, false);
  for (const [id, v, ok] of [['tempo', 'há 2 dias', true], ['tempo', 'desde que brigou com o João', false], ['evac', '6', true], ['evac', 'muitas, segundo Maria', false]]) {
    const l2 = [], e2 = P.novoEstado(); P.gravar(e2, id, { v, origem: 'clique' }); P.registrar(e2, l2, at(0), 'physician_manual');
    const x = buildGuidedRecord({ snapshot: { ...snapshot, guided: P.guardar(e2, l2) }, meta: { synthetic: true, now: at(4) } }).entries.find((y) => y.ref === id); assert.deepEqual([x.value, x.text_withheld], ok ? [v, false] : [null, true], v);
  }
  assert.ok(!/fezes|Estou com|frase/.test(JSON.stringify(snapshot.guided)), 'the heard sentence is never saved');
  const back = P.retomar(JSON.parse(JSON.stringify(snapshot.guided))); assert.equal(back.estado.respostas.sangue.v, 'Sim'); assert.equal(back.registro.length, log.length); assert.equal(P.registrar(back.estado, back.registro, at(5), 'physician_manual').length, log.length, 'recovery adds nothing');
});

test('auditoria offline de fatos é estrita, sintética e verifica referências e provas', async () => {
  const { validateFactsOfflineAudit } = await import('../../core/schemas/radar-record.mjs');
  const { prontuarioPorFatos } = await import('../../tools/core-offline/fatos/montar.mjs');
  const { auditoria } = prontuarioPorFatos([{ id: 'inventado#0', pares: '1 P:  R: Tive tosse.\n2 P: Teve febre? R: Não.', saida: '1 | paciente | tem: tosse | não tem: -\n2 | paciente | tem: febre | não tem: -' }]);
  assert.equal(validateFactsOfflineAudit(auditoria).ok, true);
  const febre = auditoria.fatos.find(f => f.fato === 'febre');
  assert.deepEqual([febre.valor, febre.linha, febre.trecho, febre.pergunta], ['nao', 2, 'Não.', 'Teve febre?']);
  for (const alteracao of [
    a => { a.sintetico = false; }, a => { a.elegivel_treino = true; }, a => { a.elegivel_avaliacao = true; },
    a => { a.fatos[0].confirmado_pelo_medico = true; }, a => { a.fatos[0].extra = 'não permitido'; },
    a => { a.frases[0].fatos = [99]; }, a => { a.frases[0].provas = ['prova inventada']; },
  ]) {
    const copia = structuredClone(auditoria); alteracao(copia);
    assert.equal(validateFactsOfflineAudit(copia).ok, false);
  }
});


test('ensaio de falantes admite apenas texto, grupo, folga e papel sem confirmação médica', async () => {
  const { SPEAKERS_OFFLINE_VERSION, SPEAKERS_OFFLINE_LIVE_VERSION, validateSpeakersOfflineAudit, validateSpeakersOfflineLive } = await import('../../core/schemas/radar-record.mjs');
  const r = { schema_version: SPEAKERS_OFFLINE_VERSION, sintetico: true, classe: 'desenvolvimento', elegivel_avaliacao: false,
    elegivel_treino: false, origem: 'inferencia_voz_texto', confirmado_pelo_medico: false,
    linhas: [{ texto: 'Vou examinar.', grupo: 0, folga: .8, papel: 'MÉDICO' }],
    medida: { acerto: 2, erro: 0, incerto: 0, palavras_referencia: 2, palavras_transcritas: 2, referencia_sem_par: 0, transcricao_sem_par: 0 } };
  assert.equal(validateSpeakersOfflineAudit(r).ok, true);
  for (const chave of ['pitch', 'timbre', 'embedding', 'audio']) {
    const copia = structuredClone(r); copia.linhas[0][chave] = [1, 2];
    assert.equal(validateSpeakersOfflineAudit(copia).ok, false);
  }
  assert.equal(validateSpeakersOfflineAudit({ ...r, elegivel_treino: true }).ok, false);
  assert.equal(validateSpeakersOfflineAudit({ ...r, confirmado_pelo_medico: true }).ok, false);
  const linhas = [{ ...r.linhas[0], grupo: null, folga: 0 }];
  assert.equal(validateSpeakersOfflineAudit({ ...r, linhas }).ok, false);
  const vivo = { schema_version: SPEAKERS_OFFLINE_LIVE_VERSION, sintetico: true, classe: 'desenvolvimento', elegivel_avaliacao: false, elegivel_treino: false,
    linhas, confirmacoes: [{ indice: 0, papel: 'MÉDICO', at: '2026-12-28T00:00:00Z' }] };
  assert.equal(validateSpeakersOfflineLive(vivo).ok, true);
  assert.equal(validateSpeakersOfflineLive({ ...vivo, confirmacoes: [] }).ok, false);
});

test('auditoria offline de fatos conserva o nome ouvido com sugestão incerta e prova original', async () => {
  const { validateFactsOfflineAudit } = await import('../../core/schemas/radar-record.mjs');
  const { prontuarioPorFatos } = await import('../../tools/core-offline/fatos/montar.mjs');
  const { auditoria } = prontuarioPorFatos([{ id:'inventado#0', pares:'1 P: Usa remédio? R: Ceto profeno 50.\n2 P: Dói para encolher? R: Sim.',
    saida:'1 | paciente | tem: cetoprofeno 50 | não tem: -\n2 | nada' }]);
  assert.equal(validateFactsOfflineAudit(auditoria).ok,true);
  const f = auditoria.fatos.find(f => f.tipo === 'remedio');
  assert.match(f.fato,/ceto profeno/i);
  assert.doesNotMatch(f.fato,/cetoprofeno/i);
  const frase = auditoria.frases.find(a => a.campo === 'medicacoes');
  assert.match(frase.texto,/ceto profeno \[cetoprofeno\?\]/i);
  assert.deepEqual(frase.fatos,[f.id]);
  assert.deepEqual(frase.provas,f.provas);
  assert.ok(auditoria.avisos.some(a => /Pode ser engolir\?/.test(a.motivo) && a.provas.includes('Dói para encolher?')));
  assert.equal(auditoria.confirmado_pelo_medico,false);
  assert.equal(auditoria.elegivel_treino,false);
  assert.equal(auditoria.elegivel_avaliacao,false);
});

test('offline voice test accepts only counts and times for invented development cases', async () => {
  const { VOICE_TEST_FIELDS, VOICE_TEST_STAGES, VOICE_TEST_VERSION, OFFLINE_PIPELINE_VERSION,
    FACTS_AUDIT_VERSION, validateVoiceTest } = await import('../../core/schemas/radar-record.mjs');
  const registro = {
    schema_version: VOICE_TEST_VERSION, versao_pipeline: OFFLINE_PIPELINE_VERSION, versao_fatos: FACTS_AUDIT_VERSION,
    por_campo: Object.fromEntries(VOICE_TEST_FIELDS.map(k => [k, { certo: 0, faltou: 1, errado: 0 }])),
    tempos: { audio: 480, ...Object.fromEntries(VOICE_TEST_STAGES.map(k => [k, 1])) },
    somente_texto: true, whisper_gpu: false, sintetico: true, elegivel_avaliacao: false, elegivel_treino: false,
  };
  assert.equal(validateVoiceTest(registro).ok, true);
  for (const extra of [{ transcricao: 'fala inventada' }, { elegivel_treino: true },
    { elegivel_avaliacao: true }, { sintetico: false }, { tempos: { ...registro.tempos, audio: 481 } },
    { por_campo: { ...registro.por_campo, hda: { certo: 1, faltou: 1, errado: 0 } } }]) {
    assert.equal(validateVoiceTest({ ...registro, ...extra }).ok, false);
  }
});

test('auditoria offline de fatos preserva tempo ligado e termo clínico incerto na serialização', async () => {
  const { validateFactsOfflineAudit } = await import('../../core/schemas/radar-record.mjs');
  const { prontuarioPorFatos } = await import('../../tools/core-offline/fatos/montar.mjs');
  const { auditoria, resposta } = prontuarioPorFatos([{ id:'inventado#0',
    pares:'1 P: O que sente? R: Tosse.\n2 P: Desde quando? R: Faz quatro dias.\n3 P: Outro sintoma? R: Não tenho dia cheia.',
    saida:'1 | paciente | tem: tosse | não tem: -\n2 | nada\n3 | paciente | tem: vômito | não tem: diarreia' }]);
  const recuperado = JSON.parse(JSON.stringify(auditoria));
  assert.equal(validateFactsOfflineAudit(recuperado).ok,true);
  const hda = recuperado.frases.filter(f => f.campo === 'hda');
  assert.equal(hda.map(f => f.texto).join(' '),resposta.result.hda);
  assert.deepEqual(hda[0].provas,['O que sente?','Tosse.','Desde quando?','Faz quatro dias.']);
  assert.match(hda[0].texto,/tosse, há 4 dias/);
  assert.match(hda[1].texto,/dia cheia \[diarreia\?\]/);
  assert.deepEqual(hda[1].provas,['Outro sintoma?','Não tenho dia cheia.']);
  assert.ok(recuperado.fatos.every(f => !/diarreia|vômito/.test(f.fato) && !f.confirmado_pelo_medico));
  assert.equal(recuperado.elegivel_avaliacao,false);
  assert.equal(recuperado.elegivel_treino,false);
  hda[1].provas.pop();
  assert.equal(validateFactsOfflineAudit(recuperado).ok,false);
});

test('auditoria offline de fatos conserva a resposta corrigida e a anterior na serialização', async () => {
  const { validateFactsOfflineAudit } = await import('../../core/schemas/radar-record.mjs');
  const { prontuarioPorFatos } = await import('../../tools/core-offline/fatos/montar.mjs');
  const r = prontuarioPorFatos([
    { id:'inventado#0', pares:'1 P: Teve febre? R: Sim.', saida:'1 | paciente | tem: febre | não tem: -' },
    { id:'inventado#1', pares:'1 P: Teve febre? R: Na verdade, não.', saida:'1 | paciente | tem: - | não tem: febre' },
  ]);
  const recuperado = JSON.parse(JSON.stringify(r.auditoria));
  assert.equal(validateFactsOfflineAudit(recuperado).ok,true);
  const frase = recuperado.frases.find(f => f.campo === 'hda' && /Nega febre/.test(f.texto));
  assert.deepEqual(frase.provas,['Teve febre?','Sim.','Na verdade, não.']);
  assert.deepEqual(recuperado.fatos.filter(f => frase.fatos.includes(f.id)).map(f => f.valor),['sim','nao']);
  assert.ok(recuperado.avisos.some(a => a.fatos?.length === 2 && a.provas.includes('Na verdade, não.')));
  frase.provas.splice(1,1);
  assert.equal(validateFactsOfflineAudit(recuperado).ok,false);
});

test('auditoria offline de fatos registra a leitura aceita e intervenção com a prova do par', async () => {
  const { prontuarioPorFatos } = await import('../../tools/core-offline/fatos/montar.mjs');
  const { validateFactsOfflineAudit } = await import('../../core/schemas/radar-record.mjs');
  const blocos = [
    {id:'inventado#0',pares:[{p:'Que horas começou?',r:'Às duas da tarde.',papel:'paciente'}],saida:'paciente | tem: início às 14h | não tem: -'},
    {id:'inventado#1',pares:[{p:'Teve tosse?',r:'Não.',papel:'paciente'}],saida:'paciente | tem: tosse | não tem: -'},
  ];
  const audit = JSON.parse(JSON.stringify(prontuarioPorFatos(blocos).auditoria));
  assert.equal(validateFactsOfflineAudit(audit).ok,true);
  assert.ok(audit.fatos.some(f => f.fato === 'início às 14h' && f.origem === 'modelo' && f.provas.includes('Às duas da tarde.')));
  assert.ok(audit.fatos.some(f => f.fato === 'tosse' && f.valor === 'nao' && f.origem === 'regra' && f.provas.includes('Não.')));
  assert.ok(audit.descartes.some(d => d.pedaco === 'inventado#1' && d.linha === 'tosse' && /polaridade/i.test(d.motivo)));
  assert.equal(audit.elegivel_avaliacao,false);
  assert.equal(audit.elegivel_treino,false);
  assert.equal(audit.confirmado_pelo_medico,false);
});
