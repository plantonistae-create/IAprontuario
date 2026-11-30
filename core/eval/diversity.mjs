// Template-diversity measurement: how much of a fixture set is the same few sentence skeletons? Pure and deterministic.
// skeleton = sentence with digits, lexicon/vocabulary tokens and number words masked. A template-generated set has few distinct skeletons per sentence; a diverse set has many.
import { normalizeText, mulberry32, seedFromString } from '../lib/util.mjs';
import { DRUG_SET, UNIT_SET, EXAM_SET, ALLERGY_SET } from '../lexicon/pt-br.mjs';

const NUMW = new Set(['zero', 'um', 'uma', 'dois', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa', 'cem', 'cento', 'duzentos', 'quinhentos', 'mil', 'meio']);
/** @param {Iterable<string>} maskVocab extra content words (symptoms, antecedents, brands...) from the generators' catalogs */
export function makeSkeletonizer(maskVocab = []) {
  const extra = new Set([...maskVocab].flatMap((w) => normalizeText(w).split(' ')).filter((w) => w.length > 3));
  return (sentence) => normalizeText(sentence).split(' ').filter(Boolean).map((t) => (/^\d/.test(t) ? 'N' : DRUG_SET.has(t) || UNIT_SET.has(t) || EXAM_SET.has(t) || ALLERGY_SET.has(t) || NUMW.has(t) || extra.has(t) ? 'C' : t)).join(' ');
}
const sentencesOf = (records) => records.flatMap((r) => (r.turns ?? [{ text: r.text }]).flatMap((t) => t.text.split(/(?<=[.!?…—])\s+/).map((s) => s.trim()).filter(Boolean)));
const ngrams = (toks, n) => { const out = []; for (let i = 0; i + n <= toks.length; i++) out.push(toks.slice(i, i + n).join(' ')); return out; };

/** Deterministic seeded sample (without replacement) of k records so that sets of different size can be compared at equal size. */
export function sampleRecords(records, k, seed = 'nexa-s79-diversity-sample') {
  const rnd = mulberry32(seedFromString(seed)), a = records.map((r, i) => [rnd(), i]).sort((x, y) => x[0] - y[0]).slice(0, k).map((x) => x[1]).sort((x, y) => x - y);
  return a.map((i) => records[i]);
}
/** @returns metrics on the whole set (size-dependent ones are labelled; use equalSize() to compare sets). */
export function diversityMetrics(records, { maskVocab = [] } = {}) {
  const skel = makeSkeletonizer(maskVocab), sents = sentencesOf(records), sk = sents.map(skel);
  const words = sents.flatMap((s) => normalizeText(s).split(' ').filter(Boolean));
  const distinct = (n) => { const g = ngrams(words, n); return g.length ? new Set(g).size / g.length : 0; };
  const skToks = sk.flatMap((s) => s.split(' '));
  const skDistinct = (n) => { const g = ngrams(skToks, n); return g.length ? new Set(g).size / g.length : 0; };
  const speakers = records.map((r) => new Set((r.turns ?? []).map((t) => t.speaker)).size);
  return { records: records.length, sentences: sents.length, distinct_sentences: new Set(sents.map(normalizeText)).size, distinct_sentence_ratio: new Set(sents.map(normalizeText)).size / sents.length,
    distinct_skeletons: new Set(sk).size, skeleton_ratio: new Set(sk).size / sk.length, skeletons_per_record: new Set(sk).size / records.length, vocab_size: new Set(words).size,
    distinct_1: distinct(1), distinct_2: distinct(2), distinct_3: distinct(3), distinct_4: distinct(4), skeleton_distinct_4: skDistinct(4),
    speaker_count_histogram: speakers.reduce((h, n) => ({ ...h, [n]: (h[n] ?? 0) + 1 }), {}), avg_turns: records.reduce((s, r) => s + (r.turns?.length ?? 0), 0) / records.length };
}
/** Compare a template set with a diverse set at EQUAL record count (the smaller size). */
export function compareDiversity(template, diverse, opts = {}) {
  const k = Math.min(template.length, diverse.length), a = diversityMetrics(sampleRecords(template, k), opts), b = diversityMetrics(sampleRecords(diverse, k), opts);
  const ratio = (x, y) => (x ? y / x : null);
  return { equal_size_records: k, template: a, diverse: b, gain: { distinct_skeletons: ratio(a.distinct_skeletons, b.distinct_skeletons), skeletons_per_record: ratio(a.skeletons_per_record, b.skeletons_per_record), vocab_size: ratio(a.vocab_size, b.vocab_size), skeleton_distinct_4: ratio(a.skeleton_distinct_4, b.skeleton_distinct_4) } };
}
