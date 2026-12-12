// Gera studio/radar-studio-seed.json a partir do catálogo congelado da Factory (Radar 2.0/2.2). Somente leitura da Factory; escreve apenas o seed.
// Uso: node scripts/radar-studio-seed.mjs <caminho-da-factory>   (padrão: ~/Documents/NEXA/nexa-factory-wt)
import { writeFileSync } from 'node:fs'; import { homedir } from 'node:os'; import { createHash } from 'node:crypto';
const F = (process.argv[2] ?? `${homedir()}/Documents/NEXA/nexa-factory-wt`) + '/core/factory/';
const r2 = await import(F + 'radar2.mjs'), rd = await import(F + 'radar22-readiness.mjs'), au = await import(F + 'radar2-audit.mjs'), rc = await import(F + 'radar2-rules.mjs'), cx = await import(F + 'radar2-context.mjs');
const ready = (kind, id, fam) => { try { const r = rd.readinessOf(kind, id, fam); return { status: r.status, source: r.source ?? null, reason: r.reason ?? null }; } catch { return { status: 'blocked_pending_validation', source: null, reason: 'sem classificação' }; } };
const SEVERE_ALERT = new Set(['prioritario']);
const families = {};
for (const [fam, T] of Object.entries(r2.TRACKS)) {
  const A = au.FAMILIES[fam]; const ids = new Set([...T.sev, ...Object.keys(T.sevIf ?? {}), ...T.acute, ...T.subacute, ...T.chronic]);
  const questions = [...ids].map((id) => { const [concept, text, why] = r2.Q[id]; const k = au.QCLASS[id] ?? {};
    return { id, concept, text, justification: why, tier: T.sev.includes(id) ? 'severity' : (T.sevIf && T.sevIf[id]) ? 'severity_conditional' : 'essential', severity_if: T.sevIf?.[id] ?? null, acuity: ['acute', 'subacute', 'chronic'].filter((a) => T[a].includes(id)), cls: k.cls ?? 'ENG', source: k.src ?? null, evidence_note: k.note ?? k.quote ?? null, readiness: ready('question', id, fam), origin: 'factory_research' }; });
  const concepts = new Set(questions.map((q) => q.concept));
  const alerts = r2.ALERTS.filter((a) => concepts.has(a.c)).map((a) => { const base = a.lvl({ family: fam, has: () => false }), esc = a.lvl({ family: fam, has: () => true }); const escalators = [...new Set(Object.keys(r2.Q).map((k) => r2.Q[k][0]))].filter((c) => c !== a.c && a.lvl({ family: fam, has: (k) => k === c }) !== base); const qid = Object.keys(r2.Q).find((k) => r2.Q[k][0] === a.c) ?? a.c;
    return { id: `alert:${fam}:${a.c}`, concept: a.c, title: r2.FIND_PT[a.c] ?? a.c, base_level: base, escalated_level: esc, escalates_with_other_findings: base !== esc, escalated_by: escalators, readiness: ready('alert', qid, fam), origin: 'factory_research' }; });
  families[fam] = { id: fam, label: A.label, population: A.population, limits: A.limits, cut: { acute_lt_days: T.cut[0], subacute_le_days: T.cut[1], basis: A.cut?.basis ?? [] }, questions, alerts, status_catalog: 'implemented_in_factory',
    demographic: (cx.COVERAGE?.[fam] ?? null) };
}
const transitions = Object.entries(r2.TRIGGERS).map(([concept, to]) => ({ id: `trans:${concept}:${to}`, when_finding: concept, label: r2.FIND_PT[concept] ?? concept, to_family: to, origin: 'factory_research' }));
const sources = Object.fromEntries(Object.entries(au.SRC).map(([k, v]) => [k, { cite: v.cite, url: v.url, version: v.version, access: v.access }]));
const rules = rc.allRules(); const readiness = rd.readinessReport();
const seed = { seed_version: 'nexa-radar-studio-seed-1.0.0', generated_from: { factory_head: 'cce4088a', rules_catalog: rc.RULES_CATALOG_VERSION, radar: r2.RADAR2_VERSION }, families, transitions, sources, rule_totals: { catalog_rules: rules.length, readiness: readiness.counts, blocked: readiness.blocked }, findings: r2.FIND_PT, max_priority_questions: r2.MAX_QUESTIONS };
const body = JSON.stringify(seed, null, 1); seed.digest = createHash('sha256').update(body).digest('hex');
writeFileSync(new URL('../studio/radar-studio-seed.json', import.meta.url), JSON.stringify(seed, null, 1));
console.log('seed', Object.keys(families).length, 'famílias', questionsCount(), 'perguntas', JSON.stringify(seed.rule_totals));
function questionsCount() { return Object.values(families).reduce((n, f) => n + f.questions.length, 0); }
