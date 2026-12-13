// Relatório reprodutível de custo por consulta. NÃO faz chamadas pagas nem de rede.
// Rótulos: MEDIDO = eventos nexa_ai_usage_v1 fornecidos em --events <arquivo.jsonl> (tokens/segundos reais do provedor);
//          ESTIMADO = projeção sobre consultas sintéticas (hipóteses explícitas); NÃO MEDIDO = cache de prefixo etc.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { aggregate } from './s101-cost-model.mjs';
const args = process.argv.slice(2), ev = args.indexOf('--events'), out = args.indexOf('--out');
const proj = JSON.parse(execFileSync(process.execPath, [new URL('./s103-cost-projection.cjs', import.meta.url).pathname], { encoding: 'utf8' }));
const L = [];
L.push('# Custo por consulta — Radar, transcrição e documentação', '', 'Gerado por `scripts/cost-report.mjs` (sem chamadas pagas, sem rede). Cada número carrega seu rótulo.', '');
L.push('## ESTIMADO — consultas sintéticas de 3, 4, 5 e 10 min (US$ por consulta)', '', '| min | A: Radar legado | B: Radar adaptativo | C: B + exemplos de estilo | D: B + cache (NÃO MEDIDO) |', '|---|---|---|---|---|');
for (const r of proj.rows) { const p = r.per_consult, f = x => x.toFixed(3); L.push(`| ${r.minutes} | ${f(p.A_current_legacy_radar)} | ${f(p.B_adaptive_radar)} | ${f(p.C_adaptive_plus_style_examples_1_of_5)} | ${f(p.D_adaptive_plus_cache_unmeasured)} |`); }
L.push('', '**Hipóteses (todas estimativas):** ' + Object.entries(proj.assumptions).filter(([k]) => k !== 'note').map(([k, v]) => `${k}=${v}`).join(', ') + '.', '', proj.assumptions.note, '');
L.push('## Sem Radar x com Radar', '', 'Sem Radar não há sessão realtime exclusiva nem análise remota do Radar (provado em `tests/nexa-radar3-onoff.e2e.cjs`); o custo restante é transcrição + documentação. Com Radar, a única chamada adicional é a análise do Radar; o motor local do Radar Studio não faz nenhuma chamada ao provedor.', '');
if (ev >= 0) {
  const events = readFileSync(args[ev + 1], 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const a = aggregate(events);
  L.push('## MEDIDO — eventos de uso fornecidos', '', '```json', JSON.stringify(a, null, 1), '```', '');
} else L.push('## MEDIDO', '', 'Nenhum evento real fornecido (`--events`). Nenhum valor medido é afirmado aqui.', '');
const text = L.join('\n') + '\n'; if (out >= 0) writeFileSync(args[out + 1], text); else process.stdout.write(text);
