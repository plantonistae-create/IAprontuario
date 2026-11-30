// S8.0 v2 rule-based extractors (role-aware, brand->generic, spoken numbers, dose/frequency/route normalization, hedge/negation/third-party/reported-speech handling,
// review flags + raw confidence for abstention). SYNTHETIC-TUNED HEURISTICS: not clinical software, no clinical claim, will not generalize to real speech.
// Output shape = runBaseline() shape (+ speaker/confidence/flags per item and `review_flags`), so the phase-2 evaluator scores it unchanged.
import { normalizeText } from '../../lib/util.mjs';
import * as L from './lexicon.mjs';

const FILL = /(?<![\p{L}\d])(?:é\.\.\.|é…|hm,|tipo,|né,|então,|assim,|ah,|deixa eu ver,|bah,|égua,)\s*/giu;
export const cleanNorm = (raw) => normalizeText(raw.replace(/\[fala sobreposta\]/g, ' ').replace(FILL, ' ').replace(/[…—]/g, ' ')).replace(/(\d) ?%/g, '$1 %').replace(/\bpor cento(?! e )/g, '%').replace(/\b([a-z]{1,5}) \1\b/g, '$1');

/** Merge interrupted turns ("... —" ... "… rest") so a sentence cut by an interruption is parsed whole. @returns {{speaker:string,text:string,ti:number}[]} */
export function mergeInterruptions(turns) {
  const out = turns.map((t, ti) => ({ speaker: t.speaker, text: t.text, ti })), dead = new Set();
  out.forEach((t, i) => {
    if (dead.has(i) || !/—\s*$/.test(t.text)) return;
    for (let j = i + 1; j < Math.min(out.length, i + 4); j++) if (!dead.has(j) && out[j].speaker === t.speaker && /^…/.test(out[j].text)) { t.text = t.text.replace(/\s*—\s*$/, '') + ' ' + out[j].text.replace(/^…\s*/, ''); dead.add(j); break; }
  });
  return out.filter((_, i) => !dead.has(i));
}
/** @returns {{speaker:string,ti:number,raw:string,norm:string,tokens:string[],question:boolean,first:boolean}[]} */
export function prepare(turns) {
  const out = [];
  for (const t of mergeInterruptions(turns)) {
    const parts = t.text.split(/(?<=[.!?;])(?<!\.\.\.)\s+/).map((s) => s.trim()).filter(Boolean);
    parts.forEach((raw, k) => { const norm = cleanNorm(raw); if (norm) out.push({ speaker: t.speaker, ti: t.ti, raw, norm, tokens: norm.split(' '), question: /\?\s*$/.test(raw), first: k === 0 }); });
  }
  return out;
}

// ---- name matching with one-substitution fuzzy fallback (ASR misspellings), flagged ----
function lev1(a, b) {
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
const FUZZY_POOL = [...L.NAME_TO_GENERIC.keys()].filter((n) => n.length >= 7 && !n.includes(' '));
const WORD_GUARD = new Set(['paciente', 'pressao', 'medicamento', 'medicacao', 'comprimido', 'comprimidos', 'tomando']);
export function findMentions(tokens, { index = L.NAME_TO_GENERIC, fuzzy = true } = {}) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    let hit = null;
    for (let n = L.MAX_NAME_TOKENS; n >= 1 && !hit; n--) { const s = tokens.slice(i, i + n).join(' '); if (index.has(s)) hit = { i, len: n, generic: index.get(s), surface: s, fuzzy: false }; }
    if (!hit && fuzzy && tokens[i].length >= 7 && !WORD_GUARD.has(tokens[i]) && !/\d/.test(tokens[i])) {
      const c = [...new Set(FUZZY_POOL.filter((p) => lev1(tokens[i], p) && (index === L.NAME_TO_GENERIC || index.has(p))).map((p) => index.get(p)))];
      if (c.length === 1) hit = { i, len: 1, generic: c[0], surface: tokens[i], fuzzy: true };
    }
    if (hit) { out.push(hit); i += hit.len - 1; }
  }
  return out;
}

// ---- dose ----
const lastSeq = (a, s) => { for (let i = a.length - s.length; i >= 0; i--) if (s.every((x, k) => a[i + k] === x)) return i; return -1; };
export function parseDose(segTokens) {
  const flat = segTokens.join(' ');
  if (/\bnao (?:lembro|sei) a dose\b/.test(flat)) return { dose: null, unidade: null, fmt: 'unknown', corrected: false };
  let toks = segTokens, corrected = false; const k = lastSeq(toks, ['nao', 'espera']); if (k >= 0) { toks = toks.slice(k + 2); corrected = true; }
  if (/\b(?:meio comprimido|metade do comprimido)\b/.test(toks.join(' '))) return { dose: '0,5', unidade: 'comprimido', fmt: 'half', corrected };
  const t = L.numbersToDigits(toks);
  for (let i = 0; i < t.length - 1; i++) if (/^\d+(?:,\d+)?$/.test(t[i]) && L.UNIT_CANON[t[i + 1]]) return { dose: t[i], unidade: L.UNIT_CANON[t[i + 1]], fmt: /^\d/.test(toks[i] ?? '') ? 'digits' : 'words', corrected };
  return { dose: undefined, unidade: undefined, fmt: 'none', corrected };
}
const DOSE_PLAUSIBLE = (d) => d === null || d === undefined || (Number(d.replace(',', '.')) > 0 && Number(d.replace(',', '.')) <= 2000);

function segments(s, mentions) { return mentions.map((m, k) => ({ m, before: s.tokens.slice(k ? mentions[k - 1].i + mentions[k - 1].len : 0, m.i), seg: s.tokens.slice(m.i + m.len, mentions[k + 1]?.i ?? s.tokens.length) })); }
const conf = (x) => Math.max(0.02, Math.min(0.99, x));

/** Patient medications (affirmed current use) and drugs the patient does NOT use (negated / third-party). Hedged mentions are never asserted: flagged for review. */
export function extractMedicacoes(turns) { return extractMedicacoesPrepared(prepare(turns)); }

function extractMedicacoesPrepared(sentences) {
  const items = [], negados = [], flags = [], seen = new Set(), seenNeg = new Set();
  for (const s of sentences) {
    if (s.question || /alerg/.test(s.norm) || L.PRESCRIBE_RE.test(s.norm)) continue;
    const mentions = findMentions(s.tokens); if (!mentions.length) continue;
    const family = L.FAMILY_RE.test(s.norm), hedge = L.HEDGE_RE.test(s.norm), chart = L.CHART_RE.test(s.norm), noCorr = s.norm.replace(/\bnao espera\b/g, ' ');
    const roleOk = s.speaker === 'paciente' || s.speaker === 'acompanhante' || chart || s.speaker === 'enfermeiro';
    for (const { m, before, seg } of segments(s, mentions)) {
      const local = [...before.slice(-6), m.surface, ...seg].join(' ').replace(/\bnao espera\b/g, ' '), whole = mentions.length === 1 ? noCorr : local;
      if (hedge) { flags.push({ code: 'MENTION_HEDGED', name: m.generic, support: s.raw }); continue; }
      const rep = L.detectReportedSpeech(s.norm);
      if (rep && s.speaker === 'paciente' && !/medic|doutor/.test(rep.who)) { flags.push({ code: 'REPORTED_SPEECH_THIRD_PARTY', name: m.generic, support: s.raw }); continue; }
      const neg = L.NEG_MED_RE.test(whole) || (family && /\beu nao\b/.test(whole));
      if (neg) { if (!seenNeg.has(m.generic)) { seenNeg.add(m.generic); negados.push({ nome: m.generic, support: s.raw, speaker: s.speaker, confidence: conf(0.8 - (m.fuzzy ? 0.2 : 0)), subject: family ? 'third_party' : 'patient' }); } continue; }
      if (family) { flags.push({ code: 'THIRD_PARTY_MENTION', name: m.generic, support: s.raw }); continue; }
      if (!roleOk) { flags.push({ code: 'DRUG_MENTION_UNCLASSIFIED', name: m.generic, support: s.raw }); continue; }
      const d = parseDose(seg), freqSrc = L.parseFrequency(seg.join(' ')) ?? (mentions.length === 1 ? L.parseFrequency(s.norm) : null), route = L.parseRoute(seg.join(' '));
      const dose = d.dose === undefined ? null : d.dose, unidade = d.unidade === undefined ? null : d.unidade, key = `${m.generic}|${dose}|${unidade}`;
      if (!DOSE_PLAUSIBLE(dose)) { flags.push({ code: 'DOSE_IMPLAUSIBLE', name: m.generic, support: s.raw }); continue; }
      if (d.fmt === 'none') flags.push({ code: 'DOSE_MISSING', name: m.generic, support: s.raw });
      if (d.corrected) flags.push({ code: 'DOSE_CORRECTED_IN_UTTERANCE', name: m.generic, support: s.raw });
      if (m.fuzzy) flags.push({ code: 'FUZZY_NAME', name: m.generic, support: s.raw });
      if (seen.has(key)) continue; seen.add(key);
      const c = conf(0.5 + (d.fmt === 'digits' ? 0.28 : d.fmt === 'words' ? 0.22 : d.fmt === 'half' ? 0.2 : d.fmt === 'unknown' ? 0.1 : 0) + (freqSrc ? 0.05 : 0) - (d.corrected ? 0.08 : 0) - (m.fuzzy ? 0.25 : 0) - (mentions.length > 2 ? 0.05 : 0));
      items.push({ nome: m.generic, dose, unidade, frequencia: freqSrc, via: route, support: s.raw, speaker: s.speaker, confidence: c, spoken_name: m.surface });
    }
  }
  return { items, negados, flags };
}

export function extractPrescricao(turns) { return extractPrescricaoPrepared(prepare(turns)); }

function extractPrescricaoPrepared(sentences) {
  const out = [], flags = [], seen = new Set();
  for (const s of sentences) {
    if (s.question || !L.PRESCRIBE_RE.test(s.norm) || s.speaker === 'paciente') continue;
    const mentions = findMentions(s.tokens);
    if (!mentions.length) { flags.push({ code: 'PRESCRIPTION_WITHOUT_RESOLVABLE_NAME', support: s.raw }); continue; }
    for (const { m, seg } of segments(s, mentions)) {
      const d = parseDose(seg), dose = d.dose === undefined ? null : d.dose, unidade = d.unidade === undefined ? null : d.unidade, key = `${m.generic}|${dose}|${unidade}`;
      if (!DOSE_PLAUSIBLE(dose)) { flags.push({ code: 'DOSE_IMPLAUSIBLE', name: m.generic, support: s.raw }); continue; }
      if (d.fmt === 'none') flags.push({ code: 'DOSE_MISSING', name: m.generic, support: s.raw });
      if (d.corrected) flags.push({ code: 'DOSE_CORRECTED_IN_UTTERANCE', name: m.generic, support: s.raw });
      if (m.fuzzy) flags.push({ code: 'FUZZY_NAME', name: m.generic, support: s.raw });
      if (seen.has(key)) continue; seen.add(key);
      out.push({ nome: m.generic, dose, unidade, frequencia: L.parseFrequency(seg.join(' ')), via: L.parseRoute(seg.join(' ')), support: s.raw, speaker: s.speaker, confidence: conf(0.5 + (d.fmt === 'digits' ? 0.3 : d.fmt === 'words' ? 0.25 : 0) - (d.corrected ? 0.08 : 0) - (m.fuzzy ? 0.25 : 0)), spoken_name: m.surface });
    }
  }
  return { items: out, flags };
}

// ---- allergies ----
export function extractAlergias(turns) { return extractAlergiasPrepared(prepare(turns)); }

function extractAlergiasPrepared(sentences) {
  const items = [], flags = [], seen = new Set();
  const add = (substancia, status, s, c) => { const k = `${substancia}|${status}`; if (!seen.has(k)) { seen.add(k); items.push({ substancia, status, support: s.raw, speaker: s.speaker, confidence: conf(c) }); } };
  for (const s of sentences) {
    if (s.question || !/alerg/.test(s.norm) || s.speaker === 'medico' && !L.CHART_RE.test(s.norm)) continue;
    if (L.FAMILY_RE.test(s.norm)) { flags.push({ code: 'THIRD_PARTY_ALLERGY', support: s.raw }); continue; }
    if (L.HEDGE_RE.test(s.norm)) { flags.push({ code: 'ALLERGY_HEDGED', support: s.raw }); continue; }
    const al = findMentions(s.tokens, { index: L.ALLERGEN_TO_CANON }).filter((m) => !m.fuzzy), neg = L.NEG_WORD_RE.test(s.norm.replace(/\bnao sei\b/, ' '));
    const gens = [...new Set(al.map((m) => m.generic))];
    if (!gens.length) { if (neg || /\bnada\b/.test(s.norm)) add('qualquer', 'negada', s, 0.9); else flags.push({ code: 'ALLERGY_UNRESOLVED_SUBSTANCE', support: s.raw }); continue; }
    for (const g of gens) add(g, neg ? 'negada' : 'presente', s, neg ? 0.8 : 0.9);
  }
  return { items, flags };
}

// ---- antecedentes (comorbidities) ----
export function extractAntecedentes(turns) { return extractAntecedentesPrepared(prepare(turns)); }

function extractAntecedentesPrepared(sentences) {
  const out = [], flags = [], seen = new Set();
  for (const s of sentences) {
    if (s.question || s.speaker === 'medico' || s.speaker === 'enfermeiro') continue;
    if (L.FAMILY_RE.test(s.norm)) { if (Object.values(L.ANTECEDENT_ANY).flat().some((t) => s.norm.includes(t))) flags.push({ code: 'FAMILY_HISTORY_NOT_ASSERTED', support: s.raw }); continue; }
    if (L.HEDGE_RE.test(s.norm)) { if (Object.values(L.ANTECEDENT_ANY).flat().some((t) => s.norm.includes(t))) flags.push({ code: 'ANTECEDENT_HEDGED', support: s.raw }); continue; }
    const clauses = s.raw.replace(FILL, ' ').split(/[,;]/).map((c) => cleanNorm(c)).filter(Boolean);
    const shortNeg = (x) => x !== undefined && x.split(' ').length <= 3 && /^(?:nao|nunca|nego|nada)\b/.test(x);
    clauses.forEach((c, k) => {
      const subs = c.split(/ (?:e|mas) /);
      subs.forEach((sc, j) => {
        for (const [canon, terms] of Object.entries(L.ANTECEDENT_AFFIRM)) {
          if (!terms.some((t) => sc.includes(t))) continue;
          const negated = L.NEG_WORD_RE.test(sc) || (j === subs.length - 1 && shortNeg(clauses[k + 1])) || (j === 0 && shortNeg(clauses[k - 1]));
          if (negated || seen.has(canon)) continue; seen.add(canon);
          out.push({ texto: canon, support: s.raw, speaker: s.speaker, confidence: 0.85 });
        }
      });
    });
  }
  return { items: out, flags };
}

// ---- complaint / HDA with duration ----
const DUR_UNIT = { dia: ['dia', 'dias'], dias: ['dia', 'dias'], semana: ['semana', 'semanas'], semanas: ['semana', 'semanas'], mes: ['mes', 'meses'], meses: ['mes', 'meses'], ano: ['ano', 'anos'], anos: ['ano', 'anos'] };
export function parseDuration(tokens) {
  const t = L.numbersToDigits(tokens); let last = null;
  for (let i = 0; i < t.length - 1; i++) if (/^\d+$/.test(t[i]) && DUR_UNIT[t[i + 1]]) { const n = Number(t[i]); last = { n, unit: DUR_UNIT[t[i + 1]][n === 1 ? 0 : 1] }; }
  return last;
}
export function extractHda(turns) { return extractHdaPrepared(prepare(turns)); }

function extractHdaPrepared(sentences) {
  const ss = sentences;
  for (const [idx, s] of ss.entries()) {
    if (s.speaker === 'medico' || s.speaker === 'enfermeiro' || s.question) continue;
    const flat = s.norm; let canon = null;
    for (const [v, c] of L.SYMPTOM_INDEX) { const k = ` ${flat} `.indexOf(` ${v} `); if (k >= 0) { const before = ` ${flat} `.slice(0, k).trim().split(' ').slice(-2).join(' '); if (!/\b(nao|sem|nunca)\b/.test(before) && !/\b(?:nao|nunca)\b/.test(flat.slice(k + v.length, k + v.length + 14).split(' ').slice(0, 3).join(' '))) { canon = c; break; } } }
    if (!canon) continue;
    const turnSents = ss.filter((x) => x.ti === s.ti), dur = parseDuration(turnSents.flatMap((x) => x.tokens.concat('|')));
    if (!dur) { continue; }
    const hda = `${canon} ha ${dur.n} ${dur.unit}`;
    return { hda, queixa_principal: canon, support: [s.raw], speaker: s.speaker, confidence: 0.85, idx };
  }
  return { hda: '', queixa_principal: '', support: [] };
}

// ---- vitals ----
function numAfter(tokens, i, maxLen = 4) { const t = L.numbersToDigits(tokens.slice(i, i + maxLen)); return /^\d+(?:,\d+)?$/.test(t[0] ?? '') ? t : null; }
export function extractExameFisico(turns) { return extractExameFisicoPrepared(prepare(turns)); }

function extractExameFisicoPrepared(sentences) {
  const out = [], seen = new Set(), add = (sinal, valor, s) => { const k = `${sinal} ${valor}`; if (!seen.has(k)) { seen.add(k); out.push({ sinal, valor, support: s.raw, speaker: s.speaker, confidence: 0.85 }); } };
  for (const s of sentences) {
    if (s.question) continue;
    // last mention wins inside a sentence (spoken self-correction "pressão 120 por 70, não, 130 por 70")
    const toks = L.numbersToDigits(s.tokens);
    let pa = null;
    for (let i = 0; i < toks.length - 2; i++) if (/^\d+$/.test(toks[i]) && (toks[i + 1] === 'por' || toks[i + 1] === 'x') && /^\d+$/.test(toks[i + 2]) && s.tokens.some((w) => /^(pressao|pa|arterial)$/.test(w))) pa = [Number(toks[i]), Number(toks[i + 2])];
    if (pa) { let [a, b] = pa; if (a <= 25 && b <= 15) { a *= 10; b *= 10; } add('pa', `${a}/${b}`, s); }
    const fc = toks.findIndex((w, i) => /^\d+$/.test(w) && /^(?:batimentos)$/.test(toks[i + 1] ?? '')); if (fc >= 0) add('fc', toks[fc], s);
    const fc2 = toks.findIndex((w, i) => /^(?:fc|pulso)$/.test(w) && /^\d+$/.test(toks[i + 1] ?? '')); if (fc2 >= 0) add('fc', toks[fc2 + 1], s);
    const ti = toks.findIndex((w) => w === 'temperatura');
    if (ti >= 0) { const r = toks.slice(ti + 1).filter((w) => w !== 'de'); let v = null; if (/^\d+,\d+$/.test(r[0] ?? '')) v = r[0]; else if (/^\d+$/.test(r[0] ?? '') && r[1] === 'e' && /^\d$/.test(r[2] ?? '')) v = `${r[0]},${r[2]}`; else if (/^\d+$/.test(r[0] ?? '') && r[1] === 'e' && r[2] === 'meio') v = `${r[0]},5`; if (v) add('temperatura', v, s); }
    const sat = toks.findIndex((w, i) => /^satura/.test(w) && /^\d+$/.test(toks[i + 1] === 'de' ? toks[i + 2] ?? '' : toks[i + 1] ?? '')); if (sat >= 0) add('saturacao', toks[sat + 1] === 'de' ? toks[sat + 2] : toks[sat + 1], s);
  }
  return out;
}

export function extractExamesSolicitados(turns) { return extractExamesSolicitadosPrepared(prepare(turns)); }

function extractExamesSolicitadosPrepared(sentences) {
  const out = [], seen = new Set();
  for (const s of sentences) {
    if (s.question || s.speaker === 'paciente' || !L.REQUEST_RE.test(s.norm) || /\bnao precisa\b/.test(s.norm)) continue;
    let rest = ` ${s.norm} `;
    for (const [v, c] of L.EXAM_INDEX) { if (rest.includes(` ${v} `)) { rest = rest.replace(` ${v} `, ' '); if (!seen.has(c)) { seen.add(c); out.push({ nome: c, support: s.raw, speaker: s.speaker, confidence: 0.85 }); } } }
  }
  return out;
}

export function runV2(turns) {
  const sentences = prepare(turns);
  const med = extractMedicacoesPrepared(sentences), rx = extractPrescricaoPrepared(sentences), alg = extractAlergiasPrepared(sentences), ant = extractAntecedentesPrepared(sentences);
  return { medicacoes: med.items, nao_usa: med.negados, alergias: alg.items, antecedentes: ant.items, hda: extractHdaPrepared(sentences), exame_fisico: extractExameFisicoPrepared(sentences), prescricao: rx.items, exames_solicitados: extractExamesSolicitadosPrepared(sentences),
    review_flags: [...med.flags, ...rx.flags, ...alg.flags, ...ant.flags] };
}
