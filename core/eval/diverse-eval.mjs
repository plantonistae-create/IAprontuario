// Gold-based evaluation of extraction systems on the diverse set (S7.9): per-section F1 with bootstrap CI, omission, hallucination (unsupported by source),
// negation/hedging polarity errors, speaker-attribution errors, multi-speaker structure (diarization), calibration inputs. Pure; no network. SYNTHETIC ONLY.
import { normalizeText, mulberry32, seedFromString } from '../lib/util.mjs';
import * as X from '../components/extractors.mjs';
import { isSupported } from './fidelity.mjs';
import { createFakeAdapters } from '../components/adapters/fake.mjs';

export const SECTION_NAMES = ['queixa_principal', 'hda', 'antecedentes', 'medicacoes', 'nao_usa', 'alergias', 'exame_fisico', 'prescricao', 'exames_solicitados'];
const EXAM_CANON = ['hemograma', 'glicemia', 'raio x de torax', 'ecocardiograma', 'eletrocardiograma', 'ultrassom de abdome', 'colesterol total', 'creatinina', 'tsh', 'espirometria', 'urina'];
const medKey = (m) => `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`;
const canonExam = (s) => { const n = normalizeText(s).replace(/^(um|uma) /, ''); return EXAM_CANON.find((c) => n === c || n.startsWith(c + ' ')) ?? n; };

/** Run the rule-based baseline extractors (same code as adapters rule_based.*, plus section extractors that have no adapter). */
export function runBaseline(turns) {
  const med = X.extractMedicacoes(turns);
  return { medicacoes: med.items, nao_usa: med.negados, alergias: X.extractAlergias(turns), antecedentes: X.extractAntecedentes(turns), hda: X.extractHda(turns), exame_fisico: X.extractExameFisico(turns), prescricao: X.extractPrescricao(turns), exames_solicitados: X.extractExamesSolicitados(turns) };
}
const SEC = {
  medicacoes: { gold: (l) => (l.medicacoes ?? []).map(medKey), items: (o) => o.medicacoes, key: medKey, name: (x) => x.nome },
  nao_usa: { gold: (l) => l.nao_usa ?? [], items: (o) => o.nao_usa, key: (x) => x.nome, name: (x) => x.nome },
  alergias: { gold: (l) => (l.alergias ?? []).map((a) => `${a.substancia}|${a.status}`), items: (o) => o.alergias, key: (x) => `${x.substancia}|${x.status}`, name: (x) => x.substancia },
  antecedentes: { gold: (l) => l.antecedentes ?? [], items: (o) => o.antecedentes, key: (x) => x.texto, name: (x) => x.texto },
  exame_fisico: { gold: (l) => l.exame_fisico ?? [], items: (o) => o.exame_fisico, key: (x) => `${x.sinal} ${x.valor}`, name: (x) => x.sinal },
  prescricao: { gold: (l) => (l.prescricao ?? []).map(medKey), items: (o) => o.prescricao, key: medKey, name: (x) => x.nome },
  exames_solicitados: { gold: (l) => l.exames_solicitados ?? [], items: (o) => o.exames_solicitados, key: (x) => canonExam(x.nome), name: (x) => canonExam(x.nome) },
};
const gName = (sec, k) => (['medicacoes', 'prescricao', 'alergias'].includes(sec) ? k.split('|')[0] : sec === 'exame_fisico' ? k.split(' ')[0] : k);

/** Per-section map name -> 'negated' | 'hedged' (non-affirmed gold entities), from labels plus sidecar facts when present. */
function polarityIndex(rec, gold) {
  const idx = Object.fromEntries(Object.keys(SEC).map((s) => [s, new Map()]));
  for (const n of rec.labels.nao_usa ?? []) idx.medicacoes.set(n, 'negated');
  for (const f of gold?.facts ?? []) {
    if (f.polarity === 'affirmed') continue;
    if (f.section === 'nao_usa') idx.medicacoes.set(f.key, 'negated');
    else if (idx[f.section] && !(f.section === 'alergias' && f.polarity === 'negated')) idx[f.section].set(gName(f.section, f.key), f.polarity);
  }
  return idx;
}
/** Speaker of the first turn whose text contains the support snippet; null when unlocatable. */
export function locateSpeaker(turns, support) {
  const s = normalizeText(support ?? ''); if (!s) return null;
  for (const t of turns) if (normalizeText(t.text).includes(s)) return t.speaker;
  return null;
}
const f1 = (tp, fp, fn) => { const p = tp + fp ? tp / (tp + fp) : null, r = tp + fn ? tp / (tp + fn) : null; return { precision: p, recall: r, f1: p !== null && r !== null && p + r > 0 ? (2 * p * r) / (p + r) : p === null && r === null ? null : 0 }; };
const toks = (s) => normalizeText(s ?? '').split(' ').filter(Boolean);
const tokF1 = (g, e) => { const G = toks(g), E = toks(e); if (!G.length && !E.length) return null; const bag = new Map(); for (const t of G) bag.set(t, (bag.get(t) ?? 0) + 1); let m = 0; for (const t of E) if ((bag.get(t) ?? 0) > 0) { m++; bag.set(t, bag.get(t) - 1); } return m ? (2 * m) / (G.length + E.length) : 0; };
const dur = (h) => normalizeText(h ?? '').match(/ha (\d+) (dia|dias|semana|semanas|mes|meses|ano|anos)$/)?.slice(1).join(' ') ?? null;

/**
 * Evaluate the baseline (or any `system(turns)` returning the runBaseline shape) against gold labels (+ sidecar facts when given).
 * mode 'clean' uses the clean turns; 'noisy_low'/'noisy_high' feed ASR-noised turns but score against the CLEAN reference (support is checked against the clean text,
 * so facts that exist only because of ASR corruption count as unsupported/hallucinated).
 * With `diarize` (clean mode), the system sees PREDICTED speaker turns, so speaker-attribution errors measure end-to-end diarization -> attribution damage.
 */
export function evaluateSections(records, goldById = null, { mode = 'clean', system = runBaseline, diarize = null, supported = isSupported, returnPer = false } = {}) {
  const per = [], calibration = [];
  for (const rec of records) {
    const gold = goldById?.get(rec.record_id) ?? null, turns = mode === 'clean' ? rec.turns : gold?.noisy?.[mode.replace('noisy_', '')];
    if (!turns) throw new Error(`mode ${mode} needs sidecar noisy turns for ${rec.record_id}`);
    const sysTurns = diarize && mode === 'clean' ? diarize({ text: turns.map((t) => t.text).join(' ') }).turns : turns, out = system(sysTurns), pol = polarityIndex(rec, gold);
    const cnt = { id: rec.record_id, sec: {}, hallucination: [], polarity: [], attribute: [], false_positive: [], omission: [], speaker: { checked: 0, errors: [], unlocatable: 0 } };
    for (const [sec, d] of Object.entries(SEC)) {
      const g = new Set(d.gold(rec.labels)), e = new Map(), gNames = new Set([...g].map((k) => gName(sec, k)));
      for (const x of d.items(out) ?? []) if (!e.has(d.key(x))) e.set(d.key(x), x);
      let tp = 0;
      for (const k of g) { if (e.has(k)) tp++; else cnt.omission.push(`${sec}:${k}`); }
      for (const [k, x] of e) {
        if (g.has(k)) {
          if (gold && mode === 'clean' && x.support) {
            cnt.speaker.checked++; const sp = locateSpeaker(sysTurns, x.support), gf = gold.facts.find((f) => f.section === sec && f.key === k && f.polarity === 'affirmed');
            if (sp === null) cnt.speaker.unlocatable++; else if (gf && gf.speaker !== sp) cnt.speaker.errors.push(`${sec}:${k}:${sp}!=${gf.speaker}`);
          }
          continue;
        }
        const nm = d.name(x), p = pol[sec].get(nm); let kind;
        if (sec === 'medicacoes' || sec === 'antecedentes' || sec === 'exames_solicitados') kind = p ? 'polarity' : null;
        else if (sec === 'alergias') kind = p === 'hedged' || (gNames.has(nm) && (rec.labels.alergias ?? []).some((a) => a.substancia === nm && a.status !== x.status)) ? 'polarity' : null;
        else if (sec === 'nao_usa') kind = (rec.labels.medicacoes ?? []).some((m) => m.nome === nm) ? 'polarity' : null;
        if (kind === 'polarity') cnt.polarity.push(`${sec}:${k}`);
        else if (gNames.has(nm)) cnt.attribute.push(`${sec}:${k}`);
        else if (!supported(x, rec.text)) cnt.hallucination.push(`${sec}:${k}`);
        else cnt.false_positive.push(`${sec}:${k}`);
      }
      cnt.sec[sec] = { tp, fp: e.size - [...e.keys()].filter((k) => g.has(k)).length, fn: g.size - tp };
      if (sec === 'medicacoes' || sec === 'alergias') for (const [k, x] of e) calibration.push({ confidence: confidence(sec, x), correct: g.has(k) });
    }
    cnt.hda = { f1: tokF1(rec.labels.hda, out.hda.hda), dur_ok: dur(rec.labels.hda) !== null ? dur(rec.labels.hda) === dur(out.hda.hda) : null, queixa_ok: normalizeText(rec.labels.queixa_principal ?? '') === normalizeText(out.hda.queixa_principal ?? '') };
    per.push(cnt);
  }
  const sum = summarize(per, calibration);
  return returnPer ? { ...sum, per } : sum;
}
/** Heuristic confidence derived from structural completeness of an extracted fact (rule-based baselines emit none): documented, not model-provided. */
export function confidence(sec, x) {
  if (sec === 'medicacoes') return Math.min(0.99, 0.45 + (x.dose ? 0.25 : 0) + (x.unidade ? 0.1 : 0) + (x.frequencia ? 0.15 : 0));
  return x.substancia === 'qualquer' ? 0.9 : 0.8;
}
const mean = (a) => (a.length ? a.reduce((s, x) => s + Number(x), 0) / a.length : null);
function summarize(per, calibration) {
  const secs = {};
  for (const sec of Object.keys(SEC)) {
    const agg = per.reduce((a, p) => ({ tp: a.tp + p.sec[sec].tp, fp: a.fp + p.sec[sec].fp, fn: a.fn + p.sec[sec].fn }), { tp: 0, fp: 0, fn: 0 });
    secs[sec] = { ...agg, ...f1(agg.tp, agg.fp, agg.fn), f1_ci: bootF1(per, sec) };
  }
  secs.hda = { token_f1_mean: mean(per.map((p) => p.hda.f1).filter((x) => x !== null)), duration_accuracy: mean(per.map((p) => p.hda.dur_ok).filter((x) => x !== null)), items: per.length };
  secs.queixa_principal = { accuracy: mean(per.map((p) => p.hda.queixa_ok)), items: per.length };
  const cat = (k) => per.reduce((s, p) => s + p[k].length, 0), sp = per.reduce((a, p) => ({ checked: a.checked + p.speaker.checked, errors: a.errors + p.speaker.errors.length, unlocatable: a.unlocatable + p.speaker.unlocatable }), { checked: 0, errors: 0, unlocatable: 0 });
  const micro = Object.keys(SEC).reduce((a, s) => ({ tp: a.tp + secs[s].tp, fp: a.fp + secs[s].fp, fn: a.fn + secs[s].fn }), { tp: 0, fp: 0, fn: 0 });
  return { records: per.length, sections: secs, micro_all_sections: { ...micro, ...f1(micro.tp, micro.fp, micro.fn) },
    errors: { omissions: cat('omission'), hallucinations_unsupported_by_source: cat('hallucination'), polarity_errors: cat('polarity'), attribute_errors: cat('attribute'), other_false_positives: cat('false_positive'), speaker_attribution: { ...sp, error_rate: sp.checked ? sp.errors / sp.checked : null } },
    examples: { polarity: per.flatMap((p) => p.polarity.map((x) => `${p.id}:${x}`)).slice(0, 8), omission: per.flatMap((p) => p.omission.map((x) => `${p.id}:${x}`)).slice(0, 8), speaker: per.flatMap((p) => p.speaker.errors.map((x) => `${p.id}:${x}`)).slice(0, 8) }, calibration_points: calibration };
}
function bootF1(per, sec, { iterations = 400, seed = 'nexa-s79-section-ci' } = {}) {
  const rnd = mulberry32(seedFromString(seed + sec)), vals = [], n = per.length;
  const stat = (idx) => { let tp = 0, fp = 0, fn = 0; for (const i of idx) { const s = per[i].sec[sec]; tp += s.tp; fp += s.fp; fn += s.fn; } return f1(tp, fp, fn).f1 ?? 0; };
  for (let it = 0; it < iterations; it++) vals.push(stat(Array.from({ length: n }, () => Math.floor(rnd() * n))));
  vals.sort((a, b) => a - b);
  return { lo: vals[Math.floor(0.025 * iterations)], hi: vals[Math.min(iterations - 1, Math.floor(0.975 * iterations))], iterations };
}

// ---------- multi-speaker structure (diarization) ----------
const sentSplit = (t) => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
export function goldSentenceSpeakers(turns) { const out = []; for (const t of turns) for (const s of sentSplit(t.text)) out.push({ text: s, speaker: t.speaker }); return out; }
export function evaluateDiarization(records, diarize = createFakeAdapters().find((a) => a.component === 'diarization').run) {
  let sents = 0, ok = 0, countOk = 0; const byRole = {}, confusion = {};
  for (const rec of records) {
    const joined = rec.turns.map((t) => t.text).join(' '), gold = goldSentenceSpeakers(rec.turns);
    const pred = diarize({ text: joined }).turns.flatMap((t) => sentSplit(t.text).map((s) => ({ text: s, speaker: t.speaker })));
    if (new Set(pred.map((p) => p.speaker)).size === new Set(rec.turns.map((t) => t.speaker)).size) countOk++;
    if (gold.length !== pred.length) continue;
    gold.forEach((g, i) => { sents++; byRole[g.speaker] = byRole[g.speaker] ?? { n: 0, ok: 0 }; byRole[g.speaker].n++; if (g.speaker === pred[i].speaker) { ok++; byRole[g.speaker].ok++; } else { const c = `${g.speaker}->${pred[i].speaker}`; confusion[c] = (confusion[c] ?? 0) + 1; } });
  }
  return { records: records.length, speaker_count_recovery: countOk / records.length, aligned_sentences: sents, sentence_speaker_accuracy: sents ? ok / sents : null, per_role_recall: Object.fromEntries(Object.entries(byRole).map(([k, v]) => [k, v.ok / v.n])), top_confusions: Object.entries(confusion).sort((a, b) => b[1] - a[1]).slice(0, 6) };
}
