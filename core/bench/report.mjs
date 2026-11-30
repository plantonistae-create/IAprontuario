// Bench report writer: JSON + Markdown, mandatory banner enforced on both. Writes only into an explicit absolute directory.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { BANNER } from '../schemas/manifests.mjs';
import { canonicalize, CoreError } from '../lib/util.mjs';

const pct = (x) => (x === null || x === undefined ? 'n/a' : (100 * x).toFixed(2) + '%');
export const assertBenchBanner = (r) => { if (!r || r.banner !== BANNER) throw new CoreError('REPORT_BANNER_MISSING', 'bench report must carry the synthetic banner'); };
export function renderBenchMarkdown(r) {
  assertBenchBanner(r);
  const L = [`# **${BANNER}**`, '', `## Bench: ${r.adapter.id} (${r.adapter.kind}) on ${r.dataset.split}/${r.dataset.mode}`, '', `Records: ${r.dataset.records} | seed \`${r.seed}\` | bootstrap iterations ${r.iterations} | ids digest \`${r.dataset.ids_digest.slice(0, 16)}\` | frozen test touched: ${r.dataset.frozen_test_touched}`, '',
    '### Primary: critical-error rates (lower is better)', '', '| Class | Rate | 95% CI | n/N |', '|---|---|---|---|'];
  for (const [k, v] of Object.entries(r.primary_critical_error_rates)) L.push(`| ${k} | ${pct(v.rate)} | ${pct(v.ci95[0])} - ${pct(v.ci95[1])} | ${v.numerator}/${v.denominator} |`);
  L.push('', `### Secondary: micro F1 ${r.secondary.micro_f1 === null ? 'n/a' : r.secondary.micro_f1.toFixed(3)}`, '', `### Performance`, '', `calls ${r.performance.calls}; latency ms mean ${r.performance.latency_ms.mean.toFixed(3)}, p50 ${r.performance.latency_ms.p50?.toFixed(3)}, p95 ${r.performance.latency_ms.p95?.toFixed(3)}; peak RSS ${r.performance.peak_rss_kb} KB (${r.performance.peak_rss_source})`, '', `> ${r.disclaimer}`, '', `**${BANNER}**`, '');
  return L.join('\n');
}
export function writeBenchReport(dir, name, report) {
  if (!isAbsolute(dir)) throw new CoreError('REPORT_DIR_MUST_BE_ABSOLUTE');
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(name) || name.includes('..')) throw new CoreError('REPORT_NAME_INVALID');
  const md = renderBenchMarkdown(report), json = canonicalize(report) + '\n';
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `${name}.json`), json); writeFileSync(join(dir, `${name}.md`), md);
  return { json: join(dir, `${name}.json`), md: join(dir, `${name}.md`) };
}
