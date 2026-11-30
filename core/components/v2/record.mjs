// S8.0 template record generation with per-statement citations (no free text: each line is derived from ONE extracted fact and cites its source span) + pending-items radar.
// Deterministic, offline, SYNTHETIC-ONLY, not clinical. Every statement can be checked with verifier.verifyFact against the source.
import { createFactVerifier } from './verifier.mjs';

const dose = (m) => [m.dose, m.unidade].filter(Boolean).join(' ') || 'dose nao informada';
/** @returns {{statements:{section:string,text:string,cites:string[],fact:object}[], text:string}} */
export function generateRecord(out) {
  const st = [], add = (section, text, support, fact) => st.push({ section, text, cites: [support].flat().filter(Boolean), fact: { section, ...fact } });
  if (out.hda?.queixa_principal) add('hda', `Queixa principal: ${out.hda.queixa_principal}. HDA: ${out.hda.hda}.`, out.hda.support, { texto: out.hda.queixa_principal });
  for (const a of out.antecedentes ?? []) add('antecedentes', `Antecedente: ${a.texto}.`, a.support, { texto: a.texto });
  for (const m of out.medicacoes ?? []) add('medicacoes', `Em uso: ${m.nome} ${dose(m)}${m.frequencia ? `, ${m.frequencia}` : ''}.`, m.support, { nome: m.nome, dose: m.dose, unidade: m.unidade });
  for (const m of out.nao_usa ?? []) add('nao_usa', `Nao utiliza: ${m.nome}.`, m.support, { nome: m.nome });
  for (const a of out.alergias ?? []) add('alergias', a.substancia === 'qualquer' ? 'Nega alergias.' : `Alergia ${a.status === 'negada' ? 'negada' : 'referida'}: ${a.substancia}.`, a.support, { substancia: a.substancia, status: a.status });
  for (const e of out.exame_fisico ?? []) add('exame_fisico', `Exame fisico: ${e.sinal} ${e.valor}.`, e.support, { sinal: e.sinal, valor: e.valor });
  for (const m of out.prescricao ?? []) add('prescricao', `Prescricao: ${m.nome} ${dose(m)}${m.frequencia ? `, ${m.frequencia}` : ''}.`, m.support, { nome: m.nome, dose: m.dose, unidade: m.unidade });
  for (const e of out.exames_solicitados ?? []) add('exames_solicitados', `Exame solicitado: ${e.nome}.`, e.support, { nome: e.nome });
  return { statements: st, text: ['[SINTETICO - NAO CLINICO - REQUER REVISAO MEDICA]', ...st.map((s) => s.text)].join('\n') };
}
/** Source-fidelity check of a generated record: every statement must be ENTAILED by its cited spans. */
export function verifyRecord(rec, source) {
  const verify = createFactVerifier(source);
  const rows = rec.statements.map((s) => ({ section: s.section, text: s.text, ...verify(s.fact, s.cites) }));
  return { rows, all_entailed: rows.every((r) => r.verdict === 'ENTAILED'), flagged: rows.filter((r) => r.verdict !== 'ENTAILED').length, total: rows.length };
}
/** Pending-items radar: what a clinician must still resolve. @returns {{kind:string,key:string}[]} */
export function radar(out) {
  const p = [], f = out.review_flags ?? [];
  for (const x of f) if (['MENTION_HEDGED', 'ALLERGY_HEDGED', 'ANTECEDENT_HEDGED'].includes(x.code)) p.push({ kind: 'hedged_fact', key: x.name ?? x.code });
  for (const m of out.medicacoes ?? []) if (m.dose === null) p.push({ kind: 'unknown_dose', key: m.nome });
  if (!(out.alergias ?? []).length) p.push({ kind: 'allergy_not_documented', key: 'alergias' });
  return p;
}
export const RADAR_KINDS = ['hedged_fact', 'unknown_dose', 'allergy_not_documented'];
/** Gold-derived pending kinds for a record (generator ground truth, SYNTHETIC). */
export function goldPending(rec, gold) {
  const kinds = new Set();
  if ((gold?.facts ?? []).some((x) => x.polarity === 'hedged' && ['medicacoes', 'alergias', 'antecedentes'].includes(x.section))) kinds.add('hedged_fact');
  if ((rec.labels.medicacoes ?? []).some((m) => m.dose === null)) kinds.add('unknown_dose');
  if (!(rec.labels.alergias ?? []).length) kinds.add('allergy_not_documented');
  return kinds;
}
