// Matriz de cobertura Studio x motor operacional (determinística). Equivalência = mesmo id de conceito (ou ALIAS declarado); nada é inferido.
import { createRequire } from 'node:module'; import { writeFileSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url); globalThis.window = globalThis;
const E = require('../nexa-radar-engine.js'), RT = require('../nexa-radar-studio-runtime.js'); const seed = JSON.parse(readFileSync(new URL('../studio/radar-studio-seed.json', import.meta.url)));
const via = {}; for (const [pw, fs] of Object.entries(RT.PATH_FAMILY)) fs.forEach(f => (via[f] ||= []).push('pathway ' + pw)); for (const [pk, fs] of Object.entries(RT.PACK_FAMILY)) fs.forEach(f => (via[f] ||= []).push('contexto do motor "' + pk + '"'));
const rows = Object.entries(seed.families).map(([fid, F]) => {
  const cmap = c => RT.ALIAS[c] || c, blocked = q => q.readiness?.status === 'blocked_pending_validation';
  const qs = F.questions.map(q => { const c = q.concept || q.id; return { id: q.id, concept: c, engine_concept: E.concepts[cmap(c)] ? cmap(c) : null, blocked: blocked(q) }; });
  const al = F.alerts.map(a => ({ id: a.id, engine_concept: a.concept && E.concepts[cmap(a.concept)] ? cmap(a.concept) : null, blocked: blocked(a) }));
  return { family: fid, wired: !!via[fid], via: via[fid] || [], questions_total: qs.length, questions_effective: qs.filter(q => q.engine_concept && !q.blocked).length, questions_blocked: qs.filter(q => q.blocked).length,
    questions_without_engine_equivalent: qs.filter(q => !q.engine_concept && !q.blocked).map(q => q.id), alerts_total: al.length, alerts_effective: al.filter(a => a.engine_concept && !a.blocked).length, alerts_blocked: al.filter(a => a.blocked).length };
});
const out = { schema: 'nexa-radar-studio-engine-coverage-1', families: rows, wired: rows.filter(r => r.wired).length, total: rows.length, note: 'Perguntas sem equivalente no motor ou bloqueadas permanecem sem efeito operacional; as 18 trilhas de expansão não estão aqui e nunca são ativadas.' };
writeFileSync(new URL('../studio/engine-coverage.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('| trilha | ligada via | perguntas efetivas/total | bloqueadas | sem equivalente no motor |\n|---|---|---|---|---|'); rows.forEach(r => console.log(`| ${r.family} | ${r.via.join('; ') || 'NÃO'} | ${r.questions_effective}/${r.questions_total} | ${r.questions_blocked} | ${r.questions_without_engine_equivalent.join(', ') || '—'} |`));
