// pt-BR PII detection. CONSERVATIVE HEURISTIC: regex + context rules. A scan is a defence-in-depth gate, NEVER proof of de-identification.
import { DRUGS, EXAMS, UNITS, NAME_ALLOWLIST_EXTRA, CONNECTORS } from '../lexicon/pt-br.mjs';
import { normalizeText } from '../lib/util.mjs';

export const PII_TYPES = ['CPF', 'CNPJ', 'RG', 'TELEFONE', 'EMAIL', 'CEP', 'NOME', 'DATA_NASCIMENTO', 'PRONTUARIO'];
const ALLOW = new Set([...DRUGS, ...EXAMS, ...UNITS, ...NAME_ALLOWLIST_EXTRA]);

function cpfChecksumOk(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const c = ((s * 10) % 11) % 10; if (c !== +d[n]) return false; }
  return true;
}

const RX = [
  ['CNPJ', /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\bCNPJ\s*:?\s*\d{14}\b/gi],
  ['CPF', /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\bCPF\s*:?\s*\d{11}\b/gi],
  ['RG', /\b(?:RG|identidade)\s*(?:n[º°o.]?\s*)?[:#]?\s*\d{1,2}\.?\d{3}\.?\d{3}-?[\dxX]\b/gi],
  ['EMAIL', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['CEP', /\b\d{5}-\d{3}\b|\bCEP\s*:?\s*\d{8}\b/gi],
  ['DATA_NASCIMENTO', /\b(?:nasc(?:ido|ida|imento)?|data\s+de\s+nascimento|d\.?n\.?)\s*(?:em|:)?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/gi],
  ['DATA_NASCIMENTO', /\bnasc\p{L}*\s+(?:em\s+)?(?:dia\s+)?\d{1,2}\s+de\s+\p{L}+\s+de\s+\d{4}/giu],
  ['PRONTUARIO', /\b(?:prontu[aá]rio|matr[ií]cula|registro|ficha)\s*(?:n[º°o.]?\s*)?[:#]?\s*\d{4,}\b/gi],
  ['TELEFONE', /(?:\+55\s?)?\(\d{2}\)\s?9?\d{4}-?\d{4}\b|\+55\s?\d{2}\s?9?\d{4}-?\d{4}\b|\b\d{2}\s9\d{4}-?\d{4}\b|\b9?\d{4}-\d{4}\b/g],
];
const BARE11 = /\b\d{11}\b/g;
const TITLE_NAME = /\b(?:Sr|Sra|Srta|Dr|Dra)\.?\s+[A-ZÀ-Ý][\p{L}'’-]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\p{L}'’-]+)*/gu;
const INTRO_NAME = /(?:[Mm]eu nome é|[Mm]e chamo|[Cc]hamad[oa]|[Nn]ome do paciente|[Pp]aciente|[Ss]enhor|[Ss]enhora|[Dd]ona|[Ss]eu)\s*:?\s+([A-ZÀ-Ý][\p{L}'’-]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\p{L}'’-]+)*)/gu;

const isCap = (w) => /^[A-ZÀ-Ý]/.test(w);
const allowed = (w) => ALLOW.has(normalizeText(w)) || (w.length <= 4 && w === w.toUpperCase());

/** Heuristic: runs of >=2 capitalized words in mid-sentence, excluding drug/exam/unit/acronym terms. */
function nameRuns(text) {
  const out = [], re = /[\p{L}][\p{L}'’-]*/gu; let m, prevEnd = 0, run = [], pending = [];
  const flush = () => { if (run.length >= 2) out.push({ start: run[0].start, end: run.at(-1).end }); run = []; pending = []; };
  while ((m = re.exec(text))) {
    const w = m[0], gap = text.slice(prevEnd, m.index);
    const tok = { start: m.index, end: m.index + w.length };
    if (run.length && !/^\s+$/.test(gap)) flush();
    if (isCap(w) && !allowed(w)) { run.push(...pending, tok); pending = []; }
    else if (run.length && CONNECTORS.has(w) && /^\s+$/.test(gap)) pending.push(tok);
    else flush();
    prevEnd = tok.end;
  }
  flush();
  return out;
}

/** @param {string} text @returns {{type:string,start:number,end:number}[]} sorted findings (offsets only; matched text is not returned). */
export function detectPII(text) {
  const found = [];
  const add = (type, start, end) => found.push({ type, start, end });
  const covered = [];
  for (const [type, re] of RX) { re.lastIndex = 0; for (const m of text.matchAll(re)) { add(type, m.index, m.index + m[0].length); covered.push([m.index, m.index + m[0].length]); } }
  for (const m of text.matchAll(BARE11)) {
    if (covered.some(([a, b]) => m.index >= a && m.index < b)) continue;
    if (cpfChecksumOk(m[0])) add('CPF', m.index, m.index + 11); else if (m[0][2] === '9') add('TELEFONE', m.index, m.index + 11);
  }
  for (const m of text.matchAll(TITLE_NAME)) if (!allowed(m[0].split(/\s+/)[1] ?? '')) add('NOME', m.index, m.index + m[0].length);
  for (const m of text.matchAll(INTRO_NAME)) { const first = m[1].split(/\s+/)[0]; if (!allowed(first)) add('NOME', m.index + m[0].length - m[1].length, m.index + m[0].length); }
  for (const r of nameRuns(text)) add('NOME', r.start, r.end);
  const seen = new Set();
  return found.filter((f) => { const k = `${f.type}:${f.start}:${f.end}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.start - b.start || a.type.localeCompare(b.type));
}
export const hasPII = (text) => detectPII(text).length > 0;
export function redact(text) {
  let out = '', pos = 0;
  for (const f of detectPII(text)) { if (f.start < pos) continue; out += text.slice(pos, f.start) + `[${f.type}]`; pos = f.end; }
  return out + text.slice(pos);
}

function* strings(v, path) {
  if (typeof v === 'string') yield [path, v];
  else if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* strings(x, `${path}[${i}]`);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) yield* strings(x, path ? `${path}.${k}` : k);
}
/** Scan the free-text surfaces of a record (text, turns, labels). Returns [{path,type}] — never the matched text. */
export function scanRecord(record) {
  const out = [];
  for (const root of ['text', 'turns', 'labels']) for (const [path, s] of strings(record[root], root)) for (const f of detectPII(s)) out.push({ path, type: f.type });
  return out;
}
