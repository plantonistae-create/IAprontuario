// Fidelity checks: omission / hallucination / unsupported-fact / polarity (negation) errors for extracted facts.
// An extracted fact must be SUPPORTED by the source text: its `support` snippet must occur in the source and contain the fact's value tokens.
import { normalizeText } from '../lib/util.mjs';

/** @param {{support?:string, nome?:string, substancia?:string, dose?:string|null, unidade?:string|null}} fact @param {string} source */
export function isSupported(fact, source) {
  if (typeof fact?.support !== 'string' || !fact.support.trim()) return false;
  const src = normalizeText(source), sup = normalizeText(fact.support);
  if (!sup || !src.includes(sup)) return false;
  return [fact.nome, fact.substancia, fact.dose, fact.unidade].filter((v) => typeof v === 'string' && v && v !== 'qualquer').every((v) => sup.includes(normalizeText(v)));
}

/**
 * @template T
 * @param {{truth:T[], extracted:T[], key:(x:T)=>string, polarityKey?:(x:T)=>string, status?:(x:T)=>string, source?:string}} p
 * @returns {{tp:number, omissions:string[], hallucinations:string[], unsupported:string[], polarity_errors:string[], precision:number|null, recall:number|null, f1:number|null}}
 */
export function compareFacts({ truth, extracted, key, polarityKey, status, source }) {
  const tk = new Map(truth.map((t) => [key(t), t])), ek = new Map(extracted.map((e) => [key(e), e]));
  const polarity = [];
  if (polarityKey && status) {
    const tp = new Map(truth.map((t) => [polarityKey(t), status(t)]));
    for (const e of extracted) if (tp.has(polarityKey(e)) && tp.get(polarityKey(e)) !== status(e)) polarity.push(polarityKey(e));
  }
  const pol = new Set(polarity);
  const omissions = [...tk.keys()].filter((k) => !ek.has(k)).sort(), hallucinations = [...ek.keys()].filter((k) => !tk.has(k)).sort();
  const tp = [...tk.keys()].filter((k) => ek.has(k)).length;
  const unsupported = source === undefined ? [] : extracted.filter((e) => !isSupported(e, source)).map(key).sort();
  const precision = ek.size ? tp / ek.size : null, recall = tk.size ? tp / tk.size : null;
  const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : (precision === null || recall === null ? null : 0);
  return { tp, omissions, hallucinations, unsupported, polarity_errors: [...pol].sort(), precision, recall, f1 };
}
export const medKey = (m) => `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`;
export const allergyKey = (a) => `${a.substancia}|${a.status}`;
