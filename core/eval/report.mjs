// JSON + Markdown report writer. The mandatory banner is enforced on both renderers; the writer only writes into an explicit absolute directory.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { BANNER } from '../schemas/manifests.mjs';
import { canonicalize, CoreError } from '../lib/util.mjs';
import { CATEGORIES } from '../lexicon/critical.mjs';

const pct = (x) => (x === null || x === undefined ? 'n/a' : (100 * x).toFixed(2) + '%');
const num = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');

export function assertBanner(report) { if (!report || report.banner !== BANNER) throw new CoreError('REPORT_BANNER_MISSING', 'report must carry the mandatory synthetic banner'); }

export function renderMarkdown(report) {
  assertBanner(report);
  const { systems: s, decision: d } = report, L = [];
  L.push(`# **${BANNER}**`, '', `## ${report.title}`, '', `Seed: \`${report.seed}\` | bootstrap iterations: ${report.iterations} | items: ${report.dataset.items} | dataset digest: \`${report.dataset.digest.slice(0, 16)}\``, '');
  L.push('| System | WER | WER 95% CI | CER |', '|---|---|---|---|');
  for (const [role, x] of Object.entries(s)) L.push(`| ${role}: ${x.name} | ${pct(x.summary.wer)} | ${num(x.wer_pct_ci.lo, 2)}% - ${num(x.wer_pct_ci.hi, 2)}% | ${pct(x.summary.cer)} |`);
  L.push('', '### Critical tokens (matched / reference)', '', '| Category | Baseline | Candidate | Net change |', '|---|---|---|---|');
  for (const c of CATEGORIES) { const x = d.categories[c]; L.push(`| ${c} | ${x.baseline_matched}/${x.ref} | ${x.candidate_matched}/${x.ref} | ${x.net_change >= 0 ? '+' : ''}${x.net_change} |`); }
  L.push('', `### Decision: **${d.decision}**`, '', `Rule: WER increase <= ${d.margin_pp} pp AND no net loss of critical tokens in any category. Observed WER delta: ${num(d.delta_wer_pp.point)} pp (95% CI ${num(d.delta_wer_pp.lo)} to ${num(d.delta_wer_pp.hi)}).`);
  if (d.reasons.length) L.push('', 'Reasons: ' + d.reasons.map((r) => `\`${r}\``).join(', '));
  if (d.warnings.length) L.push('', 'Warnings: ' + d.warnings.map((r) => `\`${r}\``).join(', '));
  L.push('', `> ${report.disclaimer}`, '', `**${BANNER}**`, '');
  return L.join('\n');
}
export const renderJson = (report) => { assertBanner(report); return canonicalize(report) + '\n'; };

/** @param {string} dir absolute directory (caller decides, tests pass a temp dir) @param {string} name base name without separators */
export function writeReport(dir, name, report) {
  if (!isAbsolute(dir)) throw new CoreError('REPORT_DIR_MUST_BE_ABSOLUTE');
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(name) || name.includes('..')) throw new CoreError('REPORT_NAME_INVALID');
  const json = renderJson(report), md = renderMarkdown(report);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.json`), json); writeFileSync(join(dir, `${name}.md`), md);
  return { json: join(dir, `${name}.json`), md: join(dir, `${name}.md`) };
}
