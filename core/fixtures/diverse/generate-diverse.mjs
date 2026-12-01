// Seeded generator of ORIGINAL, fully fictitious, DIVERSE pt-BR consultations (S7.9). No real person, name or identifier.
// Compared with the 48 template fixtures of S7.8 it varies: specialty, speaker set (2-4 speakers incl. companion and nurse), turn order, phrasing (many alternatives per slot),
// interruptions/overlaps, disfluencies, regional wording, brand vs generic names, dose/frequency formats, negation/hedging, in-utterance corrections, numbers spoken as words,
// and ASR-style noisy variants (homophones, dropped words, digit confusions). SYNTHETIC ONLY. Not clinical.
// Outputs: records (strict capture-record schema, same as the template fixtures) + gold sidecar (speaker-attributed facts, polarity, noisy turns).
// Run: node core/fixtures/diverse/generate-diverse.mjs [--write]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mulberry32, seedFromString, toJsonl, sha256, normalizeText } from '../../lib/util.mjs';
import * as C from './catalog.mjs';

export const DIVERSE_GENERATOR_VERSION = 'nexa-core-diverse-generator-1.0.0';
export const DIVERSE_SEED = 'nexa-s79-diverse';
export const DIVERSE_COUNT = 320;
export const NEAR_DUP_COUNT = 10;

// ---------- number words (pt-BR, 0..999) ----------
const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const T = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const H = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
export function words(n, fem = false) {
  if (n === 1000) return 'mil';
  if (n < 20) return fem && n === 1 ? 'uma' : fem && n === 2 ? 'duas' : U[n];
  if (n < 100) return T[Math.floor(n / 10)] + (n % 10 ? ' e ' + words(n % 10, fem) : '');
  if (n === 100) return 'cem';
  return H[Math.floor(n / 100)] + (n % 100 ? ' e ' + words(n % 100, fem) : '');
}
const dec = (s) => (s.includes(',') ? s.split(',').map(Number) : null);
export function doseWords(s) {
  if (/^\d+$/.test(s)) return words(+s);
  const d = dec(s); if (!d) return null;
  if (d[0] === 0 && d[1] === 5) return 'meio';
  if (d[1] === 5) return `${words(d[0])} e meio`;
  return null;
}
const UNIT_WORDS = { mg: ['miligramas', 'miligrama'], mcg: ['microgramas', 'micrograma'], g: ['gramas', 'grama'] };
const DUR_UNITS = [['dia', 'dias', false, 1, 14], ['semana', 'semanas', true, 1, 6], ['mes', 'meses', false, 2, 11], ['ano', 'anos', false, 1, 5]];
const UNIT_SPOKEN = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'], ano: ['ano', 'anos'] };

export function generateDiverse(seed = DIVERSE_SEED, count = DIVERSE_COUNT, nearDups = NEAR_DUP_COUNT) {
  const rnd = mulberry32(seedFromString(seed));
  const pick = (a) => a[Math.floor(rnd() * a.length)], int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1)), chance = (p) => rnd() < p;
  const shuffle = (a) => a.map((x) => [rnd(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const sample = (a, n) => shuffle(a).slice(0, n);
  const base = count - nearDups, records = [], golds = [];
  let group = 0, remaining = 0, profile = null;

  for (let i = 0; i < base; i++) {
    if (remaining === 0) { group++; remaining = chance(0.18) ? 2 : chance(0.04) ? 3 : 1; profile = makeProfile(); }
    remaining--;
    const { record, gold } = makeEncounter(i, group, profile);
    records.push(record); golds.push(gold);
  }
  // near-duplicate injection: accidental re-ingestion of an existing consultation under a different group/owner (tiny textual drift)
  const srcIdx = sample([...records.keys()], nearDups);
  srcIdx.forEach((si, k) => {
    const id = base + k, src = records[si], g = JSON.parse(JSON.stringify(golds[si]));
    const swap = (t) => t.replace(/\bHum\./, 'Aham.').replace(/\bCerto\./, 'Entendi.').replace(/\bé\.\.\. /, '').replace(/\bné, /, '');
    const turns = src.turns.map((t) => ({ speaker: t.speaker, text: swap(t.text) }));
    if (turns.every((t, k) => t.text === src.turns[k].text)) turns[turns.length - 1].text += ' Tá.';
    const sid = String(id + 1).padStart(4, '0');
    const rec = { ...JSON.parse(JSON.stringify(src)), record_id: `div-${sid}`, owner: `own-div-g${String(++group).padStart(3, '0')}`, encounter: `enc-div-${sid}`, group_id: `grp-div-${String(group).padStart(3, '0')}`, turns, text: turns.map((t) => t.text).join(' '), created_at: new Date(Date.UTC(2026, 0, 1) + id * 86400000).toISOString() };
    g.record_id = rec.record_id; g.near_dup_of = src.record_id; g.noisy = { low: g.noisy.low.map((t) => ({ ...t, text: swap(t.text) })), high: g.noisy.high.map((t) => ({ ...t, text: swap(t.text) })) };
    records.push(rec); golds.push(g);
  });
  return { records, gold: golds };

  // ================= profile (one synthetic "patient" per group) =================
  function makeProfile() {
    const spec = pick(C.SPECIALTIES), sex = chance(0.5) ? 'f' : 'm';
    const antePool = C.SPEC_ANTE[spec], ante = sample(antePool, chance(0.25) ? 0 : int(1, Math.min(3, antePool.length)));
    const medPool = C.MEDS.filter((m) => m.spec.includes(spec)), nm = chance(0.15) ? 0 : int(1, 3);
    const meds = sample(medPool.length ? medPool : C.MEDS, nm).map((m) => ({ m, dose: pick(m.doses), freq: pick(['uma vez ao dia', 'duas vezes ao dia', 'pela manha', 'a noite', 'tres vezes ao dia', 'de 12 em 12 horas']) }));
    const allergyMode = pick(['present', 'present', 'none', 'none', 'specific_neg', 'hedged']);
    const allergens = sample([...C.ALLERGENS_DRUG, ...C.ALLERGENS_OTHER.map((g) => ({ g, brands: [] }))], 2);
    const dist = pick(C.MEDS.filter((m) => !meds.some((x) => x.m.g === m.g)));
    const cfg = spec === 'pediatria' ? pick(['3c', '3c', '4']) : spec === 'geriatria' ? pick(['2', '3c', '3c', '4', '3n']) : pick(['2', '2', '2', '3c', '3n', '4']);
    return { spec, sex, ante, meds, allergyMode, allergens, dist, cfg, dialect: pick(C.DIALECTS), historianCompanion: spec === 'pediatria' ? chance(0.9) : spec === 'geriatria' ? chance(0.5) : chance(0.2) };
  }

  // ================= one encounter =================
  function makeEncounter(i, groupN, P) {
    const turns = [], facts = [], feat = { correction: 0, hedge: 0, negation: 0, brand: 0, words_numbers: 0, third_person: 0, disfluency: 0, interruption: 0, overlap: 0, dose_format: new Set() };
    const hasComp = P.cfg === '3c' || P.cfg === '4', hasNurse = P.cfg === '3n' || P.cfg === '4';
    const H = hasComp && P.historianCompanion ? 'acompanhante' : 'paciente', third = H === 'acompanhante';
    const pron = P.sex === 'f' ? 'Ela' : 'Ele', alerg = P.sex === 'f' ? 'alérgica' : 'alérgico';
    const say = (speaker, text, fs = []) => { turns.push({ speaker, text }); for (const f of fs) facts.push({ ...f, speaker, turn: turns.length - 1 }); };
    const F = (section, key, polarity = 'affirmed', subject = 'patient') => ({ section, key, polarity, subject });
    const labels = { queixa_principal: '', hda: '', antecedentes: [], medicacoes: [], nao_usa: [], prescricao: [], alergias: [], exame_fisico: [], exames_solicitados: [] };
    const brandName = (obj) => (obj.brands.length && chance(0.4) ? (feat.brand++, pick(obj.brands)) : obj.g);

    // ----- renderers -----
    const renderDose = (dose, u, { rx = false, allowOdd = true } = {}) => {
      const r = rnd(), uw = UNIT_WORDS[u];
      if (allowOdd && !rx && r < 0.07 && u === 'mg' && P.cfg) { feat.dose_format.add('unknown'); return { text: pick(['não lembro a dose', 'não sei a dose, é um comprimido só']), dose: null, unidade: null }; }
      if (allowOdd && !rx && r < 0.14 && u === 'mg') { feat.dose_format.add('half'); return { text: pick(['meio comprimido', 'metade do comprimido']), dose: '0,5', unidade: 'comprimido' }; }
      if (r < 0.34 && doseWords(dose) && uw) { feat.dose_format.add('words'); feat.words_numbers++; return { text: `${doseWords(dose)} ${uw[dose === '1' ? 1 : 0]}`, dose, unidade: u }; }
      if (r < 0.5 && !rx) { feat.dose_format.add('comprimido_de'); return { text: `um comprimido de ${dose} ${u}`, dose, unidade: u }; }
      if (r < 0.62 && uw) { feat.dose_format.add('unit_spelled'); return { text: `${dose} ${uw[0]}`, dose, unidade: u }; }
      feat.dose_format.add('digits'); return { text: `${dose} ${u}`, dose, unidade: u };
    };
    const freqText = (canon) => pick(C.FREQ_SPOKEN[canon] ?? [canon]);
    const wrongDose = (m, dose) => pick(m.doses.filter((d) => d !== dose).concat(m.doses.length === 1 ? ['5'] : []));
    const durText = (n, unit, correction) => {
      const [sing, plur, fem] = DUR_UNITS.find((x) => x[0] === unit), us = UNIT_SPOKEN[unit];
      const one = (nn) => (nn === 1 ? `${words(1, fem)} ${us[0]}` : `${pick([String(nn), words(nn, fem)])} ${us[1]}`);
      let t = one(n); if (/[a-z]/.test(t.split(' ')[0])) feat.words_numbers++;
      if (correction) { t = `${one(correction.wrong)}, não, espera, ${one(n)}`; feat.correction++; }
      return chance(0.2) && n > 1 ? `uns ${t}` : t;
    };

    // ----- opening -----
    say('medico', pick(['Bom dia. O que traz o senhor hoje?', 'Boa tarde. Como posso ajudar?', 'Bom dia, pode contar o que está sentindo.', 'Pois não, qual é o problema?', 'Boa tarde, em que posso ajudar?', 'Vamos começar. Me conta o que houve.', ...C.SMALLTALK_DOC.map((s) => s + ' O que a senhora tem sentido?')]));
    if (hasComp && chance(0.6)) say('acompanhante', pick(['Bom dia, doutor. Vim junto pra ajudar.', 'Bom dia. Eu que trouxe.', 'Boa tarde, eu acompanho.']));

    // ----- nurse triage (vitals) -----
    const pas = int(9, 19) * 10, pad = int(6, 11) * 10, fc = int(52, 124), tint = int(358, 395), sat = int(90, 99), temp = `${Math.floor(tint / 10)},${tint % 10}`;
    const vit = { pa: `pa ${pas}/${pad}`, fc: `fc ${fc}`, temperatura: `temperatura ${temp}`, saturacao: `saturacao ${sat}` };
    const vitalSentences = (subset, who) => {
      const out = [];
      if (subset.includes('pa')) {
        let t;
        const a = pick([0, 1, 2, 3, 4]);
        if (a === 0) t = `Pressão ${pas} por ${pad}`; else if (a === 1) t = `PA ${pas} x ${pad}`; else if (a === 2) t = `Pressão arterial ${pas} por ${pad}`;
        else if (a === 3) { t = `Pressão ${words(pas)} por ${words(pad)}`; feat.words_numbers++; } else t = `Pressão tá ${pas / 10} por ${pad / 10}`;
        if (chance(0.08)) { t = `Pressão ${pas - 10} por ${pad}, não, ${pas} por ${pad}`; feat.correction++; }
        out.push([t, 'pa']);
      }
      if (subset.includes('fc')) { const a = pick([0, 1, 2, 3]); out.push([a === 0 ? `frequência cardíaca ${fc} batimentos por minuto` : a === 1 ? `FC ${fc}` : a === 2 ? `pulso ${fc}` : `${words(fc)} batimentos por minuto`, 'fc']); if (a === 3) feat.words_numbers++; }
      if (subset.includes('temperatura')) { const a = pick([0, 1, 2, 3]); out.push([a === 0 ? `temperatura ${temp}` : a === 1 ? `temperatura ${Math.floor(tint / 10)} e ${tint % 10}` : a === 2 ? `temperatura ${words(Math.floor(tint / 10))} e ${words(tint % 10)}` : `temperatura de ${temp} graus`, 'temperatura']); if (a === 2) feat.words_numbers++; }
      if (subset.includes('saturacao')) { const a = pick([0, 1, 2]); out.push([a === 0 ? `saturação ${sat}%` : a === 1 ? `saturando ${sat}` : `saturação de ${words(sat)} por cento`, 'saturacao']); }
      return out.map(([t, k]) => [t, F('exame_fisico', vit[k])]);
    };
    const vitalsBy = hasNurse && chance(0.8) ? 'enfermeiro' : 'medico';
    const vsub = ['pa', ...(chance(0.85) ? ['fc'] : []), ...(chance(0.7) ? ['temperatura'] : []), ...(chance(0.45) ? ['saturacao'] : [])];
    const vs = vitalSentences(vsub, vitalsBy);
    if (vitalsBy === 'enfermeiro') {
      say('enfermeiro', pick(['Triagem: ', 'Na triagem: ', 'Aferi agora: ', '']) + vs.map(([t]) => t).join(', ') + '.', vs.map(([, f]) => f));
      if (chance(0.5)) say('medico', pick(['Certo, obrigado.', 'Anotado.', 'Ok, vi aqui.']));
    }

    // ----- blocks -----
    const complaintBlock = () => {
      const comp = pick(C.COMPLAINTS.filter((c) => c.spec.includes(P.spec)).concat(C.COMPLAINTS.filter((c) => c.spec.includes('clinica_geral'))).slice(0, 30));
      const [unit, , , lo, hi] = pick(DUR_UNITS), n = int(lo, hi), corr = chance(0.1) && n > 1 ? { wrong: n + int(1, 2) } : null;
      const d = durText(n, unit, corr), s = pick(comp.spoken);
      const temps1 = ['Estou com {s} há {d}.', 'Faz {d} que eu estou com {s}.', 'Começou {s} faz {d}, doutor.', 'Estou com {s} faz {d}.', 'É {s}, começou há {d} atrás.', 'Já tem {d} que tenho {s}.', 'Doutor, {s}, isso faz {d}.', 'Há {d} venho sentindo {s}.', 'Doutor, é {s}. Faz {d}.'];
      const temps3 = ['{p} está com {s} há {d}.', 'Faz {d} que {p2} está com {s}.', 'Começou {s} faz {d}.', 'A queixa é {s}, há {d}.'];
      const tpl = (third ? pick(temps3) : pick(temps1)).replace('{s}', s).replace('{d}', d.replace(/^uns /, chance(0.5) ? 'uns ' : '')).replace('{p2}', pron.toLowerCase()).replace('{p}', pron);
      if (third) feat.third_person++;
      const sing = DUR_UNITS.find((x) => x[0] === unit), unitGold = n === 1 ? sing[0] : sing[1];
      labels.queixa_principal = comp.canon; labels.hda = `${comp.canon} ha ${n} ${unitGold}`;
      say(pick(['medico', 'medico']), pick(['E desde quando?', 'Quando começou isso?', 'Me conte mais sobre isso.', 'E como foi que começou?']));
      let t = tpl;
      if (chance(0.4)) { t += pick([' Não tenho febre.', ' Febre não teve.', ' Sem febre, graças a Deus.', ' Não teve vômito.']); feat.negation++; }
      say(H, t, [F('queixa_principal', comp.canon), F('hda', labels.hda)]);
      if (chance(0.3)) say('medico', pick(C.NOISE_SENTENCES.map(() => 'E piora com alguma coisa?')));
      if (chance(0.3)) say(H, pick(C.NOISE_SENTENCES));
    };
    const antBlock = () => {
      say('medico', pick(['Tem alguma doença de base?', 'Algum problema de saúde que o senhor já saiba?', 'Doenças anteriores? Pressão, diabetes?', 'E doenças crônicas, tem alguma?']));
      const parts = [], pf = [];
      const n = int(2, 20);
      for (const canon of P.ante) {
        const a = C.ANTECEDENTES.find((x) => x.canon === canon); labels.antecedentes.push(canon);
        parts.push((third ? pick(a.third.concat(a.pos)) : pick(a.pos)).replace('{n}', String(n))); pf.push(F('antecedentes', canon));
      }
      if (!P.ante.length) { parts.push(pick(['Nada, nenhuma doença.', 'Não tenho nenhuma doença de base.', 'Nunca tive nada.'])); pf.push(F('antecedentes', 'nenhum', 'negated')); feat.negation++; }
      else if (chance(0.5)) { const neg = pick(C.ANTECEDENTES.filter((a) => !P.ante.includes(a.canon))); parts.push(pick(neg.neg)); pf.push(F('antecedentes', neg.canon, 'negated')); feat.negation++; }
      if (chance(0.1)) { const h = pick(C.ANTECEDENTES.filter((a) => !P.ante.includes(a.canon) && a.canon !== 'asma')); parts.push(`Acho que ${pron === 'Ela' && third ? 'ela' : third ? 'ele' : 'eu'} ${third ? 'tem' : 'tenho'} ${h.canon === 'dislipidemia' ? 'colesterol alto' : h.canon}, mas não sei dizer.`); pf.push(F('antecedentes', h.canon, 'hedged')); feat.hedge++; }
      const s = shuffle(parts.map((p, k) => [p, pf[k]]));
      // split in one or two turns
      if (s.length > 1 && chance(0.4)) { say(H, s[0][0], [s[0][1]]); say('medico', pick(C.BACKCHANNEL)); say(H, s.slice(1).map((x) => x[0]).join(' '), s.slice(1).map((x) => x[1])); }
      else say(H, s.map((x) => x[0]).join(' '), s.map((x) => x[1]));
      if (chance(0.25)) say(H, pick(C.FAMILY_NOISE));
    };
    const medBlock = () => {
      say('medico', pick(['Usa algum medicamento?', 'Quais remédios o senhor toma?', 'Está tomando alguma medicação?', 'Toma algum remédio de uso contínuo?', 'Medicações em uso?']));
      if (!P.meds.length) { say(H, pick(['Nenhum remédio.', 'Não tomo nada.', 'Remédio, não, nenhum.']), [F('medicacoes', 'nenhum', 'negated')]); feat.negation++; }
      for (const pm of P.meds) {
        const { m, dose, freq } = pm, name = brandName(m);
        let dtext, gd = dose, gu = m.u;
        const corr = chance(0.15) && m.doses.length > 1;
        const d = renderDose(dose, m.u); dtext = d.text; gd = d.dose; gu = d.unidade;
        if (corr && d.dose) { dtext = `${renderDose(wrongDose(m, dose), m.u, { allowOdd: false }).text}, não, espera, ${dtext}`; feat.correction++; }
        const f = freqText(freq), who = hasNurse && chance(0.12) ? 'enfermeiro' : chance(0.1) ? 'medico' : H, third3 = who !== 'paciente';
        let t;
        if (who === 'enfermeiro') t = pick([`Na ficha consta ${name} ${dtext}, ${f}.`, `Pelo cadastro, ${name} ${dtext} ${f}.`]);
        else if (who === 'medico') t = pick([`Aqui no cartão consta ${name} ${dtext}, ${f}.`, `Pelo que está anotado, ${name} ${dtext}, ${f}.`]);
        else if (third3) { feat.third_person++; t = pick([`${pron} toma ${name} ${dtext}, ${f}.`, `${pron} usa ${name}, ${dtext}, ${f}.`, `Todo dia ${pron === 'Ela' ? 'ela' : 'ele'} toma ${name} ${dtext}, ${f}.`]); }
        else t = pick([`Tomo ${name} ${dtext}, ${f}.`, `Uso ${name}, ${dtext}, ${f}.`, `${name} de ${dtext}, ${f}.`, `Tô tomando ${name}, ${dtext} ${f}.`, `Tomo ${f} o ${name}, ${dtext}.`, `Tomo ${name} ${dtext}, ${f}, já faz tempo.`]);
        labels.medicacoes.push({ nome: m.g, dose: gd, unidade: gu, frequencia: freq });
        say(who, t, [F('medicacoes', `${m.g}|${gd ?? ''}|${gu ?? ''}`)]);
        if (chance(0.2)) say(who === 'medico' ? H : 'medico', pick(C.BACKCHANNEL));
      }
      // distractors
      const dr = rnd();
      if (dr < 0.28) { const dd = renderDose(pick(P.dist.doses), P.dist.u, { rx: true }).text; say('paciente', pick([`Minha mãe usa ${P.dist.g} ${dd}, mas eu não tomo.`, `Meu marido toma ${P.dist.g}, eu não.`, ...(P.dialect === 'nordeste' ? [`Mainha usa ${P.dist.g}, eu não tomo, visse.`] : [])]), [F('nao_usa', P.dist.g, 'negated', 'third_party')]); labels.nao_usa.push(P.dist.g); feat.negation++; }
      else if (dr < 0.5) { say(H, pick([`Eu não uso mais ${P.dist.g}.`, `Parei de tomar ${P.dist.g} faz um mês.`, `${P.dist.brands[0] ? P.dist.brands[0] : P.dist.g}, eu parei, o médico mandou suspender.`]), [F('nao_usa', P.dist.g, 'negated')]); labels.nao_usa.push(P.dist.g); feat.negation++; }
      else if (dr < 0.58 && third) { const h = pick(C.RX); say('acompanhante', `Acho que ele tomou ${h.g} ontem, mas não tenho certeza.`, [F('medicacoes', h.g, 'hedged')]); feat.hedge++; }
      else if (dr < 0.64) { const h = pick(C.RX); say(H, `Acho que tomei ${h.g} semana passada, não lembro bem.`, [F('medicacoes', h.g, 'hedged')]); feat.hedge++; }
    };
    const allergyBlock = () => {
      say('medico', pick(['Tem alguma alergia?', 'Alergia a algum medicamento?', 'Alergias?', 'Nega alergias?', 'Alguma alergia a remédio ou alimento?']));
      const al = P.allergens, mode = P.allergyMode, fs = [], texts = [];
      const nm = (o) => (o.brands?.length && chance(0.3) ? (feat.brand++, pick(o.brands)) : o.g);
      if (mode === 'present') {
        for (const a of al.slice(0, chance(0.4) ? 2 : 1)) { labels.alergias.push({ substancia: a.g, status: 'presente' }); fs.push(F('alergias', `${a.g}|presente`)); texts.push(third ? pick([`${pron} tem alergia a ${nm(a)}.`, `${pron} é ${alerg} a ${nm(a)}.`]) : pick([`Tenho alergia a ${nm(a)}.`, `Sou ${alerg} a ${nm(a)}.`, `${nm(a)} me dá alergia.`, `Tenho alergia, sim, a ${nm(a)}.`])); }
      } else if (mode === 'none') {
        labels.alergias.push({ substancia: 'qualquer', status: 'negada' }); fs.push(F('alergias', 'qualquer|negada', 'negated')); feat.negation++;
        texts.push(pick(['Não tenho alergia a nenhum remédio.', 'Alergia, não, nenhuma.', 'Nego alergias.', 'Nunca tive alergia a nada.', 'Nenhuma alergia, graças a Deus.']));
      } else if (mode === 'specific_neg') {
        const a = al[0]; labels.alergias.push({ substancia: a.g, status: 'negada' }); fs.push(F('alergias', `${a.g}|negada`, 'negated')); feat.negation++;
        texts.push(pick([`Não sou ${alerg} a ${nm(a)}.`, `${nm(a)} eu tomo sem problema, não tenho alergia.`, `Alergia a ${nm(a)}, não.`]));
      } else { const a = al[0]; fs.push(F('alergias', `${a.g}|presente`, 'hedged')); feat.hedge++; texts.push(`Acho que sou ${alerg} a ${nm(a)}, mas não tenho certeza.`); }
      say(H === 'acompanhante' && mode === 'hedged' ? 'paciente' : H, texts.join(' '), fs);
    };
    const examBlock = () => {
      if (vitalsBy === 'enfermeiro') { if (chance(0.5)) say('medico', pick(['Vou examinar agora.', 'Vamos para o exame físico.'])); return; }
      say('medico', pick(['Vou aferir a pressão. ', 'Examinando: ', 'Vamos ver os sinais. ', '']) + vs.map(([t]) => t).join(', ') + '.', vs.map(([, f]) => f));
    };
    const planBlock = () => {
      const nrx = chance(0.1) ? 0 : chance(0.3) ? 2 : 1, rxs = sample(C.RX, nrx);
      for (const r of rxs) {
        const dose = pick(r.doses), fcanon = pick(r.f), d = renderDose(dose, r.u, { rx: true, allowOdd: false }), f = freqText(fcanon), name = chance(0.15) && r.brands.length ? r.brands[0] : r.g;
        let dt = d.text; if (chance(0.1) && r.doses.length > 1) { dt = `${renderDose(wrongDose(r, dose), r.u, { rx: true, allowOdd: false }).text}, não, espera, ${dt}`; feat.correction++; }
        labels.prescricao.push({ nome: r.g, dose: d.dose, unidade: d.unidade, frequencia: fcanon });
        say('medico', pick([`Vou prescrever ${name} ${dt}, ${f}.`, `Vou passar ${name} ${dt} ${f}.`, `Vamos começar com ${name} ${dt}, ${f}.`, `Quero que tome ${name} ${dt} ${f}.`, `Fica com ${name}, ${dt}, ${f}.`, `Receito ${name} ${dt} ${f}.`]), [F('prescricao', `${r.g}|${d.dose ?? ''}|${d.unidade ?? ''}`)]);
      }
      const ex = sample(C.EXAMS.filter((e) => C.SPEC_EXAMS[P.spec].includes(e.canon)).concat(chance(0.5) ? [pick(C.EXAMS)] : []), int(0, 3)).filter((e, k, a) => a.findIndex((z) => z.canon === e.canon) === k);
      if (ex.length) { labels.exames_solicitados = ex.map((e) => e.canon); const nm = ex.map((e) => pick(e.spoken)).join(' e '); say('medico', pick([`Peço ${nm}.`, `Vou pedir ${nm}.`, `Solicito ${nm}.`, `Vamos fazer ${nm}.`]), ex.map((e) => F('exames_solicitados', e.canon))); }
      if (chance(0.15)) { const e = pick(C.EXAMS.filter((x) => !ex.some((z) => z.canon === x.canon))); say('medico', `Não precisa de ${e.spoken[0]} por enquanto.`, [F('exames_solicitados', e.canon, 'negated')]); feat.negation++; }
      say('medico', pick([`Retorno em ${int(7, 30)} dias.`, 'Qualquer piora, volte antes.', `Volte em ${words(int(2, 4))} semanas com os exames.`]));
      say(pick(['paciente', H]), pick(['Obrigado, doutor.', 'Certo, doutor, obrigada.', 'Tá bom, doutor.', 'Entendi, obrigado.']));
    };

    complaintBlock();
    const mid = shuffle([antBlock, medBlock, allergyBlock]);
    mid.forEach((b) => b());
    examBlock(); planBlock();
    // vitals into labels (deduplicated)
    labels.exame_fisico = vsub.map((k) => vit[k]);

    // ----- post passes: interruptions, disfluency, dialect -----
    const out = [], map = [];
    const speakers = [...new Set(turns.map((t) => t.speaker))];
    turns.forEach((t, idx) => {
      let text = t.text;
      if (t.speaker !== 'medico' || chance(0.1)) text = disfluent(text, feat);
      text = dialect(text, P.dialect, t.speaker);
      const w = text.split(' ');
      if (w.length >= 10 && chance(0.07)) {
        const k = int(4, w.length - 3), other = pick(speakers.filter((s) => s !== t.speaker).concat(['medico']).filter((s) => s !== t.speaker));
        map.push(out.length); feat.interruption++;
        out.push({ speaker: t.speaker, text: w.slice(0, k).join(' ') + ' —' });
        const ov = chance(0.4); if (ov) feat.overlap++;
        out.push({ speaker: other, text: pick(C.BACKCHANNEL) + (ov ? ' [fala sobreposta]' : '') });
        out.push({ speaker: t.speaker, text: '… ' + w.slice(k).join(' ') });
      } else { map.push(out.length); out.push({ speaker: t.speaker, text }); }
    });
    for (const f of facts) f.turn = map[f.turn];
    const textClean = out.map((t) => t.text).join(' ');
    const id = String(i + 1).padStart(4, '0'), g3 = String(groupN).padStart(3, '0');
    const record = { schema_version: 'nexa-core-capture-record-v1', record_id: `div-${id}`, owner: `own-div-g${g3}`, encounter: `enc-div-${id}`, group_id: `grp-div-${g3}`, synthetic: true, modality: 'text', source_policy: 'synthetic', language: 'pt-BR', text: textClean, turns: out, labels, label_status: 'synthetic_ground_truth',
      provenance: { provider: 'nexa-synthetic-generator', model: 'generate-diverse.mjs', model_version: DIVERSE_GENERATOR_VERSION, pipeline_version: 's79-v1' }, created_at: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString() };
    const gold = { record_id: record.record_id, specialty: P.spec, dialect: P.dialect, speaker_config: P.cfg, speakers: [...new Set(out.map((t) => t.speaker))].sort(), turn_count: out.length, facts, features: { ...feat, dose_format: [...feat.dose_format].sort() }, noisy: { low: noisify(out, 0.5), high: noisify(out, 1.0) } };
    return { record, gold };
  }

  function disfluent(text, feat) {
    const w = text.split(' ');
    if (w.length < 4) return text;
    let changed = false;
    if (chance(0.35)) { const k = int(1, w.length - 1); if (!/^\d/.test(w[k - 1])) { w.splice(k, 0, pick(C.FILLERS)); changed = true; } }
    if (chance(0.1)) { const k = int(0, w.length - 2); if (/^[a-zà-ú]/.test(w[k]) && w[k].length < 6) { w.splice(k, 0, w[k]); changed = true; } }
    if (changed) feat.disfluency++;
    return w.join(' ');
  }
  function dialect(text, d, speaker) {
    if (speaker === 'medico' && d !== 'sul') return text;
    let t = text;
    if (d === 'sudeste') t = t.replace(/\bEstou\b/g, 'Tô').replace(/\bestou\b/g, 'tô').replace(/\bpara\b/g, 'pra');
    if (d === 'nordeste') { t = t.replace(/\bEstou\b/g, 'Tô').replace(/\bmeu marido\b/gi, (m) => m); if (chance(0.3) && speaker !== 'medico') t += ' Visse?'; }
    if (d === 'sul') { if (chance(0.3)) t = (speaker === 'medico' ? 'Bah, ' : 'Bah, ') + t.charAt(0).toLowerCase() + t.slice(1); t = t.replace(/\bEstou\b/g, 'Tô'); }
    if (d === 'norte') { if (chance(0.3) && speaker !== 'medico') t = 'Égua, ' + t.charAt(0).toLowerCase() + t.slice(1); t = t.replace(/\bEstou\b/g, 'Tô'); }
    return t;
  }

  // ---- ASR-style noise: homophone/confusion table, dropped words, digit confusions, drug misspellings ----
  function noisify(turns, level) {
    const SWAP = { 'não': ['num', 'nao'], 'há': ['a', 'já'], 'dias': ['dia'], 'com': ['cum'], 'uma': ['um'], 'mg': ['mm', 'miligrama'], 'tomo': ['tô mo', 'como'], 'alergia': ['alergia a', 'a lergia'], 'pressão': ['pressa', 'pressão de'], 'cinquenta': ['quinze'], 'quinze': ['cinquenta'], 'treze': ['trinta'], 'trinta': ['treze'], 'sessenta': ['setenta'], 'setenta': ['sessenta'], 'oitenta': ['oito'], 'nega': ['nega a', 'negra'], 'nego': ['negro'], 'meio': ['mais'], 'peço': ['peso', 'pesso'], 'sem': ['sim'], 'nunca': ['nuca'] };
    const DIG = { '15': '50', '50': '15', '13': '30', '30': '13', '60': '70', '70': '60', '20': '12', '12': '20', '25': '35', '40': '14', '80': '18' };
    const drugs = new Set([...C.MEDS.flatMap((m) => [m.g, ...m.brands]), ...C.RX.flatMap((m) => [m.g, ...m.brands])]);
    const mutate = (w) => { const k = int(1, Math.max(1, w.length - 2)), ch = pick(['a', 'e', 'o', 'u', 'i', 'm', 'n']); return w.slice(0, k) + ch + w.slice(k + 1); };
    return turns.map((t) => {
      const outw = [];
      for (const raw of t.text.split(' ')) {
        const m = raw.match(/^([^\p{L}\d]*)([\p{L}\d,]+)([^\p{L}\d]*)$/u); if (!m) { outw.push(raw); continue; }
        let [, pre, core, post] = m; const lc = core.toLowerCase();
        if (/^\d+$/.test(core) && DIG[core] && chance(0.18 * level)) core = DIG[core];
        else if (/^[a-zà-ú]+$/.test(lc) && SWAP[lc] && chance(0.22 * level)) core = pick(SWAP[lc]);
        else if (drugs.has(lc) && chance(0.2 * level)) core = mutate(lc);
        else if (['não', 'sem', 'nunca', 'nego', 'nenhum', 'nenhuma'].includes(lc) && chance(0.1 * level)) continue;
        else if (lc.length > 3 && chance(0.03 * level)) continue;
        outw.push(pre + core + post);
      }
      return { speaker: t.speaker, text: outw.join(' ') || t.text.split(' ')[0] };
    });
  }
}

export const diverseRecordsJsonl = (seed, count) => toJsonl(generateDiverse(seed, count).records);
export const diverseGoldJsonl = (seed, count) => toJsonl(generateDiverse(seed, count).gold);

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--write')) {
  const { records, gold } = generateDiverse();
  const a = toJsonl(records), b = toJsonl(gold);
  writeFileSync(join(here, 'diverse-consultations.jsonl'), a); writeFileSync(join(here, 'diverse-gold.jsonl'), b);
  writeFileSync(join(here, 'diverse-consultations.sha256'), `${sha256(a)}  diverse-consultations.jsonl\n${sha256(b)}  diverse-gold.jsonl\n`);
  process.stdout.write(`wrote ${records.length} records records_sha256=${sha256(a)} gold_sha256=${sha256(b)}\n`);
}
export { normalizeText };
