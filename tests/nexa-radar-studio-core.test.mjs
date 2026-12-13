import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url); const S = require('../nexa-radar-studio-core.js'); const seed = JSON.parse(readFileSync(new URL('../studio/radar-studio-seed.json', import.meta.url)));
const mk = (admin = true, owner = 'dr-a', storage) => S.createStore({ seed, owner, isAdmin: admin, storage });
const flow = (st, mut, note = 'x') => { const v = st.createDraft(note); const r = st.edit(v, mut, note); return { v, r }; };
const ok = (st, v) => { st.submitForReview(v); return st.approve(v); };

test('seed: 12 famílias, 176 regras, 77 bloqueadas preservadas', () => { assert.equal(Object.keys(seed.families).length, 12); assert.equal(seed.rule_totals.catalog_rules, 176); assert.equal(seed.rule_totals.readiness.blocked_pending_validation, 77); });
test('DSL: aceita operadores controlados e rejeita código/operador desconhecido', () => {
  assert.ok(S.okCondition({ all: [{ finding_is: { id: 'fever', state: 'confirmed' } }, { age: { op: 'lt', value: 2 } }] }));
  for (const bad of [{ eval: 'x' }, { finding_is: { id: 'a;b', state: 'confirmed' } }, { age: { op: 'lt', value: 'abc' } }, { vital: { name: 'x', op: 'lt', value: 1 } }, { all: [] }, { and: [] }, { function: 1 }, { not: { sex: 'X' } }, { a: 1, b: 2 }]) assert.equal(S.okCondition(bad), false, JSON.stringify(bad));
  let deep = { sex: 'F' }; for (let i = 0; i < 9; i++) deep = { not: deep }; assert.equal(S.okCondition(deep), false);
});
test('DSL: três valores — dado ausente nunca vira “falso/sem risco”', () => {
  const c = { all: [{ vital: { name: 'spo2', op: 'lt', value: 92 } }, { age: { op: 'gte', value: 65 } }] };
  assert.equal(S.evalCondition(c, { vitals: { spo2: 90 } }), null); assert.equal(S.evalCondition(c, { vitals: { spo2: 95 } }), false); assert.equal(S.evalCondition(c, { vitals: { spo2: 90 }, age: 70 }), true);
  assert.equal(S.evalCondition({ finding_is: { id: 'fever', state: 'confirmed' } }, { findings: { fever: 'suspected' } }), false);
});
test('simulador: gravidade antes de preferência, máx. 3, alerta fora do teto', () => {
  const eff = S.effective(seed, S.emptyConfig(seed, 'o')); const r = S.simulate(eff, { complaints: ['cefaleia'], duration_days: 2 });
  assert.ok(r.priority_questions.length <= 3); assert.ok(r.priority_questions.every((q) => q.tier === 'severity')); assert.equal(r.consultive_only, true); assert.equal(r.writes_to_record, false);
  assert.ok(r.no_alert_notice.includes('NÃO confirma ausência de risco')); assert.ok(r.missing.some((m) => m.kind.includes('≠ ausência de risco')));
});
test('simulador: SIM/NÃO/NSA/Não sabe e recálculo; NSA não vira negativa; sem repetição; contradição → Para confirmar', () => {
  const eff = S.effective(seed, S.emptyConfig(seed, 'o')); const fam = 'sindrome_febril'; const qs = eff.families[fam].questions.filter((q) => q.readiness.status !== 'blocked_pending_validation');
  const q = qs[0]; const base = { complaints: [fam], duration_days: 2 };
  const sim = S.simulate(eff, { ...base, responses: [{ family: fam, id: q.id, answer: 'sim' }] }); assert.equal(sim.findings[q.concept], 'confirmed'); assert.ok(!sim.priority_questions.some((p) => p.question === `${fam}:${q.id}`));
  const nao = S.simulate(eff, { ...base, responses: [{ family: fam, id: q.id, answer: 'nao' }] }); assert.equal(nao.findings[q.concept], 'denied');
  const nsa = S.simulate(eff, { ...base, responses: [{ family: fam, id: q.id, answer: 'nsa' }] }); assert.ok(!['denied', 'confirmed'].includes(nsa.findings[q.concept]));
  const ns = S.simulate(eff, { ...base, responses: [{ family: fam, id: q.id, answer: 'ns' }] }); assert.ok(!['denied', 'confirmed'].includes(ns.findings[q.concept]));
  const con = S.simulate(eff, { ...base, responses: [{ family: fam, id: q.id, answer: 'sim' }, { family: fam, id: q.id, answer: 'nao' }] }); assert.equal(con.findings[q.concept], 'contradictory'); assert.equal(con.contradictions.length, 1);
});
test('simulador: transição por achado confirmado (não por suspeito) e razão registrada', () => {
  const eff = S.effective(seed, S.emptyConfig(seed, 'o')); const t = seed.transitions[0];
  const a = S.simulate(eff, { complaints: ['ivas'], findings: { [t.when_finding]: 'confirmed' } }); assert.equal(a.tracks[t.to_family].state, 'active'); assert.ok(a.tracks[t.to_family].reason.includes('transição'));
  const b = S.simulate(eff, { complaints: ['ivas'], findings: { [t.when_finding]: 'suspected' } }); assert.equal(b.tracks[t.to_family], undefined);
});
test('regras bloqueadas nunca entram no perfil operacional do simulador, mesmo se o médico “ativar”', () => {
  const st = mk(); const fam = 'ivas'; const bq = seed.families[fam].questions.find((q) => q.readiness.status === 'blocked_pending_validation'); assert.ok(bq);
  const { v, r } = flow(st, (c) => { c.q[`${fam}:${bq.id}`] = { enabled: true }; }); assert.ok(r.ok); assert.equal(r.risk.level, 'high');
  const sim = S.simulate(st.effectiveOf(v), { complaints: [fam], duration_days: 2 }); assert.ok(sim.discarded.some((d) => d.question === `${fam}:${bq.id}` && /bloqueada/.test(d.reason)));
  assert.ok(!sim.priority_questions.some((p) => p.question === `${fam}:${bq.id}`));
});
test('personalização de ordem não atrasa gravidade', () => {
  const st = mk(); const fam = 'cefaleia'; const ess = seed.families[fam].questions.find((q) => q.tier === 'essential' && q.readiness.status !== 'blocked_pending_validation');
  const { v, r } = flow(st, (c) => { c.q[`${fam}:${ess.id}`] = { order: -50 }; }); assert.ok(r.ok); assert.equal(r.risk.level, 'low');
  const sim = S.simulate(st.effectiveOf(v), { complaints: [fam], duration_days: 2 }); assert.equal(sim.priority_questions[0].tier, 'severity');
});
test('rejeita Gate C, flags, código e campos não editáveis', () => {
  const st = mk(); const v = st.createDraft();
  for (const mut of [(c) => { c.gateC = { go: true }; c.q['ivas:fever'] = { gateC: 1 }; }, (c) => { c.q['ivas:fever'] = { text: 'Teve febre?', eval: '1' }; }, (c) => { c.q['ivas:fever'] = { readiness: { status: 'operational_candidate' } }; }, (c) => { c.q['ivas:fever'] = { show_if: { eval: 'x' } }; }, (c) => { c.family.ivas = { real_export_enabled: true }; }]) {
    const r = st.edit(v, mut); assert.equal(r.ok, false);
  } assert.equal(st.get(v).q['ivas:fever'], undefined);
});
test('ciclo: rascunho → revisão → aprovado → ativo; baixo risco não exige validação de alto risco', () => {
  const st = mk(); const { v } = flow(st, (c) => { c.q['ivas:fever'] = { text: 'O(a) paciente teve febre nas últimas 48 horas?', justification: 'Redação mais específica para a rotina de plantão.' }; }); assert.equal(st.get(v).state, 'draft');
  assert.throws(() => st.approve(v), /BAD_TRANSITION/); const t = st.submitForReview(v); assert.ok(t.ok); assert.equal(st.get(v).state, 'review'); assert.equal(st.approve(v), 'low');
  assert.equal(st.get(v).state, 'approved'); st.publish(v, null); assert.equal(st.active().version, v); assert.equal(st.get(v).state, 'active');
  assert.equal(st.verifyAudit().ok, true);
});
test('alto risco exige validação específica atrelada ao conteúdo; editar invalida aprovação', () => {
  const st = mk(); const sevq = seed.families.cefaleia.questions.find((q) => q.tier === 'severity' && q.readiness.status !== 'blocked_pending_validation');
  const { v, r } = flow(st, (c) => { c.q[`cefaleia:${sevq.id}`] = { enabled: false }; }); assert.equal(r.risk.level, 'high'); st.submitForReview(v);
  assert.throws(() => st.approve(v), /HIGH_RISK_VALIDATION_REQUIRED/); assert.throws(() => st.validateHighRisk(v, { note: 'curto', cases: [] }), /INCOMPLETE/);
  st.validateHighRisk(v, { note: 'Revisão clínica da retirada da pergunta, com casos sintéticos autorizados.', cases: ['sint-1'] }); assert.equal(st.approve(v), 'high'); st.publish(v, null);
  assert.throws(() => st.publish(v, null), /NOT_APPROVED/);
});
test('publicação exige estado esperado (nunca substitui silenciosamente) e rollback restaura sem alterar código', () => {
  const st = mk(); const a = flow(st, (c) => { c.q['ivas:fever'] = { order: 5 }; }).v; ok(st, a); st.publish(a, null);
  const b = st.createDraft('b'); st.edit(b, (c) => { c.q['ivas:fever'] = { order: 9 }; }); ok(st, b); assert.throws(() => st.publish(b, null), /ACTIVE_CHANGED/); st.publish(b, a);
  assert.equal(st.active().version, b); const r = st.rollback(a); assert.equal(st.active().q['ivas:fever'].order, 5); assert.notEqual(r, a); assert.equal(st.get(b).state, 'archived'); assert.equal(st.verifyAudit().ok, true);
});
test('versão fixa durante a consulta: publicar não muda atendimento em curso', () => {
  const st = mk(); const a = flow(st, (c) => { c.q['ivas:fever'] = { order: 1 }; }).v; ok(st, a); st.publish(a, null);
  assert.equal(st.pinEncounter('enc-1'), a); const b = st.createDraft(); st.edit(b, (c) => { c.q['ivas:fever'] = { order: 99 }; }); ok(st, b); st.publish(b, a);
  assert.equal(st.effectiveFor('enc-1').families.ivas.questions.find((q) => q.id === 'fever').order, 1);
  st.pinEncounter('enc-3'); assert.equal(st.effectiveFor('enc-3').families.ivas.questions.find((q) => q.id === 'fever').order, 99);
  st.releaseEncounter('enc-1'); assert.equal(st.effectiveFor('enc-1').families.ivas.questions.find((q) => q.id === 'fever').order, 99);
});
test('permissões: não-admin é negado e auditado; isolamento entre médicos', () => {
  const storage = S.memStorage(); const adm = mk(true, 'dr-a', storage); const v = adm.createDraft(); adm.edit(v, (c) => { c.q['ivas:fever'] = { order: 3 }; });
  const user = mk(false, 'dr-b', storage); assert.throws(() => user.createDraft(), /ADMIN_REQUIRED/); assert.equal(user.state().versions.length, 0); assert.equal(user.auditLog().at(-1).action, 'denied');
  assert.equal(mk(true, 'dr-a', storage).state().versions.length, 1); assert.equal(mk(true, 'dr-b', storage).state().versions.length, 0);
  const forged = storage.getItem('nexa.radarstudio.v1:dr-a'); storage.setItem('nexa.radarstudio.v1:dr-b', forged); assert.equal(mk(true, 'dr-b', storage).state().versions.length, 0, 'estado de outro médico é ignorado');
});
test('auditoria encadeada detecta adulteração', () => { const storage = S.memStorage(); const st = mk(true, 'dr-a', storage); const v = st.createDraft(); st.edit(v, (c) => { c.q['ivas:fever'] = { order: 3 }; }); assert.ok(st.verifyAudit().ok);
  const raw = JSON.parse(storage.getItem('nexa.radarstudio.v1:dr-a')); raw.audit[0].detail.from = 'forjado'; storage.setItem('nexa.radarstudio.v1:dr-a', JSON.stringify(raw)); assert.equal(mk(true, 'dr-a', storage).verifyAudit().ok, false); });
test('conflito atualização × personalização: mostra anterior, sugerida, impacto e opções; nunca sobrescreve', () => {
  const st = mk(); const { v } = flow(st, (c) => { c.q['ivas:fever'] = { text: 'Febre nas últimas 48 horas?', justification: 'Preferência do plantão.' }; });
  const newSeed = JSON.parse(JSON.stringify(seed)); newSeed.families.ivas.questions.find((q) => q.id === 'fever').text = 'Teve febre aferida?';
  const c = st.conflictsWith(v, newSeed); assert.equal(c.length, 1); assert.equal(c[0].kind, 'changed_upstream'); assert.equal(c[0].previous.text, 'Teve febre?'); assert.equal(c[0].suggested.text, 'Teve febre aferida?'); assert.deepEqual(c[0].options, ['keep', 'edit', 'accept_upstream']);
  assert.equal(st.get(v).q['ivas:fever'].text, 'Febre nas últimas 48 horas?');
});
test('condições personalizadas: alerta, omissão e entrada/saída de trilha com razão; saída bloqueada por sinal de gravidade', () => {
  const st = mk(); const fam = 'lombalgia'; const sev = seed.families[fam].questions.find((q) => q.tier === 'severity' && q.readiness.status !== 'blocked_pending_validation');
  const { v, r } = flow(st, (c) => { c.custom_alerts.push({ id: 'alert:lombalgia:custom_febre_idoso', family: fam, title: 'Febre em idoso com lombalgia', message: 'Considerar causa infecciosa.', justification: 'Preferência clínica do plantão para idosos.', base_level: 'atencao', activate_if: { all: [{ finding_is: { id: 'fever', state: 'confirmed' } }, { age: { op: 'gte', value: 65 } }] } }); c.family[fam] = { exit_if: { duration_days: { op: 'gt', value: 400 } } }; });
  assert.ok(r.ok, JSON.stringify(r.errors)); const eff = st.effectiveOf(v);
  const a = S.simulate(eff, { complaints: [fam], findings: { fever: 'confirmed' }, age: 70 }); assert.ok(a.alerts.some((x) => x.id === 'alert:lombalgia:custom_febre_idoso'));
  assert.ok(!S.simulate(eff, { complaints: [fam], findings: { fever: 'confirmed' }, age: 30 }).alerts.some((x) => x.id === 'alert:lombalgia:custom_febre_idoso'));
  const ex = S.simulate(eff, { complaints: [fam], duration_days: 500 }); assert.equal(ex.tracks[fam].state, 'deactivated'); const flag = S.simulate(eff, { complaints: [fam], duration_days: 500, findings: { [sev.concept]: 'confirmed' } }); assert.equal(flag.tracks[fam].state, 'active'); assert.ok(flag.tracks[fam].exit_blocked);
});
test('comparação lado a lado antes/depois', () => {
  const st = mk(); const { v } = flow(st, (c) => { c.q['ivas:fever'] = { enabled: false }; }); const cmp = S.compareConfigs(S.effective(seed, S.emptyConfig(seed, 'o')), st.effectiveOf(v), { complaints: ['ivas'], duration_days: 2 });
  assert.ok(cmp.diff.questions.only_before.includes('ivas:fever') || cmp.diff.order_changed || cmp.after.discarded.some((d) => d.question === 'ivas:fever'));
});
test('autoTests cobre invariantes de segurança', () => { const r = S.autoTests(seed, S.emptyConfig(seed, 'o')); assert.ok(r.ok, JSON.stringify(r.results.filter((x) => !x.ok))); assert.ok(r.results.length >= 7); });

test('fila médica: só itens que exigem decisão; decisão exige nota, é auditada, não desbloqueia e fica obsoleta se o seed mudar', () => {
  const st = mk(); const q = st.queue(); assert.ok(q.length > 0); assert.equal(q.filter((i) => i.kind === 'blocked_rule').length + q.filter((i) => i.kind === 'alert_high_risk' && seed.rule_totals.blocked.includes(i.id)).length, 77, 'as 77 regras bloqueadas estão todas na fila (uma vez cada)'); assert.ok(q.some((i) => i.kind === 'alert_high_risk')); assert.ok(q.some((i) => i.kind === 'population'));
  assert.equal(q[0].kind, 'alert_high_risk'); const item = q.find((i) => i.kind === 'blocked_rule');
  assert.throws(() => st.decide(item.key, 'approved', 'ok'), /NOTE/); assert.throws(() => st.decide(item.key, 'sim', 'nota longa suficiente'), /BAD_DECISION/);
  st.decide(item.key, 'approved', 'Concordo com a pergunta; fonte a anexar.'); assert.equal(st.queue().find((i) => i.key === item.key).decision, 'approved');
  const eff = S.effective(seed, S.emptyConfig(seed, 'o')); const sim = S.simulate(eff, { complaints: [item.family], duration_days: 2 }); assert.ok(!sim.priority_questions.some((p) => p.question === `${item.family}:${item.id}`), 'decisão não desbloqueia regra');
  const seed2 = { ...seed, digest: 'novo-digest' }; const st2 = S.createStore({ seed: seed2, owner: 'dr-a', isAdmin: true, storage: S.memStorage() }); assert.equal(st2.queue().find((i) => i.key === item.key).decision, null);
  assert.equal(mk(false).decisions && Object.keys(mk(false, 'dr-z').decisions()).length, 0); assert.throws(() => mk(false, 'dr-z').decide(item.key, 'approved', 'nota suficiente aqui'), /ADMIN_REQUIRED/);
});

import { test as t2 } from 'node:test';
t2('fichas por patologia: 100 itens do médico, 11 pendências de pesquisa fora da fila, decisão em grupo grava uma entrada por item e nunca desbloqueia', () => {
  const consulted = JSON.parse(readFileSync(new URL('../studio/sources-consulted.json', import.meta.url))), diffs = JSON.parse(readFileSync(new URL('../studio/differentials-proposal.json', import.meta.url)));
  const st = S.createStore({ seed, owner: 'dr', isAdmin: true, storage: S.memStorage() }), R = st.dossiers({ consulted, differentials: diffs });
  assert.equal(R.totals.physician_items, 100); assert.equal(R.totals.research_items, 11); assert.ok(R.dossiers.length >= 12);
  const keys = R.dossiers.flatMap((d) => d.items.map((i) => i.key)); assert.equal(new Set(keys).size, 100, 'chaves únicas, rastreabilidade individual');
  assert.ok(R.dossiers.every((d) => d.items.every((i) => i.owner !== 'research')));
  const g = R.dossiers[0].groups[0]; assert.throws(() => st.decideMany(g.keys, 'approved', 'curto'), /DECISION_NOTE_REQUIRED/);
  const n0 = st.auditLog().length; st.decideMany(g.keys, 'deferred', 'Decisão equivalente em grupo de teste');
  assert.equal(Object.keys(st.decisions()).length, g.keys.length); assert.equal(st.auditLog().length - n0, g.keys.length, 'uma auditoria por item'); assert.equal(st.verifyAudit().ok, true);
  const ro = S.createStore({ seed, owner: 'x', isAdmin: false, storage: S.memStorage() }); assert.throws(() => ro.decideMany(g.keys, 'approved', 'Justificativa suficiente'), /ADMIN_REQUIRED/);
  assert.ok(R.research_backlog.some((b) => b.status === 'supersedida_por_fonte_lida') && R.research_backlog.some((b) => b.status === 'bloqueada_acesso'));
});
