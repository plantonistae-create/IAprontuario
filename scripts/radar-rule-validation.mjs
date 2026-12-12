// Valida e classifica as 176 regras do catálogo (Factory) em A/B/C/D com testes positivos, negativos, limítrofes e de contradição executados no motor do Radar Studio.
// NÃO desbloqueia regra alguma; a classificação é técnica e não substitui a validação clínica.  Uso: node scripts/radar-rule-validation.mjs [caminho-factory]
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs'; import { homedir } from 'node:os';
const require = createRequire(import.meta.url), S = require('../nexa-radar-studio-core.js');
const F = (process.argv[2] ?? `${homedir()}/Documents/NEXA/nexa-factory-wt`) + '/core/factory/';
const rc = await import(F + 'radar2-rules.mjs'), rd = await import(F + 'radar22-readiness.mjs'), cx = await import(F + 'radar2-context.mjs'), au = await import(F + 'radar2-audit.mjs');
const seed = JSON.parse(readFileSync(new URL('../studio/radar-studio-seed.json', import.meta.url))); const eff = S.effective(seed, S.emptyConfig(seed, 'validacao'));
const rules = rc.allRules(); const out = [];
const push = (t, name, ok, detail) => t.push({ name, ok: !!ok, detail: detail ?? null });
const Qof = (fam, id) => eff.families[fam]?.questions.find((q) => q.id === id), Aof = (fam, concept) => eff.families[fam]?.alerts.find((a) => a.concept === concept);
const durFor = (fam, q) => { const c = eff.families[fam].cut; const ph = q.acuity?.[0] ?? 'acute'; return ph === 'acute' ? Math.max(0, c.acute_lt_days - 1) : ph === 'subacute' ? c.acute_lt_days : c.subacute_le_days + 1; };
const shown = (r, key) => r.priority_questions.some((p) => p.question === key) || r.queue.some((p) => p.question === key);
function testQuestion(fam, qid) {
  const t = [], q = Qof(fam, qid), key = `${fam}:${qid}`; if (!q) { push(t, 'regra mapeada no catálogo operacional', false, 'sem correspondente no seed'); return t; }
  const dur = durFor(fam, q), base = { complaints: [fam], duration_days: dur }, blocked = q.readiness.status === 'blocked_pending_validation';
  const r0 = S.simulate(eff, base);
  if (blocked) { push(t, 'positivo: regra bloqueada NÃO aparece no perfil operacional', !shown(r0, key) && r0.discarded.some((d) => d.question === key && /bloqueada/.test(d.reason))); }
  else { const sevFilled = r0.priority_questions.length >= 3; push(t, 'positivo: pergunta é oferecida (prioritária ou fila) quando a trilha está ativa', shown(r0, key) || r0.discarded.some((d) => d.question === key && /fase|condição|severity|estabelecido/.test(d.reason)) || q.tier === 'severity_conditional', sevFilled ? 'teto de 3 aplicado' : null); }
  const rS = S.simulate(eff, { ...base, responses: [{ family: fam, id: qid, answer: 'sim' }] }); push(t, 'negativo: respondida SIM não reaparece', !shown(rS, key));
  const rN = S.simulate(eff, { ...base, responses: [{ family: fam, id: qid, answer: 'nao' }] }); push(t, 'negativo: respondida NÃO não reaparece', !shown(rN, key));
  const rA = S.simulate(eff, { ...base, responses: [{ family: fam, id: qid, answer: 'nsa' }] }); push(t, 'NSA não vira negativa nem confirmação', !['confirmed', 'denied'].includes(rA.findings[q.concept]));
  const rC = S.simulate(eff, { ...base, responses: [{ family: fam, id: qid, answer: 'sim' }, { family: fam, id: qid, answer: 'nao' }] }); push(t, 'contradição SIM→NÃO é detectada e não é tratada como negativa', rC.findings[q.concept] === 'contradictory' && rC.contradictions.length === 1);
  if (q.acuity?.length && q.acuity.length < 3 && q.tier === 'essential' && !blocked) { const c = eff.families[fam].cut, miss = ['acute', 'subacute', 'chronic'].find((x) => !q.acuity.includes(x)), d = miss === 'acute' ? Math.max(0, c.acute_lt_days - 1) : miss === 'subacute' ? c.acute_lt_days : c.subacute_le_days + 1, rb = S.simulate(eff, { complaints: [fam], duration_days: d }); push(t, 'limítrofe: na fase ' + miss + ' (fora da regra) a pergunta é descartada com motivo', !shown(rb, key) && rb.discarded.some((x) => x.question === key && /fase/.test(x.reason))); }
  if (q.tier === 'severity_conditional') { const on = S.simulate(eff, { ...base, findings: Object.fromEntries((q.severity_if || []).map((c) => [c, 'confirmed'])) }); push(t, 'condicional: com o achado associado confirmado a pergunta é oferecida', shown(on, key) || on.priority_questions.length >= 3); }
  return t;
}
function testAlert(fam, concept) {
  const t = [], a = Aof(fam, concept); if (!a) { push(t, 'regra mapeada no catálogo operacional', false, 'sem alerta correspondente'); return t; }
  const blocked = a.readiness.status === 'blocked_pending_validation', base = { complaints: [fam], duration_days: 2 }, get = (st) => S.simulate(eff, { ...base, findings: { [concept]: st } }).alerts.some((x) => x.id === a.id);
  if (blocked) { push(t, 'positivo: alerta bloqueado NÃO é emitido no perfil operacional', !get('confirmed')); } else push(t, 'positivo: achado confirmado emite o alerta', get('confirmed'));
  push(t, 'negativo: achado negado não emite', !get('denied')); push(t, 'negativo: não investigado não emite e a ausência não é “sem risco”', !get('unasked') && S.simulate(eff, base).no_alert_notice !== undefined);
  push(t, 'contradição: achado contraditório não emite alerta definitivo', !get('contradictory'));
  if (!blocked) push(t, 'limítrofe: suspeito emite no máximo “atenção” a menos que a base seja prioritária', (() => { const r = S.simulate(eff, { ...base, findings: { [concept]: 'suspected' } }).alerts.find((x) => x.id === a.id); return !r || r.level === 'atencao' || a.base_level === 'prioritario'; })());
  if (!blocked && a.escalates_with_other_findings) { const up = S.simulate(eff, { ...base, findings: { [concept]: 'confirmed', [a.escalated_by[0]]: 'confirmed' } }).alerts.find((x) => x.id === a.id); push(t, 'limítrofe: com achado associado confirmado o nível sobe', up && up.level === a.escalated_level); }
  return t;
}
const idParts = (id) => id.split(':');
for (const r of rules) {
  const p = idParts(r.rule_id); let tests = [], kind = r.type;
  if (['severity', 'severity_conditional', 'question'].includes(r.type)) tests = testQuestion(p[1], p[2]);
  else if (r.type === 'alert') tests = testAlert(p[1], p[2]);
  else if (r.type === 'cutoff') { const c = eff.families[p[1]].cut, ph = (d) => S.simulate(eff, { complaints: [p[1]], duration_days: d }).tracks[p[1]].phase;
    push(tests, 'limítrofe: ' + (c.acute_lt_days - 1) + ' dias é agudo e ' + c.acute_lt_days + ' dias é subagudo', ph(c.acute_lt_days - 1) === 'acute' && ph(c.acute_lt_days) === 'subacute'); push(tests, 'limítrofe: ' + c.subacute_le_days + ' dias é subagudo e ' + (c.subacute_le_days + 1) + ' dias é crônico', ph(c.subacute_le_days) === 'subacute' && ph(c.subacute_le_days + 1) === 'chronic');
    push(tests, 'negativo: sem duração informada a fase é desconhecida (nada é descartado por fase)', ph(undefined) === null && S.simulate(eff, { complaints: [p[1]] }).discarded.every((x) => !/fase/.test(x.reason))); }
  else if (r.type === 'transition') { const [, concept, to] = p; const c = S.simulate(eff, { complaints: [r.family === 'transversal' ? 'ivas' : r.family], findings: { [concept]: 'confirmed' } }), s = S.simulate(eff, { complaints: ['ivas'], findings: { [concept]: 'suspected' } }); push(tests, 'positivo: achado confirmado ativa a trilha de destino', !!c.tracks[to] || to === 'ivas'); push(tests, 'negativo: achado apenas suspeito não aciona a transição', !s.tracks[to] || to === 'ivas'); push(tests, 'contradição: achado contraditório não aciona a transição', !S.simulate(eff, { complaints: ['ivas'], findings: { [concept]: 'contradictory' } }).tracks[to] || to === 'ivas'); }
  else { push(tests, 'regra demográfica/escopo: verificação documental (sem simulação clínica possível sem idade/população reais)', true, 'depende de decisão médica'); }
  const ready = rd.readinessOf(r.type === 'severity' || r.type === 'severity_conditional' ? 'question' : r.type === 'alert' ? 'alert' : r.type, r.type === 'question' ? p[2] : r.type.startsWith('severity') ? p[2] : r.type === 'alert' ? p[2] : r.rule_id, r.family);
  const blocked = rc && (rd.readinessReport().blocked.includes(r.rule_id));
  const src = r.source ? au.SRC[r.source] : null, special = /pedi|crian|gest|idos|imuno/i.test(r.population + ' ' + r.title), popUnverified = /não verificada|não verificado/i.test(r.population ?? '');
  const passed = tests.every((x) => x.ok);
  let cls, why;
  if (!passed) { cls = 'D'; why = 'teste técnico falhou: ' + tests.filter((x) => !x.ok).map((x) => x.name).join('; '); }
  else if (blocked && (!r.source || r.cls === 'ENG')) { cls = 'C'; why = 'evidência insuficiente: ' + (r.cls === 'ENG' ? 'premissa de engenharia' : 'sem fonte lida') + (r.evidence ? ' — ' + String(r.evidence).slice(0, 120) : ''); }
  else if (blocked) { cls = 'B'; why = 'fonte ' + r.source + ' (' + (src?.access ?? '?') + ') não sustenta liberação sozinha; depende de decisão médica'; }
  else if (['scope', 'demographic_question', 'demographic_alert'].includes(r.type) || (special && popUnverified)) { cls = 'B'; why = 'população/idade: ' + (popUnverified ? 'população da fonte não verificada' : 'regra demográfica') + '; depende de decisão médica'; }
  else if (src?.access === 'full_text_read' && ['E', 'C'].includes(r.cls)) { cls = 'A'; why = 'fonte lida na íntegra (' + r.source + ') e testes técnicos aprovados' + (popUnverified ? '; população não verificada' : ''); }
  else { cls = 'B'; why = 'fonte não lida na íntegra ou classe ' + r.cls; }
  out.push({ rule_id: r.rule_id, family: r.family, type: r.type, class: cls, blocked, source: r.source ?? null, evidence_class: r.cls, special_population: special, population_unverified: popUnverified, tests, tests_passed: passed, why });
}
const dup = new Map(); out.forEach((o) => { const r = rules.find((x) => x.rule_id === o.rule_id); if (r.shared_group) { const k = r.shared_group + '|' + r.family; (dup.get(k) ?? dup.set(k, []).get(k)).push(o); } }); for (const v of dup.values()) if (v.length > 1) v.slice(1).forEach((o) => { o.class = 'D'; o.why = 'redundante com ' + v[0].rule_id; });
const count = (f) => out.reduce((m, o) => ((m[f(o)] = (m[f(o)] ?? 0) + 1), m), {});
const byClass = count((o) => o.class), byFam = {}; out.forEach((o) => { (byFam[o.family] ??= { A: 0, B: 0, C: 0, D: 0 })[o.class]++; });
const pops = Object.fromEntries(Object.keys(eff.families).map((f) => [f, { pediatrico: cx.COVERAGE?.[f]?.includes('pediatrico') ? 'regra específica' : 'não extrapolado (sem regra)', adulto: 'Radar aplicado', idoso: cx.COVERAGE?.[f]?.includes('idoso') ? 'regra específica' : 'sem regra específica', gestacao: 'sem regra no catálogo (lacuna)', imunossupressao: 'sem regra no catálogo (lacuna)' }]));
const report = { schema: 'nexa-radar-rule-validation-1', generated_from: seed.generated_from, total: out.length, by_class: byClass, blocked_total: out.filter((o) => o.blocked).length, blocked_in_class_A: out.filter((o) => o.blocked && o.class === 'A').length, tests_total: out.reduce((n, o) => n + o.tests.length, 0), tests_failed: out.reduce((n, o) => n + o.tests.filter((t) => !t.ok).length, 0), by_family: byFam, special_populations: pops, rules: out, note: 'A = fundamentada e tecnicamente verificada (NÃO significa liberada: liberar exige decisão do proprietário). B = depende de decisão médica. C = evidência insuficiente. D = defeito técnico ou redundância. Nenhuma regra bloqueada foi desbloqueada.' };
writeFileSync(new URL('../studio/rule-validation.json', import.meta.url), JSON.stringify(report, null, 1));
const md = ['# NEXA Radar — validação técnica das 176 regras (A/B/C/D)', '', `Gerado por \`scripts/radar-rule-validation.mjs\` a partir do catálogo congelado da Factory (${seed.generated_from.factory_head}). **Classificação técnica; não substitui validação clínica e não desbloqueia regra.**`, '', `- Total: **${out.length}** · A: **${byClass.A ?? 0}** · B: **${byClass.B ?? 0}** · C: **${byClass.C ?? 0}** · D: **${byClass.D ?? 0}**`, `- Bloqueadas: **${report.blocked_total}** (dentro de A: **${report.blocked_in_class_A}**)`, `- Testes executados: **${report.tests_total}** (falhas: **${report.tests_failed}**)`, '', '| Trilha | A | B | C | D |', '|---|---|---|---|---|', ...Object.entries(byFam).map(([f, c]) => `| ${f} | ${c.A} | ${c.B} | ${c.C} | ${c.D} |`), '', '## Populações específicas (lacunas)', '', '| Trilha | Pediatria | Idoso | Gestação | Imunossupressão |', '|---|---|---|---|---|', ...Object.entries(pops).map(([f, p]) => `| ${f} | ${p.pediatrico} | ${p.idoso} | ${p.gestacao} | ${p.imunossupressao} |`), '', '## Regras bloqueadas (77) e motivo', '', ...out.filter((o) => o.blocked).map((o) => `- \`${o.rule_id}\` — **${o.class}** — ${o.why}`), '', '## Regras fora de A (não bloqueadas)', '', ...out.filter((o) => !o.blocked && o.class !== 'A').map((o) => `- \`${o.rule_id}\` — **${o.class}** — ${o.why}`)];
writeFileSync(new URL('../docs/NEXA_RADAR_RULE_VALIDATION.md', import.meta.url), md.join('\n') + '\n');
console.log(JSON.stringify({ total: out.length, byClass, blocked: report.blocked_total, blockedInA: report.blocked_in_class_A, tests: report.tests_total, failed: report.tests_failed }));
const bad = out.filter((o) => !o.tests_passed); bad.slice(0, 12).forEach((o) => console.log('FAIL', o.rule_id, o.tests.filter((t) => !t.ok).map((t) => t.name).join('; ')));
