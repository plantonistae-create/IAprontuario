// Rule-based pt-BR extractors over SYNTHETIC consultation text. HONEST LABEL: these are `rule_based_baseline` heuristics tuned to the
// phrasing of the synthetic fixtures. They are NOT clinical software, make no clinical claim and will not generalize to real speech.
import { normalizeText } from '../lib/util.mjs';
import { DRUG_SET, FREQUENCIES, THIRD_PARTY, NEG_SET } from '../lexicon/pt-br.mjs';

export const ANTECEDENT_TERMS = ['hipertensao', 'diabetes', 'asma', 'gastrite', 'hipotireoidismo', 'enxaqueca'];
const PRESCRIBE = /\b(prescrever|prescrevo|receitar|receito|iniciar|inicio|vou passar)\b/;
const NEG_BEFORE = /\b(?:nao|nunca|nego|nega|parei de|deixei de|suspendi)\b/;

/** Split turns into sentences keeping the original text as `support`. */
export function sentences(turns) {
  const out = [];
  for (const t of turns) for (const raw of t.text.split(/(?<=[.!?;])\s+/)) { const s = raw.trim(); if (s) out.push({ speaker: t.speaker, text: s, norm: normalizeText(s), question: s.endsWith('?') }); }
  return out;
}
const words = (norm) => norm.split(' ').filter(Boolean);

/** @returns {{items:object[], negados:object[]}} current medications (patient) and drugs the patient explicitly does not use. */
export function extractMedicacoes(turns) {
  const items = [], negados = [], seen = new Set(), seenNeg = new Set();
  for (const s of sentences(turns)) {
    if (s.question || PRESCRIBE.test(s.norm) || /alerg/.test(s.norm)) continue;
    const w = words(s.norm), third = THIRD_PARTY.some((p) => s.norm.includes(p)), idx = w.map((x, i) => (DRUG_SET.has(x) ? i : -1)).filter((i) => i >= 0);
    idx.forEach((pos, k) => {
      const nome = w[pos], before = w.slice(Math.max(0, pos - 4), pos).join(' '), seg = w.slice(pos, idx[k + 1] ?? w.length).join(' ');
      const negated = NEG_BEFORE.test(before) || (third && /\beu nao\b/.test(s.norm));
      if (third && !negated) return;
      if (negated) { if (!seenNeg.has(nome)) { seenNeg.add(nome); negados.push({ nome, support: s.text }); } return; }
      const d = seg.match(/^[a-z]+ (\d+(?:,\d+)?) (mg|mcg|g|ml|ui|gotas?|comprimidos?)\b/), f = FREQUENCIES.find((p) => seg.includes(p)) ?? null, key = `${nome}|${d?.[1]}|${d?.[2]}`;
      if (seen.has(key)) return; seen.add(key);
      items.push({ nome, dose: d?.[1] ?? null, unidade: d?.[2] ?? null, frequencia: f, support: s.text });
    });
  }
  return { items, negados };
}

export function extractPrescricao(turns) {
  const out = [];
  for (const s of sentences(turns)) {
    if (!PRESCRIBE.test(s.norm)) continue;
    const m = s.norm.match(/([a-z]+) (\d+(?:,\d+)?) (mg|mcg|g|ml|ui|gotas?)/);
    if (m && DRUG_SET.has(m[1])) out.push({ nome: m[1], dose: m[2], unidade: m[3], support: s.text });
  }
  return out;
}

export function extractAlergias(turns) {
  const items = [], seen = new Set(), add = (substancia, status, support) => { const k = `${substancia}|${status}`; if (!seen.has(k)) { seen.add(k); items.push({ substancia, status, support }); } };
  for (const s of sentences(turns)) {
    if (s.question || !/alerg|\bnega\b|\bnego\b/.test(s.norm) || !/alerg/.test(s.norm)) continue;
    if (THIRD_PARTY.some((p) => s.norm.includes(p))) continue;
    const negated = /\b(?:nao|nego|nega|sem|nunca)\b.*alerg|alerg.*\b(?:nenhum|nenhuma)\b/.test(s.norm) || /\b(?:nego|nega)\b/.test(s.norm);
    const m = s.norm.match(/alerg\w*\s+(?:a|ao|aos|as)\s+(.+)$/);
    if (!m || /^(nenhum|nenhuma)\b/.test(m[1])) { if (negated) add('qualquer', 'negada', s.text); continue; }
    for (const sub of m[1].split(/\s+e\s+|,\s*/).map((x) => x.trim()).filter(Boolean)) add(sub.split(' ')[0], negated ? 'negada' : 'presente', s.text);
  }
  return items;
}

export function extractAntecedentes(turns) {
  const out = [], seen = new Set();
  for (const s of sentences(turns)) { if (s.question) continue; for (const t of ANTECEDENT_TERMS) if (new RegExp(`\\b(?:tenho|tenho historia de|sofro de)\\s+${t}\\b`).test(s.norm) && !seen.has(t)) { seen.add(t); out.push({ texto: t, support: s.text }); } }
  return out;
}

export function extractHda(turns) {
  for (const s of sentences(turns)) {
    const m = s.norm.match(/estou com (.+?) ha (\d+) (dias|semanas|meses)\b/);
    if (m) return { hda: `${m[1]} ha ${m[2]} ${m[3]}`, queixa_principal: m[1], support: [s.text] };
  }
  return { hda: '', queixa_principal: '', support: [] };
}

export function extractExameFisico(turns) {
  const out = [];
  for (const s of sentences(turns)) {
    let m;
    if ((m = s.norm.match(/pressao (\d+) por (\d+)/))) out.push({ sinal: 'pa', valor: `${m[1]}/${m[2]}`, support: s.text });
    if ((m = s.norm.match(/frequencia cardiaca (\d+)/))) out.push({ sinal: 'fc', valor: m[1], support: s.text });
    if ((m = s.norm.match(/temperatura (\d+,\d+)/))) out.push({ sinal: 'temperatura', valor: m[1], support: s.text });
  }
  return out;
}

export function extractExamesSolicitados(turns) {
  const out = [];
  for (const s of sentences(turns)) { const m = s.norm.match(/\bpeco (.+?)$/); if (m) for (const e of m[1].split(/\s+e\s+/)) out.push({ nome: e.trim(), support: s.text }); }
  return out;
}

export function extractAlerts(turns) {
  const alerts = [], alg = extractAlergias(turns).filter((a) => a.status === 'presente'), drugs = [...extractPrescricao(turns), ...extractMedicacoes(turns).items];
  for (const a of alg) for (const d of drugs) if (d.nome === a.substancia) alerts.push({ codigo: 'ALERGIA_VS_MEDICAMENTO', mensagem: `alergia registrada a ${a.substancia} e medicamento ${d.nome} mencionado`, support: d.support });
  for (const e of extractExameFisico(turns)) if (e.sinal === 'pa') { const [sys, dia] = e.valor.split('/').map(Number); if (sys >= 160 || dia >= 100) alerts.push({ codigo: 'PA_ACIMA_DO_LIMIAR_DEMO', mensagem: `PA ${e.valor} acima do limiar de demonstracao (nao clinico)`, support: e.support }); }
  return alerts;
}
export { NEG_SET };
