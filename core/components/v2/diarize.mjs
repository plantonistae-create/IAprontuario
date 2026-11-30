// S8.0 cue-based diarization-from-text baseline (NOT acoustic diarization): assigns medico / paciente / acompanhante / enfermeiro to each sentence of an unsegmented transcript
// using role cues (questions, prescribing/requesting phrases, first-person vs third-person-about-the-patient, triage prefixes, chart readings, backchannels, interruption continuations).
// SYNTHETIC-TUNED heuristics. Output = {turns:[{speaker,text}]} (one turn per sentence/fragment) and `confidence` per turn for abstention.
import * as L from './lexicon.mjs';
import { cleanNorm, findMentions } from './extract.mjs';

const BACK = /^(?:hum|certo|aham|sei|isso|entendi|ok|anotado)\b/;
const MED_RE = /^(?:bom dia|boa tarde|pois nao|vamos|vou (?:aferir|examinar|pedir|prescrever|passar|receitar)|examinando|pode sentar|ja vamos|qualquer piora|retorno em|volte|nao precisa de|me conta|me conte|certo obrigado|anotado|ok vi aqui|peco|solicito|receito|quero que|fica com)\b|\b(?:vou prescrever|vou passar|vamos comecar|vou pedir|vou aferir|vamos fazer|retorno em|volte em|nao precisa de)\b|\b(?:aqui no cartao consta|pelo que esta anotado)\b/;
const NURSE_RE = /^(?:triagem|na triagem|aferi agora)\b|\b(?:na ficha consta|pelo cadastro)\b/;
const VITALS_RE = /\b(?:pressao|pa|fc|pulso|temperatura|saturacao|saturando|batimentos)\b/;
const COMP_RE = /\b(?:vim junto|eu que trouxe|eu acompanho)\b|\b(?:ela|ele) (?:tem|toma|usa|esta|e|trata|sofre)\b|\ba queixa e\b|\btodo dia (?:ela|ele)\b|\bfaz \S+ que (?:ela|ele)\b|\bacho que ele tomou\b/;
const FIRST_RE = /\b(?:tenho|tomo|uso|sou|estou|to|parei|eu nao|nunca tive|nego|me da|meu|minha|obrigad[oa] doutor|doutor|certo doutor|entendi obrigad)\b|^(?:e |estou|faz|ja tem|ha |nada|nenhum|remedio)/;

const splitPieces = (text) => text.split(/(?<=[.!?])\s+/).flatMap((p) => { const m = p.match(/^(.*?—)\s+(\S.*)$/); return m ? [m[1], m[2]] : [p]; }).map((p) => p.trim()).filter(Boolean);
export function diarize2({ text }) {
  const pieces = splitPieces(text).map((raw) => ({ raw, norm: cleanNorm(raw), q: /\?\s*$/.test(raw), cont: /^…/.test(raw), cut: /—\s*$/.test(raw) }));
  const sym = (n) => L.SYMPTOM_INDEX.some(([v]) => ` ${n} `.includes(` ${v} `));
  const firstComplaint = pieces.findIndex((p) => !p.q && sym(p.norm));
  const nurse = pieces.some((p) => NURSE_RE.test(p.norm));
  const compCount = pieces.filter((p) => COMP_RE.test(p.norm) && !MED_RE.test(p.norm) && !p.q).length, historianComp = compCount >= 2, compOpen = pieces.some((p) => /\b(?:vim junto|eu que trouxe|eu acompanho)\b/.test(p.norm));
  const hist = historianComp ? 'acompanhante' : 'paciente', out = []; let lastCut = null;
  pieces.forEach((p, i) => {
    const prev = out.at(-1)?.speaker ?? null; let sp, c = 0.9;
    const vit = VITALS_RE.test(p.norm) && /\d|\b(?:cento|noventa|oitenta|setenta|sessenta|cinquenta|quarenta|trinta|vinte|dez|onze|doze|treze|quinze|dezoito)\b/.test(p.norm) && !/\balerg|tomo|tenho/.test(p.norm);
    if (!p.norm || /^fala sobreposta$/.test(p.norm)) { sp = prev ?? 'medico'; c = 0.5; }
    else if (i > 0 && compOpen && /^(?:bom dia|boa tarde)\b/.test(p.norm) && out.length <= 3) sp = 'acompanhante';
    else if (/^visse$/.test(p.norm)) sp = prev ?? hist;
    else if (p.cont && lastCut) sp = lastCut;
    else if (BACK.test(p.norm) && p.norm.split(' ').length <= 3) { sp = prev && prev !== 'medico' ? 'medico' : hist; c = 0.6; }
    else if (NURSE_RE.test(p.norm)) sp = 'enfermeiro';
    else if (vit && (firstComplaint < 0 || i < firstComplaint) && !/\b(?:vou aferir|examinando)\b/.test(p.norm) && out.every((o) => o.speaker !== 'medico' || true)) sp = 'enfermeiro';
    else if (p.q || MED_RE.test(p.norm) || (vit && !L.FAMILY_RE.test(p.norm))) sp = 'medico';
    else if (/\b(?:vim junto|eu que trouxe|eu acompanho)\b/.test(p.norm)) sp = 'acompanhante';
    else if (COMP_RE.test(p.norm) && !/\b(?:tenho|tomo|sou)\b/.test(p.norm)) sp = 'acompanhante';
    else if (FIRST_RE.test(p.norm)) sp = /\b(?:acho que sou|sou alergic\w+ a|obrigad[oa] doutor)\b/.test(p.norm) ? 'paciente' : hist; else { sp = prev === 'medico' || !prev ? hist : prev; c = 0.55; }
    if (historianComp && sp === 'paciente' && !/\b(?:acho que sou|obrigad[oa]|certo doutor)\b/.test(p.norm)) { sp = 'acompanhante'; c = 0.6; }
    if (prev === null && /^(?:bom dia|boa tarde)/.test(p.norm) && !p.q && /\b(?:vim|trouxe|acompanho)\b/.test(p.norm)) sp = 'acompanhante';
    lastCut = p.cut ? sp : (p.cont ? null : lastCut);
    out.push({ speaker: sp, text: p.raw, confidence: c });
  });
  return { turns: out.map(({ speaker, text }) => ({ speaker, text })), confidences: out.map((o) => o.confidence) };
}
export { findMentions };
