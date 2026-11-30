// Deterministic generator of ORIGINAL, fully fictitious pt-BR consultation fixtures (no real person, no real names, no identifiers).
// Run: node core/fixtures/generate.mjs [--write]   (writes core/fixtures/synthetic-consultations.jsonl and its digest file)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mulberry32, seedFromString, toJsonl, sha256 } from '../lib/util.mjs';

export const GENERATOR_VERSION = 'nexa-core-fixture-generator-1.0.0';
export const FIXTURE_SEED = 'nexa-s78-fixtures';
export const FIXTURE_COUNT = 48;

const SINTOMAS = ['cefaleia', 'tosse', 'dor lombar', 'dor abdominal', 'tontura', 'falta de ar', 'dor de garganta', 'dor no joelho', 'cansaço', 'enjoo'];
const TEMPO = [['dias', 1, 9], ['semanas', 1, 4], ['meses', 2, 8]];
const MEDS = [['losartana', '50', 'mg', 'uma vez ao dia'], ['metformina', '850', 'mg', 'duas vezes ao dia'], ['anlodipino', '5', 'mg', 'uma vez ao dia'], ['sinvastatina', '20', 'mg', 'à noite'], ['omeprazol', '20', 'mg', 'pela manhã'], ['levotiroxina', '50', 'mcg', 'pela manhã'], ['atenolol', '25', 'mg', 'uma vez ao dia'], ['hidroclorotiazida', '25', 'mg', 'uma vez ao dia'], ['enalapril', '10', 'mg', 'duas vezes ao dia'], ['atorvastatina', '40', 'mg', 'à noite'], ['sertralina', '50', 'mg', 'pela manhã'], ['loratadina', '10', 'mg', 'uma vez ao dia']];
const PRESC = [['dipirona', '500', 'mg', 'de 8 em 8 horas'], ['paracetamol', '750', 'mg', 'de 8 em 8 horas'], ['ibuprofeno', '600', 'mg', 'de 12 em 12 horas'], ['amoxicilina', '500', 'mg', 'de 8 em 8 horas'], ['azitromicina', '500', 'mg', 'uma vez ao dia'], ['prednisona', '20', 'mg', 'pela manhã'], ['cetirizina', '10', 'mg', 'à noite'], ['ondansetrona', '8', 'mg', 'de 12 em 12 horas']];
const ALERG = ['dipirona', 'penicilina', 'ibuprofeno', 'amoxicilina', 'diclofenaco', 'cefalexina'];
const ANTEC = ['hipertensão', 'diabetes', 'asma', 'gastrite', 'hipotireoidismo', 'enxaqueca'];
const EXAMES = [['hemograma', 'hemograma'], ['glicemia de jejum', 'glicemia'], ['raio x de tórax', 'raio x de torax'], ['ecocardiograma', 'ecocardiograma'], ['eletrocardiograma', 'eletrocardiograma'], ['ultrassom de abdome', 'ultrassom de abdome'], ['colesterol total', 'colesterol total'], ['creatinina', 'creatinina']];
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function consultation(i, rnd, group) {
  const pick = (a) => a[Math.floor(rnd() * a.length)], int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const sint = pick(SINTOMAS), [tu, tlo, thi] = pick(TEMPO), tn = int(tlo, thi);
  const turns = [], say = (speaker, text) => turns.push({ speaker, text });
  const labels = { queixa_principal: norm(sint), hda: `${norm(sint)} ha ${tn} ${tu}`, antecedentes: [], medicacoes: [], nao_usa: [], prescricao: [], alergias: [], exame_fisico: [], exames_solicitados: [] };
  say('medico', pick(['Bom dia. O que traz o senhor hoje?', 'Boa tarde. Como posso ajudar?', 'Bom dia. Conte o que está sentindo.']));
  let fala = `Estou com ${sint} há ${tn} ${tu}.`;
  if (rnd() < 0.5) fala += ' Não tenho febre.';
  say('paciente', fala);
  if (rnd() < 0.6) { const a = pick(ANTEC), anos = int(2, 20); labels.antecedentes.push(norm(a)); say('medico', 'Tem alguma doença de base?'); say('paciente', `Tenho ${a} há ${anos} anos.`); }
  say('medico', 'Usa algum medicamento?');
  const nmed = int(1, 2), pool = [...MEDS], taken = [];
  for (let k = 0; k < nmed; k++) taken.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const medSent = taken.map(([n, d, u, f]) => `Tomo ${n} ${d} ${u}, ${f}.`);
  for (const [n, d, u, f] of taken) labels.medicacoes.push({ nome: n, dose: d, unidade: u, frequencia: norm(f) });
  const dist = pool[Math.floor(rnd() * pool.length)], mode = rnd();
  if (mode < 0.4) { medSent.push(`Minha mãe usa ${dist[0]} ${dist[1]} ${dist[2]}, mas eu não tomo.`); labels.nao_usa.push(dist[0]); }
  else if (mode < 0.7) { medSent.push(`Eu não uso mais ${dist[0]}.`); labels.nao_usa.push(dist[0]); }
  say('paciente', medSent.join(' '));
  say('medico', 'Tem alguma alergia?');
  const am = rnd();
  if (am < 0.35) { const a = pick(ALERG); say('paciente', `Tenho alergia a ${a}.`); labels.alergias.push({ substancia: a, status: 'presente' }); }
  else if (am < 0.5) { const [a, b] = [ALERG[i % 3], ALERG[3 + (i % 3)]]; say('paciente', `Sou alérgico a ${a} e ${b}.`); labels.alergias.push({ substancia: a, status: 'presente' }, { substancia: b, status: 'presente' }); }
  else if (am < 0.75) { say('paciente', 'Não tenho alergia a nenhum medicamento.'); labels.alergias.push({ substancia: 'qualquer', status: 'negada' }); }
  else { const a = pick(ALERG); say('paciente', `Não sou alérgico a ${a}.`); labels.alergias.push({ substancia: a, status: 'negada' }); }
  const pas = int(100, 190), pad = int(60, 110), fc = int(55, 120), tint = int(360, 395), temp = `${Math.floor(tint / 10)},${tint % 10}`;
  say('medico', `Pressão ${pas} por ${pad}, frequência cardíaca ${fc} batimentos por minuto, temperatura ${temp}.`);
  labels.exame_fisico.push(`pa ${pas}/${pad}`, `fc ${fc}`, `temperatura ${temp}`);
  const pr = PRESC[Math.floor(rnd() * PRESC.length)];
  const ex = [...EXAMES].sort(() => rnd() - 0.5).slice(0, int(1, 2));
  say('medico', `Vou prescrever ${pr[0]} ${pr[1]} ${pr[2]}, ${pr[3]}. Peço ${ex.map((e) => e[0]).join(' e ')}.`);
  labels.prescricao.push({ nome: pr[0], dose: pr[1], unidade: pr[2], frequencia: norm(pr[3]) });
  labels.exames_solicitados = ex.map((e) => e[1]);
  const text = turns.map((t) => t.text).join(' ');
  const id = String(i + 1).padStart(4, '0');
  return { schema_version: 'nexa-core-capture-record-v1', record_id: `syn-${id}`, owner: `own-${group}`, encounter: `enc-syn-${id}`, group_id: `grp-${group}`, synthetic: true, modality: 'text', source_policy: 'synthetic', language: 'pt-BR', text, turns, labels, label_status: 'synthetic_ground_truth',
    provenance: { provider: 'nexa-synthetic-generator', model: 'generate.mjs', model_version: GENERATOR_VERSION, pipeline_version: 's78-v1' }, created_at: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString() };
}

/** @returns {object[]} FIXTURE_COUNT records; 12 groups hold two encounters (same synthetic "patient"), the rest one. */
export function generateFixtures(seed = FIXTURE_SEED, count = FIXTURE_COUNT) {
  const rnd = mulberry32(seedFromString(seed)), out = [];
  for (let i = 0; i < count; i++) { const g = i < 24 ? Math.floor(i / 2) : i - 12; out.push(consultation(i, rnd, String(g).padStart(3, '0'))); }
  return out;
}
export const fixturesJsonl = (seed, count) => toJsonl(generateFixtures(seed, count));

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--write')) {
  const body = fixturesJsonl();
  writeFileSync(join(here, 'synthetic-consultations.jsonl'), body);
  writeFileSync(join(here, 'synthetic-consultations.sha256'), sha256(body) + '\n');
  process.stdout.write(`wrote ${FIXTURE_COUNT} records sha256=${sha256(body)}\n`);
}
