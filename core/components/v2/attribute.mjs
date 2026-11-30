// S8.0 speaker attribution of facts: turn-level speaker of the cited span, subject (patient vs third party) from role cues, and reported-speech frames
// ("ela disse que ..."): the SPEAKER is who uttered it, the SOURCE is who is reported. Offline, SYNTHETIC-tuned heuristics, not clinical.
import { normalizeText } from '../../lib/util.mjs';
import * as L from './lexicon.mjs';
import { cleanNorm } from './extract.mjs';

/** Index of the first turn whose text contains the span (filler-tolerant); -1 when unlocatable. */
export function locateTurn(turns, span) {
  const s = normalizeText(span ?? ''); if (!s) return -1;
  const i = turns.findIndex((t) => normalizeText(t.text).includes(s)); if (i >= 0) return i;
  const c = cleanNorm(span); return c ? turns.findIndex((t) => cleanNorm(t.text).includes(c)) : -1;
}
/**
 * @returns {{speaker:string|null, turn:number, subject:'patient'|'third_party'|'unknown', reported:null|{who:string, verb:string, source_role:'patient'|'physician'|'third_party'}}}
 * Rules: family-term subject => third_party; companion saying ela/ele => the patient is the subject; 'o medico/a medica disse que' => physician is the reported source.
 */
export function attributeSpan(turns, span) {
  const turn = locateTurn(turns, span); if (turn < 0) return { speaker: null, turn, subject: 'unknown', reported: null };
  const speaker = turns[turn].speaker, norm = cleanNorm(span), rep = L.detectReportedSpeech(norm);
  let subject = 'patient', reported = null;
  if (L.FAMILY_RE.test(norm) && !rep) subject = 'third_party';
  if (rep) {
    const physician = /medic|doutor/.test(rep.who), family = L.FAMILY_RE.test(rep.who);
    const pronounIsPatient = /^(?:ela|ele)$/.test(rep.who) && (speaker === 'acompanhante' || speaker === 'enfermeiro' || speaker === 'medico');
    reported = { who: rep.who, verb: rep.verb, source_role: physician ? 'physician' : family ? 'third_party' : pronounIsPatient ? 'patient' : 'third_party' };
    subject = reported.source_role === 'third_party' ? 'third_party' : 'patient';
  }
  return { speaker, turn, subject, reported };
}
